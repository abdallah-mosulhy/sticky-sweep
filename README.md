# Sticky Sweep · CSS sticky positioning in Playwright

**Catch a sticky header that lets go halfway down the page.** Measure its distance from a scrollport edge at real scroll offsets. Assert an interval in Playwright, then compare two browser runs in an offline viewer.

[Open the live lab](https://abdallah-mosulhy.github.io/sticky-sweep/) · [Download one offline HTML file](https://github.com/abdallah-mosulhy/sticky-sweep/releases/download/v1.0.0/sticky-sweep.html) · [Playwright example](example.spec.ts) · [بالعربية](README.ar.md) · [More examples](https://abdallah-mosulhy.github.io/kitfold-html/examples.html)

[![Sticky table cell → Switch overflow mode → Compare offsets](walkthrough.gif)](https://abdallah-mosulhy.github.io/sticky-sweep/)

<details>
<summary>View the original still image</summary>

[![A captured Chrome run holds the cell at the top while a Firefox run moves it out of view in the same nested layout](preview.png)](https://abdallah-mosulhy.github.io/sticky-sweep/)

</details>

## See the difference in 30 seconds

1. Open the lab and drag the slider. The blue cell belongs to a wide timetable. Its outer panel scrolls vertically and its inner rail scrolls horizontally.
2. Switch between `overflow: auto clip` and `overflow: auto hidden`. Check both directions. Try **Short parent** to see the cell release after its parent runs out of room.
3. Choose **Compare browsers** to inspect recorded samples from the same fixture. **Open traces** accepts your own JSON files locally.

### A measured example

We swept the nested `auto clip` fixture from 0 to 480 CSS pixels at a 1240 × 910 viewport. The saved vertical traces contain 25 points. The first nonzero request already revealed a difference.

| Browser in this run | Computed inner overflow Y | Top gap at 160px | Horizontal check |
| --- | --- | ---: | --- |
| Chrome 159.0.8154.113 | clip | 0px | Held |
| Firefox 153.0 | hidden | −160px | Held |
| Playwright WebKit 26.5 | hidden | −160px | Held |

These observations describe the tested builds on Windows. Use the live fixture for your browser. See [the saved traces](examples.js), [Chrome’s explanation of single-axis scroll containers](https://developer.chrome.com/blog/single-axis-scroll-containers-ready-for-testing) and the [CSSWG discussion about detecting the behavior](https://github.com/w3c/csswg-drafts/issues/13677).

## Put the check in a test

Install the release tarball in a project that uses Playwright. There are no runtime dependencies. The package includes TypeScript declarations.

```sh
npm install -D https://github.com/abdallah-mosulhy/sticky-sweep/releases/download/v1.0.0/sticky-sweep-1.0.0.tgz
```

```js
const { sweep, assertPinned } = require('sticky-sweep');
const fs = require('node:fs');

// Wait for your fixture, fonts and data to settle before measuring.
const corner = page.locator('.corner');
const vertical = await corner.evaluate(sweep, {
  root: '.panel', edge: 'top', gap: 0, from: 80, to: 480, samples: 21
});
const horizontal = await corner.evaluate(sweep, {
  root: '.rail', edge: 'left', gap: 0, from: 0, to: 320
});
fs.writeFileSync('top.json', JSON.stringify(vertical));
assertPinned(vertical);
assertPinned(horizontal);
```

Pick an interval where the header **should** already be pinned. A deliberate lead-in or release outside that interval is fine. Set `gap` to your expected inset. For a direct TypeScript object literal, use `edge: "top" as const` or assign the options to a typed `Options` variable.

Prefer a classic script? Load [sticky-sweep.js](sticky-sweep.js) on a test page, then call `await StickySweep.sweep(element, options)`. You can pass an actual ancestor element as the root in that context. In Playwright use a selector.

## What the result means

| Status | Meaning |
| --- | --- |
| `held` | All sampled gaps were within tolerance and the scroll range was exercised. |
| `partial` | Some consecutive matching points spanned more than 1px, but at least one sample missed. |
| `missed` | No sustained matching span. A single point of contact is insufficient. |
| `inconclusive` | Check `issues`. Examples include insufficient travel, a clamped offset, range changes, a non-sticky target, or a failed restoration. |

`assertPinned(trace)` returns the trace only when it held. Otherwise it throws with the first mismatch if available. The report includes requested and actual scroll offsets, signed gaps, matching spans, computed position and inset, and intervening overflow ancestors. An inner overflow ancestor is a clue. The measured gap determines whether it held.

| Option | Default | Interpretation |
| --- | --- | --- |
| `root` | viewport | Nearest matching ancestor selector, including across an open shadow root. |
| `edge` | top | Physical top, bottom, left or right. |
| `gap`, `tolerance` | 0, 1 | Desired gap and allowed error in CSS pixels. |
| `from`, `to` | 0, maximum | Positive distances from the scroll origin. RTL X increases toward the left. |
| `samples` | 17 | 2–201 equally spaced requests, endpoints included. |
| `frames` | 1 | 0–8 animation frames after each scroll. Zero reads layout synchronously. A timer bounds each frame wait. |

Gaps run inward from the scrollport edge to the corresponding target border edge. Negative values indicate the target has crossed that edge. The chart plots gap against requested offset. Check actual offsets in the table, especially for snap containers. Comparisons require the same edge, target gap, tolerance and sampling grid. The viewer accepts one or two v1 traces up to 250 KB each. It uses recorded results and does not upload files.

## Limits

- Use a stable test page. The sweep **actively scrolls** a real container. It restores both original offsets in a `finally` block, but cannot undo lazy loading, analytics, focus changes or application side effects triggered by scrolling.
- Geometry is sampled in CSS pixels. This does not check occlusion, stacking, paint, visibility or the gaps between samples. Transformed or zoomed roots, reversed flex scrolling, vertical writing modes, pinch zoom and virtualized replacements are outside the supported model.
- Match each axis to the scrollport your design intends. Let the layout settle first. Avoid running two sweeps on the same fixture at once. The lab uses synchronous readings for its static timetable.
- The JSON contains geometry, computed style hints and tags. It excludes page text, URLs, screenshots, selectors and class names. Review your own reports before sharing.

## Development

Use Node 20+ and a recent browser. The demo works directly from `index.html`.

```sh
npm install
npx playwright install chromium firefox webkit
npm test
npx playwright test example.spec.ts
npm run bundle
```

Set `STICKY_ENGINE` to `firefox` or `webkit` to repeat the browser suite. Set `STICKY_CHANNEL=chrome` to use installed Chrome for Chromium runs. `node record.cjs` refreshes the three saved traces in `examples.js`. Review and update the documented observations when refreshing fixtures.

[MIT license](LICENSE)

## Related tools

- [Overflow Witness](https://github.com/abdallah-mosulhy/overflow-witness) — Find the source of horizontal scrolling in a live layout.
- [Screenshot Lanes](https://github.com/abdallah-mosulhy/screenshot-lanes) — Find the tiny visual change hidden by a large layout shift.
