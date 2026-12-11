const { chromium } = require("/phase-playwright");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

async function main() {
  const scope = process.argv[2];
  if (!["ticket", "journey"].includes(scope)) throw Error("Choose ticket or journey");
  const out = process.env.PHASE_EVIDENCE;
  const entries = new Set(["index.html", "preview.html", "preview.mjs", "punch-model.mjs"]);
  const server = http.createServer((request, response) => {
    const name = request.url.slice(1);
    if (!entries.has(name)) return response.writeHead(404).end();
    response.setHeader("content-type", name.endsWith(".mjs") ? "text/javascript" : "text/html; charset=utf-8");
    response.end(fs.readFileSync(path.join(__dirname, "..", name)));
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: "/opt/google/chrome/chrome", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    const page = await browser.newPage({ viewport: { width: 760, height: 420 } });
    await page.context().tracing.start({ snapshots: true, screenshots: true });
    const rows = [];
    async function record(id, selector, expected, caption) {
      const observed = await page.locator(selector).textContent();
      const capture = scope + "-" + id + ".png";
      await page.screenshot({ path: path.join(out, capture) });
      rows.push({ id: scope + "-" + id, selector, observed, expected, caption, capture, trace: "trace.zip" });
    }
    const origin = "http://127.0.0.1:" + server.address().port;
    if (scope === "journey") {
      await page.goto(origin + "/index.html");
      await page.getByRole("link", { name: "Open ticket preview" }).click();
      await record("initial-count", "#punch-count", "0 punches", "New ticket before a request");
    } else {
      await page.goto(origin + "/preview.html");
    }
    const request = page.getByRole("button", { name: "Request", exact: true });
    await request.click();
    await record("first-count", "#punch-count", "1 punch", "Count after one request");
    await request.click();
    await record("second-count", "#punch-count", "2 punches", "Count after a second request on the same ticket");
    await record("original-punch", "#punches circle:first-child title", "Punch 1 at (20, 24)", "First visible mark after the second request");
    const marks = await page.locator("#punches circle").evaluateAll(nodes => nodes.map(n => [n.getAttribute("cx"), n.getAttribute("cy")]));
    await page.context().tracing.stop({ path: path.join(out, "trace.zip") });
    fs.writeFileSync(path.join(out, "readbacks.json"), JSON.stringify(rows));
    execFileSync("python3", [path.join(__dirname, "coverage.py"), out], { stdio: "inherit" });
    console.log(JSON.stringify({ scope, rows, marks }));
    if (rows.some(row => row.observed !== row.expected) || JSON.stringify(marks) !== '[["20","24"],["36","24"]]') process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
