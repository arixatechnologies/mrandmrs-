import test from "node:test";
import assert from "node:assert/strict";
import { readSheet } from "read-excel-file/node";
import { excelWorkbook } from "./excel-download";
import { readSpreadsheet } from "./spreadsheet";

test("Excel workbooks preserve client fields, numbers, Unicode and formula-like text", async () => {
  const rows = [["firstName", "phone", "birthday", "notes"], ["Priya", "07410410123", "2000-02-03", "=1+1"], ["José", "9876543210", "", "hello, world"]];
  const result = await readSheet(excelWorkbook("Clients", rows));
  assert.deepEqual(result.map(row => row.map(cell => cell ?? "")), rows);
});

test("imports reject non-Excel and oversized files before parsing", async () => {
  await assert.rejects(readSpreadsheet(new File(["a,b"], "clients.csv")), /\.xlsx/);
  await assert.rejects(readSpreadsheet(new File([new Uint8Array(2_000_001)], "clients.xlsx")), /under 2 MB/);
});
