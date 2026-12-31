"use strict";

const byId = (id) => document.getElementById(id);
const outer = byId("outer"),
  rail = byId("rail"),
  corner = byId("corner");
const plot = byId("plot"),
  sample = byId("sample");
const statuses = ["held", "partial", "missed", "inconclusive"];
let edge = "top",
  live = {},
  imported = [],
  names = [],
  epoch = 0;

const traces = () => (imported.length ? imported : [live[edge]]);
const nested = () => ["clip", "hidden"].includes(byId("scene").value);
const xRoot = () => (nested() ? rail : outer);
const format = (n) => String(Math.round(n * 10) / 10);
const text = (id, t) => {
  byId(id).textContent = t;
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function fixture() {
  const scene = byId("scene").value;
  byId("fixture").dataset.scene = scene;
  const stations = [
    "West Quay",
    "Museum",
    "Union Park",
    "Academy",
    "Cedar Hill",
    "Woodbridge",
    "Glassworks",
    "North Station",
    "Oakridge",
    "Haven",
    "Crescent",
    "Riverfront",
    "Canal End",
    "East Pier",
    "Signal Hill",
    "Pine Grove",
    "Highgate",
    "Bayview",
    "Port Road",
    "Rosefield",
  ];
  const short = scene === "short";
  byId("tail").hidden = !short;
  const rows = byId("rows");
  rows.replaceChildren();
  const pad = (n) => String(n).padStart(2, "0");
  for (let i = -1; i < (short ? 5 : stations.length); i++) {
    const row = document.createElement("div");
    row.className = i < 0 ? "line head" : "line";
    row.style.setProperty(
      "--route",
      ["#294de0", "#008679", "#ca6527"][Math.floor(Math.max(i, 0) / 3) % 3],
    );
    for (let j = -1; j < 10; j++) {
      const cell = document.createElement("div");
      const minutes = 365 + 37 * j + 5 * i;
      cell.textContent =
        j < 0
          ? stations[i] || ""
          : i < 0
            ? "R " + (101 + j)
            : pad(Math.floor(minutes / 60)) + ":" + pad(minutes % 60);
      row.append(cell);
    }
    rows.append(row);
  }
  rail.scrollTop = rail.scrollLeft = outer.scrollTop = outer.scrollLeft = 0;
}

async function runLab() {
  const run = ++epoch;
  imported = [];
  names = [];
  byId("fixture").hidden = byId("layouts").hidden = byId("engine").hidden = false;
  byId("record").hidden = true;
  byId("back").hidden = byId("error").hidden = byId("imports").hidden = true;
  byId("scene").disabled = false;
  document.querySelector(".switch").hidden = false;
  byId("save").disabled = false;
  text("fixtureTitle", "Live timetable");
  fixture();
  const options = { to: 480, samples: 25, frames: 0 };
  const top = await StickySweep.sweep(corner, { ...options, root: outer });
  const left = await StickySweep.sweep(corner, { ...options, edge: "left", root: xRoot() });
  if (run !== epoch) return;
  live = { top, left };
  text("vresult", top.status);
  text("hresult", left.status);
  render();
}

function hintFor(t) {
  const scene = byId("scene").value;
  if (imported.length) {
    if (imported.length === 2) {
      const delta = t.points.findIndex((p, i) => p.match !== imported[1].points[i].match);
      if (delta < 0)
        return "Both traces agree on gap tolerance at every sample. Check actual offsets in the table.";
      const a = t.points[delta],
        b = imported[1].points[delta];
      return (
        "First difference at " +
        format(a.requested) +
        "px requested. A measured a " +
        format(a.gap) +
        "px gap. B measured " +
        format(b.gap) +
        "px." +
        (Math.abs(a.actual - b.actual) > 1 ? " The actual scroll offsets also differ." : "")
      );
    }
    return (
      "Expected " +
      format(t.gap) +
      "px ± " +
      format(t.tolerance) +
      "px." +
      (t.issues.length ? " Observations: " + t.issues.join(", ") : " No sampling warnings.")
    );
  }
  if (t.status === "inconclusive") return "Check the sample range. " + t.issues.join(", ") + ".";
  if (edge === "left")
    return (
      "The blue cell is measured against the left edge of the " +
      (nested()
        ? "inner rail. The outer panel controls vertical travel."
        : "timetable. Both axes share this scroll container.")
    );
  if (scene === "clip")
    return t.status === "held"
      ? "This browser keeps the blue cell at the top while its wrapper scrolls sideways. Try switching to hidden."
      : "This browser lets the cell scroll out of view. Compare the wrapper’s computed overflow with the one-container layout.";
  if (scene === "hidden")
    return "The inner rail computes to hidden on Y. It can capture sticky positioning even with zero vertical travel.";
  if (scene === "short")
    return "The cell reaches its parent’s lower boundary. A longer outer scroll region cannot extend that parent.";
  if (scene === "inset")
    return "The cell has top: auto and bottom: auto. It can still stick horizontally because left is set.";
  return "One scroll container controls both axes. The cell should stay at the same inset throughout this interval.";
}

function render() {
  const [t, b] = traces();
  if (!t) return;
  if (!imported.length) {
    for (const k of ["left", "top"]) byId(k).setAttribute("aria-pressed", String(k === edge));
    const overflow = getComputedStyle(rail);
    text(
      "layout",
      nested() ? "rail · " + overflow.overflowX + " / " + overflow.overflowY : "one scroller",
    );
    text(
      "explain",
      "Watch the blue STATION cell. " +
        (nested()
          ? "The inner rail scrolls horizontally. The outer panel scrolls vertically."
          : "Drag the slider or scroll the timetable to follow its position."),
    );
  }
  text("axisLabel", cap(t.edge) + " gap / px");
  text("samples", t.points.length + " samples");
  text("status", (b ? "A · " : "") + cap(t.status));
  byId("status").dataset.ok = t.status === "held";
  const best = t.spans.reduce((acc, s) => (!acc || s.to - s.from > acc.to - acc.from ? s : acc), null);
  text(
    "summary",
    b
      ? "B · " + cap(b.status)
      : t.status === "inconclusive"
        ? "Check sampling"
        : best
          ? (t.status === "held" ? "" : "Held ") + format(best.from) + " – " + format(best.to) + " px"
          : "No sustained hold",
  );
  text("hint", hintFor(t));
  sample.max = String(t.points.length - 1);
  sample.value = String(Math.floor(t.points.length / 3));
  text("min", format(t.from) + "px");
  text("max", format(t.to) + "px");
  text("rangeLabel", imported.length ? "Inspect a sample" : "Inspect a scroll position");
  if (imported.length) showTable();
  inspectSample();
}

function inspectSample(move = true) {
  const [t, b] = traces();
  if (!t) return;
  const i = Number(sample.value);
  const p = t.points[i];
  if (move && !imported.length) {
    outer.scrollTop = edge === "top" ? p.actual : 0;
    xRoot().scrollLeft = edge === "left" ? p.actual : 0;
  }
  text(
    "value",
    format(p.actual) +
      "px scroll  /  " +
      format(p.gap) +
      (b ? " vs " + format(b.points[i].gap) : "") +
      "px gap",
  );
  sample.setAttribute("aria-valuetext", byId("value").textContent);
  if (imported.length) {
    const rows = byId("body").children;
    for (const row of rows) row.classList.remove("current");
    rows[i].classList.add("current");
    const box = byId("imports");
    box.scrollTop = rows[i].offsetTop - byId("body").offsetTop - box.clientHeight / 2 + 40;
  }
  chart();
}
function trackScroll() {
  if (imported.length || !live[edge]) return;
  const offset = edge === "top" ? outer.scrollTop : xRoot().scrollLeft;
  const points = live[edge].points;
  const best = points.reduce((a, b) =>
    Math.abs(offset - b.actual) < Math.abs(offset - a.actual) ? b : a,
  );
  const index = points.indexOf(best);
  if (index !== Number(sample.value)) {
    sample.value = String(index);
    inspectSample(false);
  }
}

function chart() {
  const list = traces(),
    t = list[0];
  if (!t) return;
  const width = plot.clientWidth,
    height = plot.clientHeight;
  const all = list.flatMap((tr) => tr.points.map((p) => p.gap));
  const low = Math.min(t.gap - 8, ...all),
    high = Math.max(t.gap + 8, ...all);
  const left = width < 340 ? 54 : 61,
    right = width - 25;
  const x = (val) => left + ((right - left) * (val - t.from)) / (t.to - t.from || 1);
  const y = (val) => height - 39 - ((height - 69) * (val - low)) / (high - low);
  plot.replaceChildren();
  const draw = (name, props, label) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, val] of Object.entries(props)) el.setAttribute(key, val);
    if (label !== undefined) el.textContent = label;
    plot.append(el);
  };
  for (let i = 0; i <= 4; i++) {
    const val = t.from + (i * (t.to - t.from)) / 4;
    if (i && t.to === t.from) break;
    draw("line", { x1: x(val), x2: x(val), y1: 22, y2: height - 32, class: "gridline" });
    draw("text", { x: x(val), y: height - 14, "text-anchor": "middle" }, format(val));
  }
  const ticks = [t.gap];
  for (const val of [low, high, (Math.min(...all) + Math.max(...all)) / 2]) {
    if (ticks.every((old) => Math.abs(y(old) - y(val)) > 21)) ticks.push(val);
  }
  for (const tick of ticks) {
    draw("text", { x: left - 10, y: y(tick) + 4, "text-anchor": "end" }, format(tick));
    draw("line", {
      x1: left,
      x2: right,
      y1: y(tick),
      y2: y(tick),
      class: tick === t.gap ? "expected" : "gridline",
    });
  }
  const idx = Number(sample.value);
  const mx = x(t.points[idx].requested);
  draw("line", { x1: mx, x2: mx, y1: 22, y2: height - 32, class: "marker" });
  for (const [j, tr] of list.entries()) {
    draw("polyline", {
      class: j ? "second" : "main",
      points: tr.points.map((p) => x(p.requested) + "," + y(p.gap)).join(" "),
    });
    const p = tr.points[idx];
    draw("circle", {
      cx: mx,
      cy: y(p.gap),
      r: j ? 3 : 5,
      fill: j ? "#ffad78" : "#78e7c3",
      stroke: "#10233b",
      "stroke-width": 1.5,
    });
  }
}

function showTable() {
  byId("layouts").hidden = byId("engine").hidden = true;
  byId("imports").hidden = byId("back").hidden = false;
  byId("fixture").hidden = byId("scene").disabled = byId("save").disabled = true;
  document.querySelector(".switch").hidden = true;
  text("fixtureTitle", byId("record").hidden ? "Recorded samples" : "Nested · auto clip");
  text("layout", "CSS px");
  text(
    "explain",
    "A (solid) · " +
      names[0] +
      (names[1] ? "  /  B (dashed) · " + names[1] : "") +
      (byId("record").hidden ? "" : " · Captured at 1240 × 910. These are saved runs."),
  );
  const head = byId("columns"),
    body = byId("body");
  head.replaceChildren();
  body.replaceChildren();
  const add = (row, tag, value) => {
    const c = document.createElement(tag);
    c.textContent = value;
    row.append(c);
  };
  for (const name of [
    "Request",
    "A scroll",
    "A gap",
    ...(imported.length === 2 ? ["B scroll", "B gap"] : []),
  ])
    add(head, "th", name);
  for (let i = 0; i < imported[0].points.length; i++) {
    const row = document.createElement("tr");
    add(row, "td", format(imported[0].points[i].requested));
    for (const t of imported) {
      add(row, "td", format(t.points[i].actual));
      add(row, "td", format(t.points[i].gap));
    }
    body.append(row);
  }
}
function check(t) {
  const number = (v) => Number.isFinite(v) && Math.abs(v) < 1e9;
  if (
    !t ||
    t.version !== 1 ||
    !Array.isArray(t.points) ||
    !t.points.length ||
    t.points.length > 201 ||
    ![t.from, t.to, t.gap, t.tolerance].every(number) ||
    t.from < 0 ||
    t.from > t.to ||
    t.tolerance < 0 ||
    !["left", "right", "top", "bottom"].includes(t.edge) ||
    !statuses.includes(t.status) ||
    !t.points.every(
      (p, i) =>
        p &&
        [p.requested, p.actual, p.gap].every(number) &&
        p.requested >= t.from - 0.001 &&
        p.requested <= t.to + 0.001 &&
        (!i || p.requested >= t.points[i - 1].requested) &&
        p.match === Math.abs(p.gap - t.gap) <= t.tolerance,
    ) ||
    !Array.isArray(t.issues) ||
    !t.issues.every((v) => typeof v === "string" && v.length < 80) ||
    !Array.isArray(t.spans) ||
    !t.spans.every((s) => s && number(s.from) && number(s.to))
  )
    throw Error("Choose a Sticky Sweep v1 trace saved as JSON.");
  return t;
}

function failure(error) {
  text("error", error.message);
  byId("error").hidden = false;
}
function compareEngines() {
  const entries = [examples.chromium, examples[byId("against").value]];
  ++epoch;
  imported = entries.map((e) => check(e.trace));
  names = entries.map((e) => e.name);
  byId("error").hidden = true;
  byId("record").hidden = false;
  render();
}
if (examples.chromium) {
  byId("record").firstChild.textContent = examples.chromium.name.split(".")[0] + " vs ";
  for (const option of byId("against").options) option.textContent = examples[option.value].name;
}
byId("engine").onclick = byId("against").onchange = compareEngines;
byId("open").onclick = () => byId("upload").click();
byId("upload").onchange = async (event) => {
  const files = [...event.target.files];
  event.target.value = "";
  if (!files.length) return;
  try {
    if (files.length > 2 || files.some((f) => f.size > 250000))
      throw Error("Select one or two JSON traces up to 250 KB each.");
    const data = await Promise.all(files.map(async (f) => check(JSON.parse(await f.text()))));
    const [a, b] = data;
    if (
      b &&
      (["edge", "gap", "tolerance", "from", "to"].some((k) => a[k] !== b[k]) ||
        a.points.length !== b.points.length ||
        a.points.some((p, i) => p.requested !== b.points[i].requested))
    )
      throw Error("Compare traces with the same edge, gap, tolerance, interval and sample grid.");
    byId("record").hidden = true;
    ++epoch;
    imported = data;
    names = files.map((f) => f.name);
    byId("error").hidden = true;
    render();
  } catch (e) {
    failure(e instanceof SyntaxError ? Error("The selected file is not valid JSON.") : e);
  }
};
byId("save").onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(live[edge], null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "sticky-" + byId("scene").value + "-" + edge + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
for (const k of ["top", "left"])
  byId(k).onclick = () => {
    edge = k;
    render();
  };
byId("back").onclick = byId("scene").onchange = () => runLab().catch(failure);
sample.oninput = () => inspectSample();
outer.addEventListener("scroll", trackScroll);
rail.addEventListener("scroll", trackScroll);
new ResizeObserver(chart).observe(plot);
document.querySelector("nav a").onclick = () => {
  byId("guide").open = true;
};
runLab().catch(failure);
