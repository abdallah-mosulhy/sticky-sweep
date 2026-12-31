import { test } from "playwright/test";
import { sweep, assertPinned } from "./sticky-sweep";

test("the red order bar stays 8px below the panel edge", async ({ page }, info) => {
  await page.setContent(`<!doctype html>
    <div class="orders" style="height: 200px; overflow: auto; border: 4px solid">
      <div style="height: 64px"></div>
      <div class="bar" style="position: sticky; top: 8px; background: tomato">Orders</div>
      <div style="height: 900px"></div>
    </div>`);

  const trace = await page.locator(".bar").evaluate(sweep, {
    root: ".orders",
    edge: "top" as const,
    gap: 8,
    from: 80,
    to: 480,
  });
  await info.attach("sticky.json", {
    body: JSON.stringify(trace, null, 2),
    contentType: "application/json",
  });
  assertPinned(trace);
});
