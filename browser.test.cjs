const { before, after, test } = require("node:test");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { sweep, assertPinned } = require("./sticky-sweep.js");
const engine = process.env.STICKY_ENGINE || "chromium";
let browser, page;
const errors = [];
let expectedPageError;
async function expectedRejection(args, re) {
  // Firefox also surfaces rejected evaluate() calls as page errors.
  expectedPageError = re;
  try {
    await assert.rejects(run(args), re);
  } finally {
    expectedPageError = undefined;
  }
}
before(async () => {
  browser = await require("playwright")[engine].launch({
    headless: true,
    channel: engine === "chromium" ? process.env.STICKY_CHANNEL : undefined,
  });
  console.log(engine, browser.version());
  page = await browser.newPage({ viewport: { width: 980, height: 600 } });
  page.on("pageerror", (e) => {
    if (!expectedPageError?.test(e.message)) errors.push(e.message);
  });
  page.setDefaultTimeout(4500);
});
after(async () => {
  await browser?.close();
  assert.deepEqual(errors, []);
});

const html = (extra = "", inside = '<div id="target"></div><div class="pad"></div>') =>
  page.setContent(
    "<!doctype html><style>body{margin:0}#root{height:200px;width:260px;overflow:auto;border:7px solid}#target{position:sticky;top:0;height:40px;width:80px;background:orange}.pad{height:850px}" +
      extra +
      '</style><div id="root">' +
      inside +
      "</div>",
  );
const run = (args = {}) =>
  page.locator("#target").evaluate(sweep, { root: "#root", frames: 0, ...args });

test("Playwright serialized function validates an inset inside a bordered scrollport", async () => {
  await html("#target{top:13px}#root{scroll-behavior:smooth}");
  await page.locator("#root").evaluate((r) => r.scrollTo({ top: 37, behavior: "instant" }));
  const trace = assertPinned(await run({ gap: 13, from: 50, to: 300, frames: 1, samples: 5 }));
  assert.equal(trace.points.length, 5);
  assert.deepEqual(trace.spans, [{ from: 50, to: 300, count: 5 }]);
  assert.equal(await page.locator("#root").evaluate((r) => r.scrollTop), 37);
});
test("viewport, no explicit root", async () => {
  await html("#root{overflow:visible;border:0;height:auto}.pad{height:1800px}");
  assertPinned(await run({ root: undefined, to: 500 }));
});
test("partial range identifies the first mismatch and parent release", async () => {
  await html(
    "",
    '<section><div id="target"></div><div style="height:150px"></div></section><div class="pad"></div>',
  );
  const trace = await run({ to: 400, samples: 9 });
  assert.equal(trace.status, "partial");
  assert.deepEqual(trace.spans, [{ from: 0, to: 150, count: 4 }]);
  assert.equal(trace.firstMiss.gap, -50);
  assert.throws(() => assertPinned(trace), /first mismatch at 200/);
});
test("single point of contact does not count as a pinned interval", async () => {
  await html("#target{top:auto}");
  const trace = await run({ to: 500 });
  assert.equal(trace.status, "missed");
  assert.equal(trace.points[0].match, true);
  assert.ok(trace.issues.includes("auto-inset"));
});
test("rejects static and fixed false positives", async () => {
  await html("#target{position:fixed;top:7px}");
  const trace = await run();
  assert.ok(trace.points.every((p) => p.match));
  assert.throws(() => assertPinned(trace), /not-sticky/);
});
test("horizontal LTR with independent inner overflow", async () => {
  await html(
    "#target{left:0}.x{overflow-x:auto;overflow-y:hidden}.wide{width:1200px}",
    '<div class="x"><div class="wide"><div id="target"></div><div class="pad"></div></div></div>',
  );
  assertPinned(await run({ root: ".x", edge: "left", to: 370 }));
  const y = await run({ to: 370 });
  assert.equal(y.status, "missed");
  assert.equal(y.chain[0].overflow, "hidden");
  assert.equal(y.chain[0].travel, 0);
});
test("clip and auto record actual per-axis behavior without assuming support", async () => {
  await html(
    "#target{left:0}.x{overflow:auto clip}.wide{width:1200px}",
    '<div class="x"><div class="wide"><div id="target"></div><div class="pad"></div></div></div>',
  );
  const y = await run({ to: 360, samples: 7, frames: 1 });
  const x = await run({ root: ".x", edge: "left", to: 360, samples: 7, frames: 1 });
  assertPinned(x);
  console.log("auto clip", { x: x.status, y: y.status, overflow: y.chain[0]?.overflow });
  assert.ok(["held", "missed"].includes(y.status));
  const independent = await page.evaluate(() => {
    const root = document.querySelector("#root");
    root.scrollTop = 180;
    return (
      document.querySelector("#target").getBoundingClientRect().top -
      root.getBoundingClientRect().top -
      root.clientTop
    );
  });
  assert.equal(y.points[3].gap, independent);
});
test("RTL right edge uses positive distances", async () => {
  await html(
    "#root{direction:rtl}#target{right:0}.wide{width:1100px}",
    '<div class="wide"><div id="target"></div></div>',
  );
  const trace = assertPinned(await run({ edge: "right", to: 360 }));
  assert.equal(trace.points.at(-1).actual, 360);
});
test("bottom edge measured from inner border", async () => {
  await html("#target{top:auto;bottom:6px}", '<div class="pad"></div><div id="target"></div>');
  assertPinned(await run({ edge: "bottom", gap: 6, to: 400 }));
});
test("does not count a range that the browser clamped", async () => {
  await html();
  const trace = await run({ to: 2000 });
  assert.ok(trace.issues.includes("offset-mismatch"));
  assert.throws(() => assertPinned(trace), /range-too-short/);
});
test("no travel fails even when the target starts flush", async () => {
  await html(".pad{height:20px}");
  const trace = await run();
  assert.equal(trace.status, "inconclusive");
  assert.equal(trace.points.length, 1);
  assert.throws(() => assertPinned(trace), /no-travel/);
});
test("scroll interruptions cannot pass a pinned assertion", async () => {
  await html();
  await page.locator("#root").evaluate((r) =>
    r.addEventListener("scroll", () => {
      if (r.scrollTop > 55) r.scrollTop = 55;
    }),
  );
  const trace = await run({ from: 100, to: 300, frames: 3, samples: 3 });
  assert.equal(trace.status, "inconclusive");
  assert.ok(trace.issues.includes("offset-mismatch"));
});
test("restores the initial offset on a detached target", async () => {
  await html();
  await page.locator("#root").evaluate((r) => {
    r.scrollTop = 33;
    r.addEventListener("scroll", () => {
      if (r.scrollTop > 140) r.querySelector("#target")?.remove();
    });
  });
  await expectedRejection({ from: 150, to: 200, frames: 3, samples: 3 }, /detached/);
  assert.equal(await page.locator("#root").evaluate((r) => r.scrollTop), 33);
});
test("shadow root target finds host ancestor", async () => {
  await html("", '<div id="host"></div>');
  await page.locator("#host").evaluate((el) => {
    el.attachShadow({ mode: "open" }).innerHTML =
      '<div id="target" style="position:sticky;top:0;height:28px"></div><div style="height:900px"></div>';
  });
  assertPinned(await run({ to: 400 }));
});
test("input validation", async () => {
  await html();
  for (const args of [
    { samples: 1 },
    { samples: 202 },
    { edge: "x" },
    { gap: NaN },
    { tolerance: -1 },
    { frames: 12 },
    { to: 0 },
    { from: 90, to: 50 },
    { root: "#missing" },
  ]) {
    await expectedRejection(
      args,
      /Use 2 to|Unknown edge|Expected finite|Use 0 to|End must exceed|Scroll root must/,
    );
  }
});
test("nonzero tolerance and fractional gaps", async () => {
  await html("#target{top:1.5px}");
  assertPinned(await run({ gap: 2, tolerance: 0.6 }));
  assert.equal((await run({ gap: 2, tolerance: 0.1 })).status, "missed");
});
test("a moving range is flagged", async () => {
  await html();
  await page.locator("#root").evaluate((r) => {
    r.addEventListener(
      "scroll",
      () => {
        r.querySelector(".pad").style.height = "1080px";
      },
      { once: true },
    );
  });
  const t = await run({ from: 50, to: 200, frames: 3, samples: 3 });
  assert.throws(() => assertPinned(t), /range-changed/);
});
const openLab = async (file = "index.html") => {
  await page.setViewportSize({ width: 1240, height: 910 });
  await page.goto(pathToFileURL(resolve(file)).href);
  await page.waitForFunction(() => document.getElementById("vresult").textContent !== "Y");
};
const element = (id) => page.locator("#" + id);
const makeFile = (name, trace) => ({
  name,
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(trace)),
});
test("all five lab layouts are real scroll fixtures", async () => {
  await openLab();
  for (const [scene, expected] of Object.entries({
    single: "held",
    short: "partial",
    hidden: "missed",
    inset: "missed",
    clip: null,
  })) {
    await element("scene").selectOption(scene);
    if (expected) assert.equal(await element("vresult").textContent(), expected);
    assert.equal(await element("hresult").textContent(), "held");
    await element("left").click();
    await element("sample").fill("21");
    const actual = await page.evaluate(() => {
      const rail = document.querySelector("#rail"),
        outer = document.querySelector("#outer");
      return [
        Math.max(rail.scrollLeft, outer.scrollLeft),
        document.querySelector("#corner").getBoundingClientRect().left -
          outer.getBoundingClientRect().left,
      ];
    });
    assert.equal(actual[0], 420);
    assert.ok(Math.abs(actual[1]) <= 1);
    await element("top").click();
  }
});
test("short parent reaches the expected release step", async () => {
  await openLab();
  await element("scene").selectOption("short");
  await element("sample").fill("15");
  assert.match(await element("value").textContent(), /300px scroll.*-90px gap/);
  assert.match(await element("summary").textContent(), /0 .* 200 px/);
});
test("switching the recorded browser pair updates the evidence", async () => {
  await openLab();
  await element("engine").click();
  assert.equal(await page.locator("#plot polyline").count(), 2);
  assert.match(await element("hint").textContent(), /at 20px requested/);
  assert.match(await element("explain").textContent(), /Firefox 153/);
  await element("against").selectOption("webkit");
  assert.match(await element("explain").textContent(), /WebKit 26/);
  assert.equal(await page.locator("#body tr").count(), 25);
  await element("back").click();
  assert.equal(await element("fixture").isVisible(), true);
});
test("JSON comparison and invalid input handling", async () => {
  await html();
  const a = await run({ to: 200 });
  await html("#target{top:auto}");
  const b = await run({ to: 200 });
  await openLab();
  const input = element("upload");
  await input.setInputFiles(makeFile("bad.json", { version: 1 }));
  await element("error").waitFor();
  await input.setInputFiles([makeFile("a.json", a), makeFile("b.json", { ...b, edge: "left" })]);
  await page.getByText(/Compare traces with the same edge/).waitFor();
  await input.setInputFiles([makeFile("a.json", a), makeFile("b.json", b)]);
  await element("imports").waitFor();
  assert.ok(!(await element("error").isVisible()));
  assert.match(await element("summary").textContent(), /Missed/);
  assert.equal(await page.locator("#body tr").count(), 17);
  await element("back").click();
  assert.equal(await element("engine").isVisible(), true);
});
test("save lab trace and load it back", async () => {
  await openLab();
  const pending = page.waitForEvent("download");
  await element("save").click();
  const download = await pending;
  const a = JSON.parse(require("node:fs").readFileSync(await download.path(), "utf8"));
  assert.equal(a.points.length, 25);
  await element("upload").setInputFiles(makeFile("copy.json", a));
  await element("imports").waitFor();
  assert.equal(await page.locator("#plot polyline").count(), 1);
  await download.delete();
});
test("offline release uses no remote resources and fits narrow screens", async () => {
  const requests = [];
  const listen = (req) => {
    if (/^https?:/.test(req.url())) requests.push(req.url());
  };
  page.on("request", listen);
  require("./bundle.cjs");
  await openLab("dist/sticky-sweep.html");
  for (const w of [320, 390, 720, 960, 1240]) {
    await page.setViewportSize({ width: w, height: 800 });
    await element("scene").selectOption("short");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await element("engine").click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.ok(await element("imports").evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await element("back").click();
  }
  assert.deepEqual(requests, []);
  page.off("request", listen);
});
