// Pass a local HTML file from traffic.py --html ... --admission ... --paced ...
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const json = await readFile(new URL("../research/scaling/paced.json.gz", import.meta.url));
const { runs } = JSON.parse(gunzipSync(json));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN, timeout:120000, args:["--disable-gpu","--no-proxy-server"],
});
try {
  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(120000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(pathToFileURL(process.argv[2]).href);
  assert.deepEqual(errors, []);
  const mode = page.locator("#mode"), rows = page.locator("tbody tr");
  const plot = name => page.locator('[data-plot="' + name + '"]');
  const ms = t => t >= 1e9 ? (t/1e9).toFixed(2)+" s" : (t/1e6).toFixed(1)+" ms";
  for (const [name, pair] of [["clock1", [0,1]], ["clock2", [3,2]]]) {
    await mode.selectOption(name);
    await plot("finish").click();
    const table = await rows.allTextContents();
    for (const [i, run] of pair.entries()) {
      const { report, completion_ns: ends } = runs[run];
      const sorted = ends.slice().sort((a,b) => a-b);
      const values = await rows.nth(i).locator("td").allTextContents();
      assert.deepEqual(values, [String(report.over_50ms), String(report.missed_deadlines),
        ms(sorted[5699]), ms(sorted[5939]), ms(sorted[5999])]);
      await page.locator("[data-peak]").nth(i).click();
      assert.equal(Number(await page.locator("#tick").inputValue()), 1+ends.indexOf(sorted[5999]));
    }
    await page.locator('[data-rate="12.5"]').click();
    assert.deepEqual(await rows.allTextContents(), table);
    await plot("queue").click();
    const limited = await rows.allTextContents();
    await page.locator('[data-rate="40"]').click();
    assert.notDeepEqual(await rows.allTextContents(), limited);
    await plot("cpu").click();
    await plot("finish").click();
    assert.deepEqual(await rows.allTextContents(), table);
    await mode.selectOption("fixed");
    assert.equal(await plot("finish").isVisible(), false);
    assert.equal(await plot("queue").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#budget").isVisible(), false);
  }
  let routes = 0;
  for (const choice of await mode.locator("option").evaluateAll(opts => opts.map(o => o.value))) {
    await mode.selectOption(choice);
    const seed = page.locator("#route");
    for (const option of await seed.locator("option").evaluateAll(opts => opts.map(o => o.value))) {
      await seed.selectOption(option);
      assert.equal(await rows.count(), 2);
      assert.doesNotMatch((await rows.allTextContents()).join(" "), /NaN|undefined/);
      ++routes;
    }
  }
  assert.equal(routes, 15);
  await mode.selectOption("clock1");
  for (const width of [320, 390, 600, 768, 1366]) {
    await page.setViewportSize({width, height:960});
    await page.waitForFunction(() => {
      const canvas = document.getElementById("queue");
      return canvas.width === Math.ceil(canvas.clientWidth * devicePixelRatio);
    });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
  }
  assert.deepEqual(errors, []);
  console.log("Both 20 Hz pairs, fifteen comparisons, queue controls, peak ticks and five widths passed.");
} finally {
  await browser.close();
}
