import { downloadExcel, type ExcelCell } from "./excel-download";

export const spreadsheetAccept = ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function downloadSpreadsheet(filename: string, rows: readonly (readonly unknown[])[]) {
  const excelRows = rows.map(row => row.map((cell): ExcelCell =>
    cell == null || typeof cell === "string" || typeof cell === "number" || typeof cell === "boolean" ? cell : String(cell)
  ));
  const name = filename.replace(/\.(csv|xlsx)$/i, "") || "export";
  downloadExcel(`${name}.xlsx`, name, excelRows);
}

/** Read the first worksheet and normalize its cells for the existing import validators. */
export async function readSpreadsheet(file: File): Promise<string[][]> {
  if (!file.name.toLowerCase().endsWith(".xlsx")) throw new Error("Choose an .xlsx Excel workbook.");
  if (file.size > 2_000_000) throw new Error("Choose an Excel workbook under 2 MB.");
  try {
    const { readSheet } = await import("read-excel-file/browser");
    const rows = await readSheet(file);
    if (rows.length > 5001 || rows.some(row => row.length > 256)) throw new Error("A workbook can have at most 5,000 data rows and 256 columns.");
    const timeColumns = new Set((rows[0] ?? []).flatMap((cell, index) => typeof cell === "string" && ["time", "checkin", "checkout"].includes(cell.trim().toLowerCase()) ? [index] : []));
    return rows.map((row, rowIndex) => Array.from(row, (cell, columnIndex) => {
      if (cell == null) return "";
      if (rowIndex > 0 && timeColumns.has(columnIndex) && (cell instanceof Date || typeof cell === "number" && cell >= 0 && cell < 1)) {
        const fraction = cell instanceof Date ? (cell.getUTCHours() * 60 + cell.getUTCMinutes()) : Math.round(cell * 1440);
        if (!Number.isFinite(fraction) || fraction >= 1440) throw new Error("The workbook contains an invalid time.");
        return `${String(Math.floor(fraction / 60)).padStart(2, "0")}:${String(fraction % 60).padStart(2, "0")}`;
      }
      if (cell instanceof Date) {
        if (Number.isNaN(cell.getTime())) throw new Error("The workbook contains an invalid date.");
        return cell.toISOString().slice(0, 10);
      }
      return String(cell);
    }));
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith("A workbook can") || error.message.includes("invalid date") || error.message.includes("invalid time"))) throw error;
    throw new Error("Could not read the Excel workbook. Please use a valid, unprotected .xlsx file.");
  }
}
