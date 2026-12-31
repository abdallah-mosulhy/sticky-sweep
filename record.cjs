// Developer utility. Regenerate only when refreshing the recorded browser comparison.
const fs = require("node:fs");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { sweep } = require("./sticky-sweep.js");
const engines = require("playwright");
(async () => {
  const data = {};
  for (const engine of ["chromium", "firefox", "webkit"]) {
    const channel = engine === "chromium" ? process.env.STICKY_CHANNEL : undefined;
    const browser = await engines[engine].launch({ channel });
    try {
      const page = await browser.newPage({ viewport: { width: 1240, height: 910 } });
      await page.goto(pathToFileURL(resolve("index.html")).href);
      await page.waitForFunction(() => document.getElementById("vresult").textContent !== "Y");
      await page.locator("#sample").fill("0");
      const trace = await page
        .locator("#corner")
        .evaluate(sweep, { edge: "top", root: "#outer", to: 480, samples: 25 });
      const version = browser.version();
      const brand =
        channel === "chrome"
          ? "Chrome"
          : { chromium: "Chromium", firefox: "Firefox", webkit: "WebKit" }[engine];
      data[engine] = { name: brand + " " + version, trace };
      console.log(engine, version, trace.status, trace.chain);
    } finally {
      await browser.close();
    }
  }
  fs.writeFileSync(
    "examples.js",
    "// Measured in the default nested fixture at 1240 x 910 using record.cjs\nconst examples = " +
      JSON.stringify(data, null, 2) +
      ";\n",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
