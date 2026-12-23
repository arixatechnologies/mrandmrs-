import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { excelWorkbook } from "./excel-download";

test("Excel export creates a genuine workbook with numeric counts, bold headers and frozen first row", () => {
  const content = excelWorkbook("Lifetime Client Statistics", [["Metric", "Count", "Period"], ["Lifetime Unique Clients", 7, "Lifetime"], ["Unique Clients in Range", 0, "2026-12-01 to 2026-12-01"]]);
  assert.deepEqual([...content.slice(0, 4)], [0x50, 0x4b, 3, 4]);
  const files = unzipSync(content);
  assert.deepEqual(Object.keys(files).sort(), ["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"].sort());
  assert.match(strFromU8(files["xl/workbook.xml"]), /sheet name="Lifetime Client Statistics"/);
  assert.match(strFromU8(files["[Content_Types].xml"]), /spreadsheetml\.sheet\.main\+xml/);
  const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
  assert.match(sheet, /<c r="B2"><v>7<\/v><\/c>/); assert.match(sheet, /<c r="B3"><v>0<\/v><\/c>/);
  assert.match(sheet, /r="A1" s="1" t="inlineStr"/); assert.match(sheet, /state="frozen"/); assert.match(sheet, /dimension ref="A1:C3"/);
  assert.match(strFromU8(files["xl/_rels/workbook.xml.rels"]), /Target="worksheets\/sheet1.xml"/);
});

test("Excel cells retain Unicode, escape XML and keep formula-looking text literal", () => {
  const cells = ["=SUM(B2:B3)", "+1", "@SUM(A1)", "<tag> & \"quotes\"", "హలో ₹ 😀", true, null, "bad" + String.fromCharCode(0) + "text", ...Array.from({ length: 20 }, () => 1)];
  const files = unzipSync(excelWorkbook("Mr & Mrs / [Report]", [cells]));
  const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
  assert.ok(!sheet.includes("<f>")); assert.match(sheet, /<t xml:space="preserve">=SUM\(B2:B3\)<\/t>/);
  assert.match(sheet, /&lt;tag&gt; &amp; &quot;quotes&quot;/); assert.ok(sheet.includes("హలో ₹ 😀"));
  assert.match(sheet, /t="b"><v>1<\/v>/); assert.ok(sheet.includes("badtext")); assert.match(sheet, /r="AA1"/);
  assert.match(strFromU8(files["xl/workbook.xml"]), /Mr &amp; Mrs/);
});

test("Excel supports empty reports and rejects invalid numeric values and oversized columns", () => {
  assert.match(strFromU8(unzipSync(excelWorkbook("???", []))["xl/workbook.xml"]), /name="Report"/);
  assert.throws(() => excelWorkbook("Report", [[NaN]]), /finite/);
  assert.throws(() => excelWorkbook("Report", [[Infinity]]), /finite/);
  assert.throws(() => excelWorkbook("Report", [Array.from({ length: 16_385 }, () => "")]), /limits/);
});
