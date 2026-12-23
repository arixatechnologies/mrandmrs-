"use client";

import { useId } from "react";
import { monthlyRevenueComparison, revenueAmountLabel } from "@/lib/dashboard-charts";
import { formatINR } from "@/lib/money";
import type { Transaction } from "@/lib/transactions";

export function RevenueReport({ records, anchor }: { records: Transaction[]; anchor: string }) {
  const titleId = useId(), descriptionId = useId();
  const data = monthlyRevenueComparison(records, anchor);
  const maximum = Math.max(3, ...data.flatMap(row => [row.value, row.previousValue]));
  const magnitude = 10 ** Math.floor(Math.log10(maximum / 3));
  const step = [1, 2, 5, 10].find(value => value >= maximum / 3 / magnitude)! * magnitude;
  const scale = Math.ceil(maximum / step) * step, baseline = 300, plotHeight = 230;
  const hasData = data.some(row => row.count || row.previousValue);
  return <section className="dashboard-analytics-card revenue-report-card" aria-labelledby={titleId}>
    <header><h2 id={titleId}>Revenue Report</h2></header>
    <div className="revenue-report-content">
      <p id={descriptionId} className="revenue-report-note">Last three calendar months · compared with the same months one year earlier</p>
      <div className="revenue-report-plot" tabIndex={0} role="region" aria-label="Monthly revenue comparison chart; scroll horizontally on small screens">
        <svg viewBox="0 0 640 380" role="img" aria-labelledby={titleId} aria-describedby={descriptionId}>
          <title>Current bill value, current bill count and previous year revenue</title>
          {Array.from({ length: Math.round(scale / step) + 1 }, (_, index) => {
            const value = index * step, y = baseline - value / scale * plotHeight;
            return <g key={index}><line x1="72" x2="624" y1={y} y2={y} stroke="#e2e3e5" strokeWidth="1.5"/><text x="59" y={y + 5} textAnchor="end" className="revenue-report-tick">{value ? revenueAmountLabel(value) : "0"}</text></g>;
          })}
          {data.map((row, index) => {
            const x = 97 + index * 182, height = row.value / scale * plotHeight, previousHeight = row.previousValue / scale * plotHeight;
            const date = new Date(row.label + "-01T00:00:00Z"), month = date.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
            const bills = row.count.toLocaleString("en-IN");
            return <g key={row.label} className="revenue-report-month" data-month={row.label} data-value={row.value} data-count={row.count} data-previous-value={row.previousValue}>
              <title>{month} {row.label.slice(0, 4)}: current bill value {formatINR(row.value)}, {bills} bills; {row.previousMonth} revenue {formatINR(row.previousValue)}</title>
              <rect className="revenue-report-current-bar" x={x} y={baseline - height} width="66" height={height} rx="5"/>
              <rect className="revenue-report-previous-bar" x={x + 76} y={baseline - previousHeight} width="66" height={previousHeight} rx="5"/>
              <text className="revenue-report-value" x={x + 33} y={baseline - height - 15} textAnchor="middle">{revenueAmountLabel(row.value)}</text>
              <text className="revenue-report-value" x={x + 109} y={baseline - previousHeight - 15} textAnchor="middle">{revenueAmountLabel(row.previousValue)}</text>
              {height >= 64 ? <g className="revenue-report-count-badge">
                <rect x={x} y={baseline - 64} width="66" height="64" rx="3"/>
                <text x={x + 33} y={baseline - 32} textAnchor="middle" fontSize={bills.length > 5 ? 15 : 20} fontWeight="700">{bills}</text>
                <text x={x + 33} y={baseline - 13} textAnchor="middle" fontSize="12">{row.count === 1 ? "Bill" : "Bills"}</text>
              </g> : <text className="revenue-report-small-count" x={x + 33} y={baseline + 19} textAnchor="middle">{bills} {row.count === 1 ? "bill" : "bills"}</text>}
              <text className="revenue-report-month-label" x={x + 71} y="343" textAnchor="middle">{month}</text>
              <text className="revenue-report-year" x={x + 71} y="363" textAnchor="middle">{row.label.slice(0, 4)}</text>
            </g>;
          })}
        </svg>
      </div>
      <ul className="revenue-report-legend" aria-label="Revenue report legend"><li><i className="revenue-report-current-key" aria-hidden="true"/>Current Bill Value</li><li><i className="revenue-report-count-key" aria-hidden="true"/>Current Bill Count</li><li><i className="revenue-report-previous-key" aria-hidden="true"/>Previous Year Revenue</li></ul>
      {!hasData && <p className="revenue-report-empty">No bills or revenue recorded for these months.</p>}
      <p className="revenue-report-note">Bill counts are labels, not rupee amounts. Values follow dashboard sales revenue, excluding prepaid and gift-card credit sales.</p>
      <div className="revenue-report-accessible"><table><caption>Monthly revenue comparison</caption><thead><tr><th scope="col">Month</th><th scope="col">Current Bill Value</th><th scope="col">Current Bill Count</th><th scope="col">Previous Year Revenue</th></tr></thead><tbody>{data.map(row => <tr key={row.label}><th scope="row">{row.label} vs {row.previousMonth}</th><td>{formatINR(row.value)}</td><td>{row.count}</td><td>{formatINR(row.previousValue)}</td></tr>)}</tbody></table></div>
    </div>
  </section>;
}
