/*! Sticky Sweep 1.0.0 | MIT | github.com/abdallah-mosulhy/sticky-sweep */
(function () {
  "use strict";

  // This function travels into the browser through locator.evaluate().
  // Keep every dependency it needs inside its body.
  async function sweep(target, options = {}) {
    if (!target || !target.isConnected || target.nodeType !== 1) {
      throw new Error("Expected a connected sticky element");
    }
    const doc = target.ownerDocument;
    const view = doc.defaultView;
    const { edge = "top", gap = 0, tolerance = 1, samples = 17, from = 0, frames = 1 } = options;
    const vertical = edge === "top" || edge === "bottom";
    if (!vertical && edge !== "right" && edge !== "left") throw new Error("Unknown edge");
    if (![gap, tolerance, from].every(Number.isFinite) || tolerance < 0 || from < 0) {
      throw new Error("Expected finite gap, nonnegative tolerance and start");
    }
    if (!Number.isInteger(samples) || samples < 2 || samples > 201)
      throw new Error("Use 2 to 201 samples");
    if (!Number.isInteger(frames) || frames < 0 || frames > 8) throw new Error("Use 0 to 8 frames");

    const parent = (el) => el.assignedSlot || el.parentElement || el.getRootNode().host;
    const ancestors = [];
    for (let el = parent(target); el; el = parent(el)) ancestors.push(el);
    const viewport = options.root == null;
    const root = viewport
      ? doc.scrollingElement
      : typeof options.root === "string"
        ? ancestors.find((el) => el.matches(options.root))
        : options.root;
    if (!root || !ancestors.includes(root))
      throw new Error("Scroll root must be an ancestor of the target");
    if (!viewport && root === doc.scrollingElement) throw new Error("Omit root for a viewport sweep");
    const css = (el) => view.getComputedStyle(el);
    const extent = () => (vertical ? root.clientHeight : root.clientWidth);
    const range = () => Math.max(0, (vertical ? root.scrollHeight : root.scrollWidth) - extent());
    const initialRange = range();
    const to = options.to === undefined ? initialRange : options.to;
    if (!Number.isFinite(to) || to < from || (to === from && (to !== 0 || options.to !== undefined))) {
      throw new Error("End must exceed start");
    }
    const sign = !vertical && css(root).direction === "rtl" ? -1 : 1;
    const offset = () => (vertical ? root.scrollTop : root.scrollLeft * sign);
    const initial = { left: root.scrollLeft, top: root.scrollTop };
    const move = (pos) => (viewport ? view : root).scrollTo({ ...pos, behavior: "instant" });
    const tick = () =>
      new Promise((resolve) => {
        let id = view.requestAnimationFrame(() => {
          view.clearTimeout(timer);
          resolve();
        });
        const timer = view.setTimeout(() => {
          view.cancelAnimationFrame(id);
          resolve();
        }, 150);
      });
    const wait = async () => {
      for (let i = 0; i < frames; i++) await tick();
    };
    const style = css(target);
    const position = style.position;
    const inset = style[edge];
    const chain = [];
    for (const el of ancestors) {
      if (el === root) break;
      const st = css(el);
      const overflow = vertical ? st.overflowY : st.overflowX;
      if (st.display !== "contents" && overflow !== "visible") {
        chain.push({
          tag: el.localName,
          depth: ancestors.indexOf(el) + 1,
          overflow,
          travel: vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth,
        });
      }
    }

    const points = [];
    const issues = new Set();
    if (to > initialRange + 0.5) issues.add("range-too-short");
    if (initialRange === 0) issues.add("no-travel");
    if (css(root).writingMode !== "horizontal-tb") issues.add("writing-mode");
    if (css(root).scrollSnapType !== "none") issues.add("snap-enabled");

    const measure = (requested) => {
      if (!target.isConnected || !root.isConnected || !target.getClientRects().length) {
        throw new Error("Target or scroll root detached or has no layout box");
      }
      const box = target.getBoundingClientRect();
      const start = viewport
        ? 0
        : vertical
          ? root.getBoundingClientRect().top + root.clientTop
          : root.getBoundingClientRect().left + root.clientLeft;
      const distance =
        edge === "left" || edge === "top" ? box[edge] - start : start + extent() - box[edge];
      const actual = offset();
      if (Math.abs(actual - requested) > 1) issues.add("offset-mismatch");
      if (Math.abs(range() - initialRange) > 1) issues.add("range-changed");
      if (css(target).position !== "sticky") issues.add("not-sticky");
      const size = vertical ? box.height : box.width;
      if (size <= 0 || extent() === 0) issues.add("empty-box");
      points.push({ requested, actual, gap: distance, match: Math.abs(distance - gap) <= tolerance });
    };

    try {
      for (let i = 0; i < (to === from ? 1 : samples); i++) {
        const requested = from + ((to - from) * i) / (samples - 1);
        move(vertical ? { top: requested } : { left: requested * sign });
        await wait();
        measure(requested);
      }
    } finally {
      move(initial);
      if (frames) await tick();
    }
    const restored =
      Math.abs(initial.left - root.scrollLeft) <= 1 && Math.abs(initial.top - root.scrollTop) <= 1;
    if (!restored) issues.add("restore-mismatch");

    const spans = [];
    let begin = null;
    for (let i = 0; i <= points.length; i++) {
      if (points[i]?.match) {
        if (begin === null) begin = i;
      } else if (begin !== null) {
        const a = points[begin].actual,
          b = points[i - 1].actual;
        if (b - a > 1) spans.push({ from: a, to: b, count: i - begin });
        begin = null;
      }
    }
    const firstMiss = points.find((p) => !p.match) || null;
    const actualTravel = points[points.length - 1].actual - points[0].actual;
    if (actualTravel <= 1) issues.add("no-travel");
    if (inset === "auto") issues.add("auto-inset");
    if (chain.some((c) => c.overflow !== "clip")) issues.add("inner-overflow");
    const invalid = [
      "range-too-short",
      "offset-mismatch",
      "no-travel",
      "range-changed",
      "restore-mismatch",
      "writing-mode",
      "empty-box",
      "not-sticky",
    ];
    const status = invalid.some((k) => issues.has(k))
      ? "inconclusive"
      : !firstMiss
        ? "held"
        : spans.length
          ? "partial"
          : "missed";
    return {
      version: 1,
      edge,
      gap,
      tolerance,
      from,
      to,
      initialRange,
      position,
      inset,
      restored,
      points,
      spans,
      firstMiss,
      chain,
      issues: Array.from(issues),
      status,
    };
  }

  function assertPinned(trace) {
    if (trace.status !== "held") {
      const p = trace.firstMiss;
      const why = trace.issues.length ? " [" + trace.issues.join(", ") + "]" : "";
      const detail = p
        ? ", first mismatch at " +
          p.actual.toFixed(1) +
          "px: got " +
          p.gap.toFixed(1) +
          "px, expected " +
          trace.gap +
          "px ± " +
          trace.tolerance
        : "";
      throw new Error(
        "Sticky " +
          trace.edge +
          " " +
          trace.status +
          " over " +
          trace.from +
          ".." +
          trace.to +
          "px" +
          detail +
          why,
      );
    }
    return trace;
  }

  if (typeof module === "object" && module.exports) module.exports = { sweep, assertPinned };
  else globalThis.StickySweep = { sweep, assertPinned };
})();
