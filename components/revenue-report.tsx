"use client";

import { useId, useState } from "react";
import { yearlyBillComparison } from "@/lib/dashboard-charts";
import { formatINR } from "@/lib/money";
import type { Transaction } from "@/lib/transactions";
import { ChartTooltip } from "./chart-tooltip";

type Detail = { month: string; year: number; value: number; count: number };

export function RevenueReport({ records, anchor }: { records: Transaction[]; anchor: string }) {
  const titleId = useId(), descriptionId = useId();
  const [yearInput, setYearInput] = useState("");
  const [hover, setHover] = useState<Detail | null>(null);
  const [focused, setFocused] = useState<Detail | null>(null);
  const currentYear = Number(anchor.slice(0, 4));
  const year = yearInput ? Number(yearInput) : currentYear - 1;
  const validYear = /^\d{4}$/.test(String(year)) && year >= 1900 && year < currentYear;
  const data = validYear ? yearlyBillComparison(records, anchor, year) : [];
  const maxValue = Math.max(0, ...data.flatMap(row => [row.value, row.previousValue]));
  const maxCount = Math.max(0, ...data.flatMap(row => [row.count, row.previousCount]));
  const baseline = 270, band = 105, chartWidth = Math.max(500, 90 + data.length * 120);
  const hasData = data.some(row => row.count || row.previousCount);
  const detail = hover ?? focused;

  return <section className="dashboard-analytics-card revenue-report-card" aria-labelledby={titleId}>
    <header><h2 id={titleId}>Revenue Report</h2></header>
    <div className="revenue-report-content">
      <div className="revenue-report-controls"><p id={descriptionId} className="revenue-report-note">{currentYear || "Current year"} compared with {validYear ? year : "an earlier year"} · up to six months ending {anchor || "at the selected date"}</p><label>Compare with year <input aria-label="Revenue comparison year" type="number" min="1900" max={currentYear - 1} step="1" placeholder={currentYear ? String(currentYear - 1) : "Year"} value={yearInput} onChange={event => { setYearInput(event.target.value); setHover(null); setFocused(null); }}/></label></div>
      {!validYear && anchor ? <p className="revenue-report-error" role="alert">Enter a year from 1900 to {currentYear - 1}.</p> : <>
        <p className="revenue-report-note">The latest month includes days 1–{Number(anchor.slice(8, 10))} in both years. Other months are complete. The dashboard date determines the end date.</p>
        <div className="revenue-report-plot" tabIndex={0} role="region" aria-label="Monthly bill comparison chart; scroll horizontally on small screens">
          <ChartTooltip detail={detail ? `${detail.month} ${detail.year} | ${formatINR(detail.value)} | ${detail.count.toLocaleString("en-IN")} ${detail.count === 1 ? "bill" : "bills"}` : null}/>
          <svg viewBox={`0 0 ${chartWidth} 330`} role="group" aria-labelledby={titleId} aria-describedby={descriptionId}>
            {[0, 1, 2, 3, 4].map(index => <line key={index} x1="52" x2={chartWidth - 10} y1={baseline - index * band / 2} y2={baseline - index * band / 2} className="revenue-report-grid"/>)}
            <text x="17" y="164" transform="rotate(-90 17 164)" textAnchor="middle" className="revenue-report-axis">Relative scale</text>
            {data.map((row, index) => {
              const month = new Date(row.label + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
              const x = 62 + index * 120;
              return <g key={row.label} className="revenue-report-month" data-month={row.label} data-value={row.value} data-count={row.count} data-previous-value={row.previousValue} data-previous-count={row.previousCount}>
                {([{ barYear: year, value: row.previousValue, count: row.previousCount, x, prefix: "previous" }, { barYear: currentYear, value: row.value, count: row.count, x: x + 46, prefix: "current" }] as const).map(bar => {
                  const valueHeight = maxValue ? Math.max(0, bar.value / maxValue * band) : 0;
                  const countHeight = maxCount ? bar.count / maxCount * band : 0;
                  const label = `${month} ${bar.barYear}: bill value ${formatINR(bar.value)}, ${bar.count.toLocaleString("en-IN")} ${bar.count === 1 ? "bill" : "bills"}`;
                  const details = { month, year: bar.barYear, value: bar.value, count: bar.count };
                  return <g key={bar.barYear} className={`revenue-report-bar revenue-report-${bar.prefix}`} role="button" tabIndex={0} aria-label={label} onMouseEnter={() => setHover(details)} onMouseLeave={() => setHover(null)} onFocus={() => setFocused(details)} onBlur={() => setFocused(null)} onClick={() => setHover(details)}>
                    <rect x={bar.x} y={baseline - valueHeight} width="38" height={valueHeight} className="revenue-report-value-segment"/>
                    <rect x={bar.x} y={baseline - valueHeight - countHeight} width="38" height={countHeight} className="revenue-report-count-segment"/>
                    <rect x={bar.x} y={baseline - Math.max(valueHeight + countHeight, 10)} width="38" height={Math.max(valueHeight + countHeight, 10)} className="revenue-report-hit"/>
                    <text x={bar.x + 19} y="290" textAnchor="middle" className="revenue-report-year">{String(bar.barYear).slice(-2)}</text>
                  </g>;
                })}
                <text x={x + 42} y="315" textAnchor="middle" className="revenue-report-month-label">{month}</text>
              </g>;
            })}
          </svg>
        </div>
        <div className="revenue-report-detail" aria-live="polite">{detail ? <><strong>{detail.month} {detail.year}</strong><span>Bill value: {formatINR(detail.value)}</span><span>Bill count: {detail.count.toLocaleString("en-IN")}</span></> : "Hover over, tap, or focus a bar to see its bill value and count."}</div>
        <ul className="revenue-report-legend" aria-label="Revenue report legend"><li><i className="revenue-report-previous-value-key" aria-hidden="true"/>{year} Bill Value</li><li><i className="revenue-report-previous-count-key" aria-hidden="true"/>{year} Bill Count</li><li><i className="revenue-report-current-value-key" aria-hidden="true"/>{currentYear} Bill Value</li><li><i className="revenue-report-current-count-key" aria-hidden="true"/>{currentYear} Bill Count</li></ul>
        {!hasData && <p className="revenue-report-empty">No bills recorded for these months.</p>}
        <p className="revenue-report-note">Bill values (₹) and counts (bills) use separate relative scales; stacked heights are illustrative and cannot be added together. Bill value is the invoice total, including unpaid balances and credit sales.</p>
        <div className="revenue-report-accessible"><table><caption>Monthly bill comparison</caption><thead><tr><th scope="col">Month</th><th scope="col">{year} Bill Value</th><th scope="col">{year} Bill Count</th><th scope="col">{currentYear} Bill Value</th><th scope="col">{currentYear} Bill Count</th></tr></thead><tbody>{data.map(row => <tr key={row.label}><th scope="row">{row.label.slice(5)}</th><td>{formatINR(row.previousValue)}</td><td>{row.previousCount}</td><td>{formatINR(row.value)}</td><td>{row.count}</td></tr>)}</tbody></table></div>
      </>}
    </div>
  </section>;
}
