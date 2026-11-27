import { dappIdentity } from "../security/dappSession";
import { ApprovalBroker } from "../approval/broker";
import { initialReview, sponsoredReview } from "../approval/reviewModel";
import type { TransactionReview, PreparedApproval } from "../approval/types";
import type { FeeAsset } from "../security/paymaster";
import bs58 from "bs58";
import { NetworkSession } from "../security/networkSession";
import { requireNetwork, type NetworkId } from "../networks/catalog";
import {
  prepareNativeQuote,
  validateNativeQuote,
  publicConnection,
  type NativeQuote,
} from "../networks/nativeTransfer";
import type { Keypair } from "@solana/web3.js";
import {
  validateSponsoredQuote,
  feeCap,
  type FeePolicy,
  type SponsoredQuote,
} from "../security/paymaster";
import { validSwapId } from "../security/swap";
import { ed25519 } from "@noble/curves/ed25519";
import { authorizeManaged, validateManagedRequest } from "../security/managed";
import { VaultService } from "../security/vault";
import { trustedPopup } from "../security/sender";
import { Connection } from "@solana/web3.js";
import { Buffer } from "buffer";

let approvalUnlocking = false;
const vault = new VaultService(
  {
    get: (keys) => chrome.storage.local.get(keys),
    set: (values) => chrome.storage.local.set(values),
    remove: (keys) => chrome.storage.local.remove(keys),
    clear: () => chrome.storage.local.clear(),
  },
  Date.now,
  () => {
    if (!approvalUnlocking)
      approvals.invalidate("Wallet locked. Review again.");
    dappGrants.clear();
    chrome.runtime
      .sendMessage({ channel: "bunny-vault-event", type: "locked" })
      .catch(() => {});
  }
);
// Fail closed if access restriction or legacy password cleanup cannot be applied.
const initialized = chrome.storage.local
  .setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })
  .then(() => vault.initialize());
let queue: Promise<unknown> = Promise.resolve();
async function api(route: string, body?: object) {
  const r = await fetch(`http://127.0.0.1:18787${route}`, {
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
    signal: AbortSignal.timeout(45000),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Surfpool request failed");
  return data;
}
const networkSession = new NetworkSession();
type NativeReview = {
  walletId: string;
  quote: NativeQuote;
  signature?: string;
  status?: "SUBMITTED" | "UNKNOWN" | "CONFIRMED" | "FAILED" | "EXPIRED";
};
const nativeReviews = new Map<string, NativeReview>();
async function nativeStatus(
  r: NativeReview,
  c = publicConnection(r.quote.networkId)
) {
  if (["CONFIRMED", "FAILED", "EXPIRED"].includes(r.status || ""))
    return r.status;
  const status = (
    await c.getSignatureStatuses([r.signature!], {
      searchTransactionHistory: true,
    })
  ).value[0];
  r.status = status?.err
    ? "FAILED"
    : status &&
      ["confirmed", "finalized"].includes(status.confirmationStatus || "")
    ? "CONFIRMED"
    : (await c.getBlockHeight("confirmed")) > r.quote.lastValidBlockHeight
    ? "EXPIRED"
    : "UNKNOWN";
  return r.status;
}

function withNetworkSigner<T>(
  id: string,
  networkId: NetworkId,
  fn: (signer: Keypair, assertSession: () => void) => Promise<T>
) {
  const assertNetwork = networkSession.guard(networkId);
  return vault.withSigner(id, async (signer, assertVault) =>
    fn(signer, () => {
      assertVault();
      assertNetwork();
    })
  );
}
async function nativePrepare(p: Record<string, unknown>) {
  if (
    Object.keys(p).some(
      (k) => !["walletId", "networkId", "to", "amount"].includes(k)
    ) ||
    typeof p.walletId !== "string" ||
    typeof p.to !== "string" ||
    typeof p.amount !== "string"
  )
    throw Error("Invalid native transfer request");
  const n = requireNetwork(p.networkId);
  return withNetworkSigner(p.walletId, n.id, async (signer, assertSession) => {
    for (const old of nativeReviews.values())
      if (
        old.walletId === p.walletId &&
        old.quote.networkId === n.id &&
        old.signature &&
        ["SUBMITTED", "UNKNOWN"].includes(old.status || "")
      ) {
        await nativeStatus(old);
        assertSession();
        if (old.status === "UNKNOWN")
          throw Error(
            "Another transfer is waiting for confirmation. Check Activity first."
          );
      }
    const q = await prepareNativeQuote(
      n.id,
      signer.publicKey.toBase58(),
      p.to as string,
      p.amount as string
    );
    assertSession();
    for (const [id, r] of nativeReviews)
      if (
        r.quote.expiresAt <= Date.now() &&
        (!r.signature ||
          ["CONFIRMED", "FAILED", "EXPIRED"].includes(r.status || ""))
      )
        nativeReviews.delete(id);
    if (nativeReviews.size >= 50) throw Error("Too many native reviews");
    nativeReviews.set(q.id, { walletId: p.walletId as string, quote: q });
    return q;
  });
}
async function nativeSubmit(p: Record<string, unknown>) {
  if (
    Object.keys(p).some(
      (k) => !["walletId", "networkId", "quoteId", "confirmed"].includes(k)
    ) ||
    p.confirmed !== true
  )
    throw Error("Review and confirm the transfer first");
  const r = nativeReviews.get(String(p.quoteId));
  if (!r || r.walletId !== p.walletId || r.quote.networkId !== p.networkId)
    throw Error("Transfer belongs to a different wallet or network");
  return withNetworkSigner(
    r.walletId,
    r.quote.networkId,
    async (signer, assertSession) => {
      if (r.quote.owner !== signer.publicKey.toBase58())
        throw Error("Transfer owner changed");
      const c = publicConnection(r.quote.networkId);
      if (r.signature) {
        await nativeStatus(r, c);
        if (r.status === "FAILED")
          throw Error("Transfer failed on the selected network");
        return {
          signature: r.signature,
          networkId: r.quote.networkId,
          status: r.status,
        };
      }
      const tx = validateNativeQuote(
        r.quote,
        r.quote.networkId,
        signer.publicKey
      );
      if (!(await c.isBlockhashValid(r.quote.blockhash)).value)
        throw Error("Transfer blockhash expired");
      assertSession();
      tx.sign([signer]);
      assertSession();
      r.signature = bs58.encode(tx.signatures[0]);
      r.status = "SUBMITTED";
      try {
        const signature = await c.sendRawTransaction(tx.serialize());
        if (signature !== r.signature)
          throw Error("RPC returned a different signature");
        const result = await c.confirmTransaction(
          {
            signature,
            blockhash: r.quote.blockhash,
            lastValidBlockHeight: r.quote.lastValidBlockHeight,
          },
          "confirmed"
        );
        if (result.value.err) {
          r.status = "FAILED";
          throw Error("Transfer failed");
        }
        r.status = "CONFIRMED";
        return { signature, networkId: r.quote.networkId, status: r.status };
      } catch (e) {
        if (e instanceof Error && e.name === "SendTransactionError") {
          r.status = "FAILED";
          throw e;
        }
        if (r.status === "FAILED") throw e;
        r.status = "UNKNOWN";
        return {
          signature: r.signature,
          networkId: r.quote.networkId,
          status: r.status,
        };
      }
    }
  );
}
async function nativeFaucet(p: Record<string, unknown>) {
  if (
    Object.keys(p).some((k) => !["walletId", "networkId"].includes(k)) ||
    typeof p.walletId !== "string"
  )
    throw Error("Invalid faucet request");
  const n = requireNetwork(p.networkId);
  if (n.id === "surfpool" || !n.capabilities.faucet)
    throw Error("Public faucet is not available on this network");
  return withNetworkSigner(p.walletId, n.id, async (signer, assertSession) => {
    const c = publicConnection(n.id);
    assertSession();
    const signature = await c.requestAirdrop(signer.publicKey, 1000000000);
    const r = await c.confirmTransaction(signature, "confirmed");
    if (r.value.err) throw Error("Faucet request failed");
    return { signature, networkId: n.id };
  });
}
const localRpc = new Connection("http://127.0.0.1:18999", "confirmed");
const preparedFees = new Map<
  string,
  {
    walletId: string;
    request: Record<string, unknown>;
    policy: FeePolicy;
    quote: SponsoredQuote;
    config: { enabled: boolean; sponsor: string };
  }
>();
function discardFeeReviews() {
  for (const r of preparedFees.values())
    void api("/paymaster/cancel", { quoteId: r.quote.id }).catch(() => {});
  preparedFees.clear();
}
async function submitSponsored(p: Record<string, unknown>) {
  const r = preparedFees.get(String(p.quoteId));
  if (!r || r.walletId !== p.walletId || p.confirmed !== true)
    throw Error("Review the sponsored fee first");
  return withNetworkSigner(
    r.walletId,
    "surfpool",
    async (signer, assertSession) => {
      const tx = await validateSponsoredQuote(
        r.quote,
        signer.publicKey,
        r.request,
        r.policy,
        r.config,
        localRpc
      );
      assertSession();
      tx.sign([signer]);
      assertSession();
      return api("/paymaster/submit", {
        quoteId: r.quote.id,
        transaction: Buffer.from(tx.serialize()).toString("base64"),
      });
    }
  );
}
async function botApi(route: string, body?: object) {
  const r = await fetch("http://127.0.0.1:18788/managed/" + route, {
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
    signal: AbortSignal.timeout(45000),
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Pro request failed");
  return d;
}
const approvals = new ApprovalBroker({
  open: async (id) => {
    const w = await chrome.windows.create({
      url: chrome.runtime.getURL(`approval.html?id=${id}`),
      type: "popup",
      width: 440,
      height: 760,
      focused: true,
    });
    const tab = w?.tabs?.[0];
    if (!w?.id || !tab?.id) throw Error("Could not open signing window");
    return { windowId: w.id, tabId: tab.id };
  },
  focus: async (windowId) => {
    await chrome.windows.update(windowId, { focused: true });
  },
});
chrome.windows.onRemoved.addListener((id) => approvals.windowClosed(id));
type Flow = {
  review: (step: {
    initial: TransactionReview;
    prepare: (
      asset: string,
      previous: PreparedApproval | null
    ) => Promise<PreparedApproval>;
    submit: (prepared: PreparedApproval) => Promise<Record<string, unknown>>;
    cancel: (prepared: PreparedApproval | null) => Promise<void>;
  }) => Promise<Record<string, unknown>>;
};
async function reviewedLocal(
  flow: Flow,
  wallet: { id: string; name: string; publicKey: string },
  request: Record<string, unknown>,
  origin?: string
) {
  const base = {
    ...initialReview(wallet.name, wallet.publicKey, "surfpool", request),
    origin,
  };
  let draftId: string | undefined;
  return flow.review({
    initial: base,
    prepare: async (asset) =>
      withNetworkSigner(
        wallet.id,
        "surfpool",
        async (signer, assertSession) => {
          if (!["USDC", "USDT", "WSOL"].includes(asset))
            throw Error("Unsupported fee token");
          const policy = {
            asset: asset as FeeAsset,
            maxFeeUnits: feeCap(asset as FeeAsset),
          };
          if (!draftId) {
            const d = await api("/paymaster/draft", {
              owner: wallet.publicKey,
              request,
            });
            draftId = d.id;
          }
          const config = await api("/paymaster/config");
          const quote: SponsoredQuote = await api("/paymaster/quote", {
            quoteId: draftId,
            feeAsset: asset,
            maxFeeUnits: policy.maxFeeUnits,
          });
          assertSession();
          await validateSponsoredQuote(
            quote,
            signer.publicKey,
            request,
            policy,
            config,
            localRpc
          );
          assertSession();
          preparedFees.set(quote.id, {
            walletId: wallet.id,
            request,
            policy,
            quote,
            config,
          });
          return { review: sponsoredReview(base, quote), data: quote.id };
        }
      ),
    submit: async (p) => {
      const result = await submitSponsored({
        walletId: wallet.id,
        quoteId: p.data,
        confirmed: true,
      });
      if (result.status === "FAILED") throw Error("Transaction failed");
      return result;
    },
    cancel: async () => {
      if (draftId) {
        preparedFees.delete(draftId);
        await api("/paymaster/cancel", { quoteId: draftId });
      }
    },
  });
}
async function requestTransaction(p: Record<string, unknown>) {
  const status = await vault.status(),
    wallet = status.wallets.find((w) => w.id === p.walletId);
  if (!status.unlocked || !wallet) throw Error("Unlock and select your wallet");
  const n = requireNetwork(p.networkId),
    guard = networkSession.guard(n.id),
    walletId = wallet.id;
  const assertVault = await vault.withSigner(
    walletId,
    async (_signer, check) => check
  );
  const assertContext = () => {
    guard();
    assertVault();
  };
  const request = p.request as Record<string, unknown>;
  if (
    !request ||
    typeof request !== "object" ||
    typeof request.action !== "string"
  )
    throw Error("Invalid transaction request");
  const base = initialReview(wallet.name, wallet.publicKey, n.id, request);
  return approvals.start(base, assertContext, async (flow) => {
    const local = async (kind: string, extra: Record<string, unknown> = {}) => {
      assertContext();
      if (
        ["deposit", "delegate", "fundManaged", "fundAllManaged"].includes(kind)
      ) {
        const state = await api(`/state?owner=${wallet.publicKey}`);
        assertContext();
        if (!state.smartWalletReady)
          await reviewedLocal(flow, wallet, { action: "setup" });
      }
      if (kind === "delegate" || kind === "reclaim") {
        const state = await api(`/state?owner=${wallet.publicKey}`);
        assertContext();
        if (
          state.earn.pendingSwitch ||
          state.earn.mode === (kind === "delegate" ? "pro" : "simple")
        )
          return { signature: null };
      }
      return reviewedLocal(flow, wallet, { ...extra, action: kind });
    };
    if (n.id !== "surfpool") {
      if (request.action !== "send" || request.asset !== "SOL")
        throw Error("Only SOL transfer is supported on this network");
      return flow.review({
        initial: base,
        prepare: async () => {
          const q = await nativePrepare({
            walletId,
            networkId: n.id,
            to: request.to,
            amount: request.amount,
          });
          return {
            review: {
              ...base,
              feeUnits: q.feeUnits,
              networkFeeLamports: q.feeUnits,
              expiresAt: q.expiresAt,
              programs: ["11111111111111111111111111111111"],
            },
            data: q.id,
          };
        },
        submit: (p) =>
          nativeSubmit({
            walletId,
            networkId: n.id,
            quoteId: p.data,
            confirmed: true,
          }),
        cancel: async (p) => {
          if (p) nativeReviews.delete(String(p.data));
        },
      });
    }
    if (p.managed === true) {
      const action = validateManagedRequest({
        walletId,
        action: request.action,
        confirmed: true,
      });
      if (action === "fund") {
        const record = await botApi("status?owner=" + wallet.publicKey);
        if (!record.active || record.policy?.mode !== "full")
          throw Error("Enable Pro first");
        return local("fundAllManaged");
      }
      const registration = await authorizeManaged({
        owner: wallet.publicKey,
        action,
        api: botApi,
        execute: (kind) => local(kind),
        sign: async (message) => {
          const contents = JSON.parse(message.slice(message.indexOf("\n") + 1));
          const review: TransactionReview = {
            ...base,
            kind: "permission",
            title:
              action === "register"
                ? "Authorize Pro management"
                : "Revoke Pro management",
            feeAsset: "NONE",
            feeChoices: [],
            message,
            agent: contents.agent,
            scope:
              action === "register"
                ? "Manage all supported smart-wallet balances across enabled protocols"
                : "Revoke bot authorization",
            expiresAt: contents.expiresAt,
            programs: [contents.programId],
          };
          const signed = await flow.review({
            initial: review,
            prepare: async () => ({ review, data: message }),
            cancel: async () => {},
            submit: async (prepared) =>
              withNetworkSigner(walletId, "surfpool", async (signer, check) => {
                check();
                const seed = signer.secretKey.slice(0, 32);
                try {
                  return {
                    authorization: Buffer.from(
                      ed25519.sign(
                        new TextEncoder().encode(String(prepared.data)),
                        seed
                      )
                    ).toString("base64"),
                  };
                } finally {
                  seed.fill(0);
                }
              }),
          });
          return String(signed.authorization);
        },
      });
      if (action === "register") {
        try {
          await local("fundAllManaged");
        } catch (e) {
          return {
            registration,
            warning:
              e instanceof Error
                ? e.message
                : "Pro enabled; adding funds was not completed",
          };
        }
      }
      return { registration };
    }
    const { action, ...extra } = request;
    if (action === "advance") {
      if (![1, 7, 30].includes(Number(extra.days)))
        throw Error("Invalid time increment");
      assertContext();
      await api("/advance", { days: extra.days });
      assertContext();
      return local("refresh", {
        protocol: extra.protocol || "jupiter",
        asset: extra.asset || "USDC",
      });
    }

    if (
      ![
        "send",
        "deposit",
        "withdraw",
        "refresh",
        "delegate",
        "reclaim",
        "fundAllManaged",
        "fundManaged",
        "swap",
      ].includes(String(action))
    )
      throw Error("Unsupported signing action");
    if (action === "send" && !validSwapId(extra.spendQuoteId))
      throw Error("Review the payment before signing");
    return local(String(action), extra);
  });
}
const dappGrants = new Map<
  number,
  {
    origin: string;
    wallet: { id: string; name: string; publicKey: string };
    check: () => void;
  }
>();
const dappOperations = new Map<string, { tabId: number; origin: string }>();
function revokeDapp(tabId: number) {
  dappGrants.delete(tabId);
  for (const [id, bound] of dappOperations)
    if (bound.tabId === tabId) {
      try {
        approvals.reject(id, "Website disconnected");
      } catch {}
      dappOperations.delete(id);
    }
}
chrome.tabs.onRemoved.addListener(revokeDapp);
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.status === "loading") revokeDapp(id);
});
async function handleDapp(
  method: string,
  p: Record<string, unknown>,
  identity: { tabId: number; origin: string }
) {
  if (method === "bridge.ping") return { protocolVersion: 2 };
  if (
    ["operation.status", "operation.focus", "operation.cancel"].includes(method)
  ) {
    const bound = dappOperations.get(String(p.id));
    if (
      !bound ||
      bound.tabId !== identity.tabId ||
      bound.origin !== identity.origin
    )
      throw Error("This request belongs to a different page");
    if (method === "operation.focus") {
      const view = await approvals.focus(String(p.id));
      return { status: view.status };
    }
    if (method === "operation.cancel") {
      const view = approvals.reject(String(p.id), "Connection cancelled");
      return { status: view.status };
    }
    const v = approvals.status(String(p.id));
    return {
      status: v.status,
      result: v.result,
      error: v.error,
      history: v.history,
      needsUnlock:
        v.review.action === "connect" &&
        v.status === "REVIEW" &&
        !!v.error?.includes("Wallet locked"),
      awaitingApproval: v.status === "REVIEW" && v.canConfirm,
    };
  }
  if (method === "disconnect") {
    revokeDapp(identity.tabId);
    return { disconnected: true };
  }
  if (method === "connect") {
    const base: TransactionReview = {
      ...initialReview("Bunny Wallet", "", "surfpool", { action: "connect" }),
      kind: "permission",
      title: "Connect Bunny Wallet",
      feeAsset: "NONE",
      feeChoices: [],
      origin: identity.origin,
      scope:
        "Share your public address on Surfpool. Each bank transaction requires separate approval.",
    };
    const started = approvals.start(
      base,
      () => {},
      async (flow) =>
        flow.review({
          initial: base,
          prepare: async () => {
            const status = await vault.status(),
              wallet = status.wallets[status.indexWallet];
            if (!status.unlocked)
              throw Error("Wallet locked. Unlock to connect.");
            if (!wallet) throw Error("Create a wallet in Bunny first.");
            return {
              review: {
                ...base,
                walletName: wallet.name,
                owner: wallet.publicKey,
              },
              data: wallet,
            };
          },
          cancel: async () => {},
          submit: async (prepared) => {
            const wallet = prepared.data as {
              id: string;
              name: string;
              publicKey: string;
            };
            const status = await vault.status();
            if (
              !status.unlocked ||
              status.wallets[status.indexWallet]?.id !== wallet.id
            )
              throw Error("Wallet changed. Connect again.");
            networkSession.select("surfpool");
            const guard = networkSession.guard("surfpool"),
              check = await vault.withSigner(
                wallet.id,
                async (_, check) => check
              );
            dappGrants.set(identity.tabId, {
              origin: identity.origin,
              wallet,
              check: () => {
                check();
                guard();
              },
            });
            return { publicKey: wallet.publicKey, networkId: "surfpool" };
          },
        })
    );
    dappOperations.set(started.id, identity);
    return { operationId: started.id };
  }
  const grant = dappGrants.get(identity.tabId);
  if (!grant || grant.origin !== identity.origin)
    throw Error("Connect Bunny Wallet first");
  grant.check();
  if (method === "connection.status")
    return { publicKey: grant.wallet.publicKey, networkId: "surfpool" };
  if (method === "faucet") {
    if (Object.keys(p).length) throw Error("Unexpected faucet parameters");
    const r = await api("/fund", { owner: grant.wallet.publicKey });
    return { signature: r.faucet.signature };
  }
  if (
    !["bank.deposit", "bank.withdraw"].includes(method) ||
    Object.keys(p).some((k) => !["asset", "amount"].includes(k)) ||
    !["SOL", "USDC", "USDT", "WSOL"].includes(String(p.asset)) ||
    typeof p.amount !== "string"
  )
    throw Error("Unsupported bank request");
  const request = {
    action: method === "bank.deposit" ? "bankDeposit" : "bankWithdraw",
    asset: p.asset,
    amount: p.amount,
  };
  const started = approvals.start(
    {
      ...initialReview(
        grant.wallet.name,
        grant.wallet.publicKey,
        "surfpool",
        request
      ),
      origin: identity.origin,
      protocol: "bank",
    },
    grant.check,
    (flow) => reviewedLocal(flow, grant.wallet, request, identity.origin)
  );
  dappOperations.set(started.id, identity);
  return { operationId: started.id };
}
async function approvalMessage(
  request: any,
  sender: chrome.runtime.MessageSender
) {
  const id = String(request.id || ""),
    u = new URL(sender.url || "about:blank");
  if (
    sender.id !== chrome.runtime.id ||
    u.protocol !== "chrome-extension:" ||
    u.hostname !== chrome.runtime.id ||
    u.pathname !== "/approval.html" ||
    u.searchParams.get("id") !== id
  )
    throw Error("Unauthorized signing window");
  const bound = await approvals.binding(id);
  const contexts = sender.documentId
    ? await chrome.runtime.getContexts({ documentIds: [sender.documentId] })
    : [];
  const context = contexts.find(
    (c) =>
      c.documentUrl === sender.url &&
      c.windowId === bound.windowId &&
      c.tabId === bound.tabId
  );
  if (!context) throw Error("Signing window does not own this request");
  if (request.method === "unlock") {
    const v = approvals.status(id);
    if (v.review.action !== "connect" || v.status !== "REVIEW")
      throw Error("Unlock is only available for a pending connection");
    approvalUnlocking = true;
    try {
      await vault.unlock(request.password);
    } finally {
      approvalUnlocking = false;
    }
    return approvals.refresh(id, v.revision);
  }
  if (request.method === "get") return approvals.status(id);
  if (request.method === "reject") return approvals.reject(id);
  if (request.method === "confirm")
    return approvals.confirm(id, request.revision);
  if (request.method === "fee")
    return approvals.setFee(id, request.revision, request.asset);
  if (request.method === "refresh")
    return approvals.refresh(id, request.revision);
  throw Error("Unsupported approval method");
}
async function handle(method: string, p: Record<string, unknown>) {
  switch (method) {
    case "native.prepare":
      return nativePrepare(p);
    case "native.faucet":
      return nativeFaucet(p);
    case "transaction.capabilities":
      return { version: 1, confirmationWindow: true };
    case "transaction.request":
      return requestTransaction(p);
    case "transaction.active":
      return approvals.active();
    case "transaction.status":
      return approvals.status(String(p.id));
    case "native.submit":
    case "surfpool.prepareSponsored":
    case "surfpool.submitSponsored":
    case "managed.execute":
      throw Error("Open the transaction confirmation window before signing");
    case "status":
      return vault.status();
    case "reset":
      return vault.reset(p.confirmation as string);
    case "create":
      return vault.create(p.password as string, p.confirmation as string);
    case "unlock":
      return vault.unlock(p.password as string);
    case "lock":
      vault.lock();
      return vault.status();
    case "addWallet":
      return vault.addWallet(p.name as string, p.mnemonic as string);
    case "removeWallet":
      approvals.invalidate("Wallet changed. Review again.");
      return vault.removeWallet(p.id as string);
    case "selectWallet":
      approvals.invalidate("Wallet changed. Review again.");
      return vault.selectWallet(p.id as string);
    case "surfpool.execute":
      if (p.action !== "fund" || typeof p.walletId !== "string")
        throw Error("Use the transaction confirmation window");
      return withNetworkSigner(
        p.walletId,
        "surfpool",
        async (signer, check) => {
          check();
          const r = await api("/fund", { owner: signer.publicKey.toBase58() });
          return { signature: r.faucet.signature };
        }
      );
    default:
      throw Error("Unsupported vault method");
  }
}
chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (request?.channel === "bunny-dapp") {
    try {
      const identity = dappIdentity(sender, chrome.runtime.id);
      if (
        typeof request.method !== "string" ||
        !request.params ||
        JSON.stringify(request).length > 4000
      )
        throw Error("Invalid dApp request");
      void initialized
        .then(() => handleDapp(request.method, request.params, identity))
        .then(
          (result) => respond({ ok: true, result }),
          (e) =>
            respond({
              ok: false,
              error: e instanceof Error ? e.message : String(e),
            })
        );
      return true;
    } catch (e) {
      respond({ ok: false, error: e instanceof Error ? e.message : String(e) });
      return false;
    }
  }
  if (request?.channel === "bunny-approval") {
    if (JSON.stringify(request).length > 2000) {
      respond({ ok: false, error: "Invalid approval request" });
      return false;
    }
    void initialized
      .then(() => approvalMessage(request, sender))
      .then(
        (result) => respond({ ok: true, result }),
        (e) =>
          respond({
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          })
      );
    return true;
  }
  if (request?.channel !== "bunny-vault") return false;
  if (!trustedPopup(sender, chrome.runtime.id)) {
    respond({ ok: false, error: "Unauthorized vault sender" });
    return false;
  }
  if (
    typeof request.method !== "string" ||
    !request.params ||
    typeof request.params !== "object" ||
    JSON.stringify(request).length > 16000
  ) {
    respond({ ok: false, error: "Invalid vault request" });
    return false;
  }
  if (request.method === "network.select") {
    try {
      if (approvals.active()?.status === "SUBMITTING")
        throw Error("Wait for transaction submission");
      if (networkSession.select(request.params.networkId)) {
        approvals.invalidate("Network changed. Review the transaction again.");
        discardFeeReviews();
        for (const [id, r] of nativeReviews)
          if (!r.signature) nativeReviews.delete(id);
      }
      respond({
        ok: true,
        result: { networkId: requireNetwork(request.params.networkId).id },
      });
    } catch (e) {
      respond({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
    return false;
  }
  // Lock immediately invalidates any in-flight derivation/signing operation.
  if (request.method === "lock" || request.method === "reset") {
    vault.lock();
    approvals.invalidate("Wallet locked. Review again.");
    discardFeeReviews();
    if (request.method === "reset") nativeReviews.clear();
    for (const [id, r] of nativeReviews)
      if (!r.signature) nativeReviews.delete(id);
  }
  const job = queue
    .then(() => initialized)
    .then(() => handle(request.method, request.params));
  queue = job.catch(() => {});
  job.then(
    (result) => respond({ ok: true, result }),
    (e) =>
      respond({
        ok: false,
        error: e instanceof Error ? e.message : "Vault operation failed",
      })
  );
  return true;
});
