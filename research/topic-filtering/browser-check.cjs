// Run against a local, opt-in Next.js server. Never submits orders.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

async function check(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(12000);
  await page.goto(process.argv[2] || "http://127.0.0.1:3196", { waitUntil: "domcontentloaded" });
  const response = page.waitForResponse(r => new URL(r.url()).pathname === "/api/markets");
  const button = page.getByRole("button", { name: "Markets", exact: true });
  await button.waitFor();
  const start = performance.now();
  await button.click();
  const { markets, partial } = await (await response).json();
  const dialog = page.getByRole("dialog");
  const select = dialog.locator(".market-filters select").first();
  await dialog.locator(".market-list strong").first().waitFor();
  const openMs = performance.now() - start;
  const example = markets.find(m => m.topicModel === "T4" && m.topics.length > 1);
  assert.ok(example, "No live T4 secondary label in this sample");
  const labels = m => m.topics?.length ? m.topics : [m.category];
  const choices = [...new Set(markets.flatMap(labels))].sort();
  assert.deepEqual(await select.locator("option").allTextContents(), ["All topics", ...choices]);
  const search = dialog.getByPlaceholder("Question or ticker");
  await search.fill(example.ticker);
  for (const topic of example.topics) {
    await select.selectOption(topic);
    await dialog.getByText(example.ticker, { exact: true }).waitFor();
  }
  await dialog.getByRole("button", { name: "Clear filters" }).click();
  assert.equal(await select.inputValue(), "");
  assert.equal(await search.inputValue(), "");
  const samples = await select.evaluate(async (element, expected) => {
    const results = [];
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    for (let i = 0; i < 55; i++) {
      const [topic, count] = expected[i % expected.length];
      const before = performance.now();
      element.value = topic;
      element.dispatchEvent(new Event("change", { bubbles:true }));
      await frame();
      await frame();
      const elapsed = performance.now() - before;
      const status = element.closest("dialog").querySelector('[role="status"]').textContent;
      if (parseInt(status, 10) !== count) throw Error(topic + " count mismatch: " + status);
      if (i >= 5) results.push(elapsed);
    }
    return results.sort((a,b) => a-b);
  }, choices.map(t => [t, markets.filter(m => labels(m).includes(t)).length]));
  assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth + 1), "Horizontal overflow");
  assert.deepEqual(errors, []);
  await page.close();
  return { width, markets: markets.length, partial, topics: choices.length,
    T4: markets.filter(m => m.topicModel === "T4").length,
    T0: markets.filter(m => m.topicModel === "T0").length,
    openMs: Math.round(openMs), changes: samples.length, p95Ms: +samples[47].toFixed(2) };
}

(async () => {
  const browser = await chromium.launch({channel: "chrome", headless: true});
  try {
    const results = [];
    for (const width of [1440, 390]) results.push(await check(browser, width));
    console.log(JSON.stringify({ browser: browser.version(), results }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
