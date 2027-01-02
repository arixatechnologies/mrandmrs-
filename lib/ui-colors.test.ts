import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { colorContrast, readableChartText, uiChartColors, uiPalette } from "./ui-colors";

test("premium brand text, actions and semantic messages meet normal-text contrast", () => {
  for (const [foreground, background] of [
    [uiPalette.navy, uiPalette.orange], [uiPalette.navy, uiPalette.orangeHover],
    [uiPalette.navy, uiPalette.sandal], [uiPalette.navy, "#FFFFFF"],
    [uiPalette.muted, uiPalette.canvas], [uiPalette.muted, "#FFFFFF"],
    [uiPalette.accentInk, "#FFFFFF"], [uiPalette.success, "#FFFFFF"], [uiPalette.danger, "#FFFFFF"],
  ]) assert.ok(colorContrast(foreground, background) >= 4.5, `${foreground} on ${background}`);
  assert.ok(colorContrast("#FFFFFF", uiPalette.orange) < 4.5, "White must not be used on bright orange actions");
  assert.ok(colorContrast(uiPalette.controlBorder, "#FFFFFF") >= 3, "Form boundaries must remain visible on white");
});

test("every chart series has a readable label on its own fill", () => {
  assert.equal(new Set(uiChartColors).size, uiChartColors.length);
  for (const color of uiChartColors) assert.ok(colorContrast(readableChartText(color), color) >= 4.5, color);
});

test("the global premium theme is loaded last and keeps the requested brand colours", () => {
  const layout = readFileSync("app/layout.tsx", "utf8");
  const imports = [...layout.matchAll(/import "\.\/(.+\.css)"/g)].map(match => match[1]);
  assert.equal(imports.at(-1), "premium-theme.css");
  const css = readFileSync("app/premium-theme.css", "utf8");
  for (const color of [uiPalette.navy, uiPalette.orange, uiPalette.sandal]) assert.ok(css.includes(color));
  assert.ok(css.includes("@media screen"), "Do not restyle invoice print documents");
});

test("shared Save buttons use orange action tokens, not success green", () => {
  const css = readFileSync("app/premium-theme.css", "utf8");
  const selector = ":is(.entry-dialog,.shift-timing-dialog,.attendance-entry-form)>footer button[type=submit]";
  const rule = css.slice(css.indexOf(selector), css.indexOf("}", css.indexOf(selector)));
  assert.ok(rule.includes("background:var(--primary)"));
  assert.ok(rule.includes("border-color:var(--primary)"));
  assert.ok(rule.includes("color:var(--primary-text)"));
  assert.ok(css.includes(selector + ":hover:not(:disabled)"));
});
