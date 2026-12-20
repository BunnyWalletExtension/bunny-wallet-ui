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
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    p.setDefaultTimeout(15000);
    const btn = (name) => p.getByRole("button", { name, exact: true });
    await p.exposeFunction("testProof", (msg) => {
      const buf = Buffer.from(msg);
      assert(
        buf.toString().includes("Sign in to BunnyWallet") &&
          buf.toString().includes(origin) &&
          buf.toString().includes(address),
      );
      return [...crypto.sign(null, buf, privateKey)];
    });
    await p.addInitScript((address) => {
      const chains = ["solana:mainnet", "solana:devnet"];
      const account = { address, chains, features: ["solana:signMessage", "solana:signAndSendTransaction"] };
      const w = {
        name: "Test only",
        chains,
        features: {
          "standard:connect": { connect: async () => ({ accounts: [account] }) },
          "standard:events": { on: () => () => {} },
          "solana:signMessage": {
            signMessage: async ({ message }) => [
              { signedMessage: message, signature: Uint8Array.from(await window.testProof([...message])) },
            ],
          },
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
      window.addEventListener("wallet-standard:app-ready", ({ detail }) => detail.register(w));
    }, address);
    let orders = [],
      confirmed = 0,
      posts = [];
    await p.route("**/api/lending**", (r) => r.fulfill({ json: {} }));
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
    await p.goto(origin + "/trader-studio", { waitUntil: "domcontentloaded" });
    await p.locator(".studio-locked button").waitFor();
    await p.waitForTimeout(500);
    await p.locator(".studio-locked button").click();
    await btn("Test only").click();
    await btn("Verify wallet").click();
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
