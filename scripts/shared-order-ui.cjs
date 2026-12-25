// Local browser regression. No wallet secrets or signed transactions. Only the test session is real.
const { chromium } = require("playwright");
const crypto = require("node:crypto"),
  bs58 = require("bs58").default,
  assert = require("node:assert/strict");
const pg = require("postgres").default;
const os = require("node:os");
const origin = "http://127.0.0.1:3219";
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN });
  const db = pg({
    host: os.homedir() + "/.bunny-pg",
    port: 55437,
    user: os.userInfo().username,
    database: "bunny_wallet_social",
  });
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const address = bs58.encode(Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url"));
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await context.newPage();
    p.setDefaultTimeout(15000);
    const btn = (name) => p.getByRole("button", { name, exact: true });
    let signatures = 0;
    await p.exposeFunction("testProof", (msg) => {
      signatures++;
      const buf = Buffer.from(msg);
      assert(
        buf.toString().includes("Sign in to BunnyWallet") &&
          buf.toString().includes(origin) &&
          buf.toString().includes(address),
      );
      return [...crypto.sign(null, buf, privateKey)];
    });
    await context.addInitScript((address) => {
      const chains = ["solana:mainnet", "solana:devnet"];
      const account = { address, chains, features: ["solana:signMessage", "solana:signAndSendTransaction"] };
      const events = new Map();
      const provider = {
        isPhantom: true,
        publicKey: null,
        on: (event, fn) => events.set(event, fn),
        removeListener: (event) => events.delete(event),
        async connect(options) {
          if (options?.onlyIfTrusted === true) {
            window.trustChecks = (window.trustChecks || 0) + 1;
            if (!localStorage.fixtureTrusted || sessionStorage.locked) throw Error("Not authorized");
          } else {
            window.manualConnects = (window.manualConnects || 0) + 1;
            localStorage.fixtureTrusted = "1";
          }
          provider.publicKey = { toString: () => address };
          return { publicKey: provider.publicKey };
        },
        async disconnect() {
          provider.publicKey = null;
          events.get("disconnect")?.();
        },
        async signMessage(message) {
          return { signature: Uint8Array.from(await window.testProof([...message])) };
        },
      };
      window.phantom = { solana: provider };
      window.switchAccount = (next) => {
        provider.publicKey = { toString: () => next };
        events.get("accountChanged")?.(provider.publicKey);
      };
      const w = {
        name: "Phantom",
        accounts: [account],
        chains,
        features: {
          "solana:signAndSendTransaction": {
            supportedTransactionVersions: ["legacy"],
            signAndSendTransaction: async ({ chain }) => {
              if (chain !== "solana:devnet") throw Error("Wrong chain");
              if (!window.approveFixture) throw Error("Test wallet rejected");
              return [{ signature: new Uint8Array(64).fill(1) }];
            },
          },
        },
      };
      window.addEventListener("wallet-standard:app-ready", ({ detail }) => { detail.register(w); window.walletReady = true; });
    }, address);
    let orders = [],
      confirmed = 0,
      posts = [];
    await p.route("**/api/lending**", (r) => r.fulfill({ json: {} }));
    if (process.argv.includes("--portfolio")) {
      const now = Math.floor(Date.now()/1000);
      const vault = {
        id: bs58.encode(crypto.randomBytes(32)), market: "market", title: "Test portfolio holding",
        face: "4000000", margin: "800000", debt: "1200000", fee: "0", settled: false,
        yes: false, observed: now, opened: now - 60, now, close: now + 3600, yesBps: 4000, liquidationBps: null,
      };
      const studio = { ...vault, id: bs58.encode(crypto.randomBytes(32)), debt: "0",
        studio: { title: "Test studio holding", yes: 60, copied: false, feeMicros: "0" } };
      const shares = [];
      await p.route("**/api/bunny-vault?view=portfolio**", route => route.fulfill({ json: [
        vault, studio, { ...vault, id: "old", title: "Settled holding", settled: true },
      ] }));
      await p.route("**/api/social", async route => {
        const b = route.request().postDataJSON();
        if (b.action === "studioRead") return route.fulfill({json:{
          markets: [], positions: [{
            owner: address, position: "old-trade", opened: 1000, closed: true, copied: null,
            pnl: 400, fee: 0, share: 0,
          }], traders: [{address, since: 2000, copiers: 1}], plans: [], history: [], rewards: [], balance: 0,
        }});
        if (!["read","portfolioShare"].includes(b.action)) return route.continue();
        if (b.action === "portfolioShare") shares.push(b);
        const response = await route.fetch({postData:{action:"read",address}});
        const data = await response.json();
        data.isLead = true;
        data.lots = [];
        if (shares.length) data.posts.unshift({
          id: "vault-test", vault_title: vault.title, author: data.viewer, market_id: "vault-test",
          published_ms: Date.now(), body: "4 NO · Entry 50¢\nMy portfolio post", source_url: "https://explorer.solana.com/",
        });
        return route.fulfill({response,json:data});
      });
      await p.goto(origin + "/copy-trade", {waitUntil:"domcontentloaded"});
      await p.waitForFunction(() => window.trustChecks > 0);
      await p.locator(".studio-locked button").click();
      await btn("Open Copy Trade").click();
      await btn("Turn off copy trading").waitFor();
      assert.equal(await btn("Open position").count(), 0);
      await p.getByText("No new lead trades yet.", { exact: false }).waitFor();
      assert.equal(await p.locator(".studio-metrics b").first().innerText(), "0.00");
      await btn("History 1").waitFor();
      await p.goto(origin, {waitUntil:"domcontentloaded"});
      await btn("Post").first().click();
      await btn("Position (2)").click();
      const dialog = p.locator("dialog[open]");
      assert.equal(await dialog.getByText("Settled holding").count(), 0);
      await dialog.getByText(studio.studio.title).click();
      await btn("Change position").click();
      await dialog.getByText(vault.title).click();
      await dialog.locator("textarea").fill("My portfolio post");
      await btn("Share position").click();
      await p.getByText("View position on Solana Explorer", {exact:false}).first().waitFor();
      assert.equal(shares.length,1);
      assert.equal(shares[0].position, vault.id);
      assert.equal(shares[0].body, "My portfolio post");
      assert.equal(shares[0].shareLot, undefined);
      console.log("Lead UI, Devnet holdings, selection, exclusion of closed trades and sharing OK");
      return;
    }
    if (process.argv.includes("--following")) {
      let active = ["alex", "mika"];
      let openCopy = true;
      const stopped = [];
      await p.route("**/api/social", async (route) => {
        const { action, id } = route.request().postDataJSON();
        if (action === "studioRead") return route.fulfill({ json: {
          markets: [{id:"tech", question:"Test market"}], traders: [], plans: [], history: [], rewards: [], balance: 0,
          positions: openCopy ? [{
            owner: address, copied: "signal", leader: "alex-address", position: "example",
            market: "tech", closed: false, qty: 1, entry: 42, mark: 42, side: "YES", opened: 1,
            pnl: 0, fee: 0, share: 0, signature: "example",
          }] : [],
        } });
        if (action !== "read" && action !== "stopCopyTrader") return route.continue();
        if (action === "stopCopyTrader") {
          active = active.filter((creator) => creator !== id);
          stopped.push(id);
        }
        const response = await route.fetch({ postData: { action: "read", address } });
        const data = await response.json();
        data.members.push(...active.map((id) => ({ id, handle: id + "_trades" })));
        data.studioPlans = active.map((creator) => ({ creator, ratio_pct: 50, cap_cents: 500, pending: ["signal"] }));
        data.subscriptions = [];
        return route.fulfill({ response, json: data });
      });
      await p.goto(origin + "/copy-trade", { waitUntil: "domcontentloaded" });
      await p.waitForFunction(() => window.trustChecks > 0);
      await p.locator(".studio-locked button").click();
      await btn("Open Copy Trade").click();
      const lead = btn("Register as lead");
      const follower = p.getByRole("article", { name: "@alex_trades" });
      await follower.waitFor();
      assert(await lead.isDisabled());
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await follower.getByText("Stop copying").click();
      await follower.getByText("Cancel").click();
      assert.deepEqual(stopped, []);
      await follower.getByText("Stop copying").click();
      await btn("Confirm stop").click();
      await follower.waitFor({ state: "detached" });
      assert.deepEqual(stopped, ["alex"]);
      assert(await lead.isDisabled());
      await p.reload({ waitUntil: "domcontentloaded" });
      await btn("Stop copying").click();
      await btn("Confirm stop").click();
      await p.getByText("You’re not copying any traders.").waitFor();
      assert.deepEqual(stopped, ["alex", "mika"]);
      assert(await lead.isDisabled());
      await p.getByText("Review positions →").click();
      await p.waitForFunction(() => document.activeElement?.id === "position-example");
      await btn("Close & withdraw").waitFor();
      openCopy = false;
      await btn("Refresh Devnet").click();
      await lead.click();
      await p.locator("dialog[open] .lead-confirm").waitFor();
      console.log("Mobile copy list, cancel, stop per trader and lead registration UI OK");
      return;
    }
    if (process.argv.includes("--session")) {
      const header = p.locator("button.header-action");
      const connected = () => btn(address.slice(0, 4) + "…" + address.slice(-4)).first().waitFor();
      await p.goto(origin, { waitUntil: "domcontentloaded" });
      await p.waitForFunction(() => window.trustChecks > 0);
      assert.equal(await p.evaluate(() => window.manualConnects || 0), 0);
      await header.click();
      assert.equal(await p.evaluate(() => window.manualConnects), 1);
      await connected();
      await btn("Post").first().waitFor();
      assert.equal(signatures, 0);
      assert.equal(await p.getByText("Verify to post and trade").count(), 0);
      await p.evaluate(() => sessionStorage.locked = "1");
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.waitForFunction(() => window.trustChecks > 0);
      await p.evaluate(() => {
        delete sessionStorage.locked;
        window.dispatchEvent(new Event("focus"));
      });
      await connected();
      assert.equal(await p.evaluate(() => window.manualConnects || 0), 0);
      const other = await context.newPage();
      other.setDefaultTimeout(15000);
      await other.route("**/api/lending**", (r) => r.fulfill({ json: {} }));
      await other.goto(origin + "/copy-trade", { waitUntil: "domcontentloaded" });
      await other.getByRole("button", { name: "Open Copy Trade" }).waitFor();
      await p.bringToFront();
      await btn("Post").first().click();
      await p.locator("dialog[open] textarea").first().waitFor();
      assert.equal(signatures, 1);
      await other.bringToFront();
      await other.getByRole("button", { name: "Register as lead", exact: true }).waitFor();
      await other.close();
      let interrupted = false;
      await p.route("**/api/social", (route) => {
        if (!interrupted && route.request().postDataJSON().action === "read") {
          interrupted = true;
          return route.fulfill({ status: 401, json: { error: "Transient failure" } });
        }
        return route.continue();
      });
      await p.goto(origin + "/copy-trade", { waitUntil: "domcontentloaded" });
      await btn("Register as lead").waitFor();
      assert(interrupted);
      await p.reload({ waitUntil: "domcontentloaded" });
      await btn("Register as lead").waitFor();
      assert.equal(signatures, 1);
      const next = bs58.encode(crypto.randomBytes(32));
      await p.evaluate((key) => window.switchAccount(key), next);
      await btn(next.slice(0, 4) + "…" + next.slice(-4)).first().waitFor();
      await btn("Open Copy Trade").waitFor();
      assert.equal(signatures, 1);
      await header.click();
      await btn("Disconnect wallet").click();
      await p.waitForFunction(() => localStorage.getItem("bw.phantom.disconnected") === "1");
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.locator(".studio-locked button").waitFor();
      assert.equal((await header.innerText()).trim(), "Connect Phantom");
      assert.equal(await p.evaluate(() => window.trustChecks || 0), 0);
      await p.waitForFunction(() => window.walletReady);
      await p.evaluate(() => { delete window.phantom; window.solana = { isPhantom: false }; });
      await header.click();
      await p.getByText("Install or enable Phantom to connect.").waitFor();
      console.log("Phantom-only trusted restore, deferred signing, session reuse and disconnect OK");
      return;
    }
    await p.route("**/api/social", async (r) => {
      const b = r.request().postDataJSON();
      if (b.action === "studioOrder") {
        orders.push(b);
        return r.fulfill({ json: { transaction: "AQ==" } });
      }
      if (b.action === "studioConfirm") {
        confirmed++;
        return r.fulfill({ json: { confirmed: true } });
      }
      if (b.action === "read") {
        const response = await r.fetch();
        const data = await response.json();
        posts = data.posts.filter((x) => x.devnet_tx).map(x=>({...x,archived_at:null}));
        // Ensure a shared position is above the fold independent of the news sort order.
        data.posts = posts;
        // One quote at 1D, comparison at 7D, and a price series at 30D.
        const market = data.markets.find(m => m.id === posts[0].market_id);
        market.marks = [14, 3].map(days => ({at: market.observed_ms - days * 86400000, yes: 40 + days}));
        return r.fulfill({ response, json: data });
      }
      if (["subscribe", "buy", "post"].includes(b.action)) throw Error("Unexpected mutation " + b.action);
      await r.continue();
    });
    await p.goto(origin + "/copy-trade", { waitUntil: "domcontentloaded" });
    await p.locator(".studio-locked button").waitFor();
    await p.waitForTimeout(500);
    await p.locator(".studio-locked button").click();
    await btn("Open Copy Trade").click();
    await btn("Register as lead").waitFor();
    await btn("Profile").click();
    const editor = p.locator("dialog[open]");
    const handle = "profile_" + crypto.randomUUID().slice(0, 8);
    await editor.getByLabel("Username").fill(handle);
    await editor.getByLabel("Bio").fill("Theo dõi công nghệ");
    await editor.getByLabel("Location").fill("Hà Nội");
    await editor.getByLabel("Website").fill("https://example.com/");
    const upload = editor.locator('input[type=file]');
    await upload.setInputFiles({name:"bad.png",mimeType:"image/png",buffer:Buffer.from("bad image")});
    await editor.getByRole("alert").waitFor();
    const png = await p.locator(".studio-profile .avatar").screenshot();
    await upload.setInputFiles({name:"profile.png",mimeType:"image/png",buffer:png});
    await editor.locator("img.avatar").waitFor();
    await btn("Save changes").click();
    await p.locator(".studio-profile img").waitFor();
    await p.reload({waitUntil:"domcontentloaded"});
    await p.locator(".studio-profile img").waitFor();
    await btn("Profile").click();
    assert.equal(await editor.getByLabel("Username").inputValue(),handle);
    assert.equal(await editor.getByLabel("Bio").inputValue(),"Theo dõi công nghệ");
    await btn("Remove").click();
    await btn("Cancel").click();
    await p.locator(".studio-profile img").waitFor();
    assert.equal(await btn("Simulation").count(), 0);
    await btn("Profile").click();
    await btn("Remove").click();
    await btn("Save changes").click();
    await p.locator(".studio-profile b").waitFor();
    console.log("Profile saved, reloaded, cancelled and avatar removed.");
    await p.locator('nav a[href="/"]').first().click();
    await btn("My profile").click();
    await p.getByText("@"+handle,{exact:true}).first().waitFor();
    await btn("Close").first().click();
    const card = p.locator(".person-post").first();
    const tile = card.locator(".position-order");
    await tile.click();
    const modal = p.locator("dialog[open]");
    await modal.getByText("Trade shared position", { exact: true }).waitFor();
    const chart = modal.locator(".ask-chart");
    await chart.locator("svg").first().waitFor();
    assert.equal(await chart.getAttribute("data-side"), posts[0].side);
    for (const name of ["1D", "30D", "7D", "All"]) {
      const period = modal.getByRole("button", { name, exact: true });
      await period.click();
      assert.equal(await period.getAttribute("aria-pressed"), "true");
      if (name === "1D") {
        await modal.getByText("No price history in this period.").waitFor();
        continue;
      }
      await chart.locator("polyline").waitFor();
      assert.equal(await chart.locator("polyline").getAttribute("stroke-dasharray"), null);
      assert.equal(await chart.locator("circle").count(), 1);
      assert.equal(await chart.locator(".price-delta").count(), 0);
      assert.equal(await chart.locator("svg").count(), 1);
      if(name === "7D") assert.equal((await chart.locator("polyline").getAttribute("points")).split(" ").length,2);
      if (name === "30D") {
        const line = await chart.locator("polyline").getAttribute("points");
        assert(Math.abs(Number(line.split(",")[0]) - 400 * 16 / 30) < 0.01);
      }
    }
    assert.doesNotMatch(await modal.innerText(), /\[Test\]|Devnet|Independent order|Local quote|test quote/i);
    const fits = () => modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1);
    assert(await fits());
    if (process.env.CHART_SHOTS) await p.screenshot({path:"/tmp/order-chart-mobile.jpg"});
    assert.equal(orders.length, 0);
    await btn("Close dialog").click();
    assert.equal(orders.length, 0);
    await tile.click();
    const qty = modal.getByLabel("Contracts", { exact: true });
    await qty.fill("0");
    assert(await modal.locator("button[type=submit]").isDisabled());
    await qty.fill("12");
    const submit = modal.locator("button[type=submit]");
    await submit.click();
    await modal.getByText("Test wallet rejected").waitFor();
    assert.equal(confirmed, 0);
    assert.equal(orders[0].postId, posts[0].id);
    assert.equal(orders[0].side, posts[0].side);
    assert.equal(orders[0].qty, 12);
    assert.equal(orders[0].rewardMicros, 12 * orders[0].price * 20);
    assert.equal(orders[0].totalMicros, 12 * orders[0].price * 10100);
    assert(!orders[0].copied && !orders[0].recipient);
    await p.evaluate(() => {
      window.approveFixture = true;
    });
    await p.setViewportSize({ width: 1280, height: 960 });
    await modal.locator("button[data-side=" + (orders[0].side === "YES" ? "NO" : "YES") + "]").click();
    assert.equal(await chart.getAttribute("data-side"), orders[0].side === "YES" ? "NO" : "YES");
    assert(await fits());
    if (process.env.CHART_SHOTS) await p.screenshot({path:"/tmp/order-chart-desktop.jpg"});
    await submit.evaluate((el) => {
      el.click();
      el.click();
    });
    await modal.getByText(/Confirmed/).waitFor();
    assert.equal(orders.length, 2);
    assert.equal(confirmed, 1);
    assert.equal(orders[1].price, 100 - orders[0].price);
    assert.equal(orders[1].postId, posts[0].id);
    console.log(
      "Shared position → Devnet order OK. Dismiss, invalid quantity, reject, opposite side, double click and confirmed receipt checked.",
    );
  } finally {
    await browser.close();
    await db.begin(async (q) => {
      const [m] = await q`select id from members where auth_subject=${"solana:" + address}`;
      if (m) {
        await q`delete from wallet_sessions where member=${m.id}`;
        await q`delete from requests where member=${m.id}`;
        await q`delete from members where id=${m.id}`;
      }
      await q`delete from login_challenges where address=${address}`;
    });
    await db.end();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
