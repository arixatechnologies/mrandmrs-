"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { DataOptions } from "./data-options";
import { clientGenderCharts, clientMonthlyCharts, prepaidSalesMix, walkInGenderChart, type ClientChartDatum, type ClientChartSeries } from "@/lib/client-dashboard";
import { filterTransactions, type Transaction, type TransactionRange } from "@/lib/transactions";
import type { Client } from "@/lib/workspace-data";
import { formatINR } from "@/lib/money";
import { ChartRange, chartPeriodWindow, useChartPeriod, type ChartPeriod } from "./chart-range";
import { useToday } from "@/lib/workspace-store";
import { ChartTooltip, useChartTooltip } from "./chart-tooltip";
import { readableChartText } from "@/lib/ui-colors";

function ChartCard({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return <section className="client-reference-card"><header><h2>{title}</h2>{actions && <div className="client-chart-actions">{actions}</div>}</header>{children}</section>;
}

function CircularBreakdown({ title, data: source, currency = false, donut = false }: { title: string; data: ClientChartDatum[]; currency?: boolean; donut?: boolean }) {
  const id = useId(), [hidden, setHidden] = useState<string[]>([]);
  const tooltip = useChartTooltip();
  const data = source.filter(row => row.value > 0), visible = data.filter(row => !hidden.includes(row.label));
  const total = visible.reduce((sum, row) => sum + row.value, 0);
  const value = (amount: number) => currency ? formatINR(amount) : amount.toLocaleString("en-IN");
  const slices = visible.map((row, index) => {
    const fraction = total ? row.value / total : 0, offset = total ? visible.slice(0, index).reduce((sum, previous) => sum + previous.value, 0) / total : 0;
    const start = offset * Math.PI * 2 - Math.PI / 2, end = (offset + fraction) * Math.PI * 2 - Math.PI / 2;
    return { ...row, fraction, middle: (start + end) / 2, offset, path: `M180 180 L${180 + 168 * Math.cos(start)} ${180 + 168 * Math.sin(start)} A168 168 0 ${fraction > .5 ? 1 : 0} 1 ${180 + 168 * Math.cos(end)} ${180 + 168 * Math.sin(end)} Z` };
  });
  return <div className="client-breakdown" data-chart={donut ? "client-donut" : "client-pie"}>
    <ChartTooltip detail={tooltip.detail}/><svg viewBox="0 0 360 360" role="img" aria-labelledby={id}><title id={id}>{title}: {value(total)}{total === 0 ? ". No recorded values in this selection." : ""}</title>
      {total === 0 && <circle cx="180" cy="180" r={donut ? 140 : 168} fill={donut ? "none" : "#f1f3f8"} stroke="#e8edf4" strokeWidth={donut ? 56 : 1} />}
      {slices.map(row => <g key={row.label} tabIndex={0} role="img" aria-label={`${row.label}: ${value(row.value)}`} {...tooltip.events(`${row.label} | ${value(row.value)}`)}>
        {donut ? <circle cx="180" cy="180" r="140" pathLength="100" fill="none" stroke={row.color} strokeWidth="56" strokeDasharray={`${row.fraction * 100} ${100 - row.fraction * 100}`} strokeDashoffset={-row.offset * 100} transform="rotate(-90 180 180)"/> : row.fraction >= .999999 ? <circle cx="180" cy="180" r="168" fill={row.color}/> : <path d={row.path} fill={row.color} stroke="white" strokeWidth="2"/>}
        {row.fraction >= .035 && <text className="client-slice-percentage" style={{fill:readableChartText(row.color),stroke:"none"}} x={180 + (donut ? 140 : 126) * Math.cos(row.middle)} y={185 + (donut ? 140 : 126) * Math.sin(row.middle)} textAnchor="middle">{(row.fraction * 100).toFixed(1)}%</text>}
      </g>)}
      {donut && total > 0 ? <><text x="180" y="168" textAnchor="middle" className="client-donut-title">Total Value</text><text x="180" y="208" textAnchor="middle" className="client-donut-value">{value(total)}</text></> : total === 0 && <text x="180" y="185" textAnchor="middle" fill="#718096" fontSize="16">{data.length ? "No values selected" : "No data found!"}</text>}
    </svg>
    <ul className="client-chart-legend">{data.map(row => <li key={row.label}><button type="button" aria-pressed={!hidden.includes(row.label)} aria-label={`${hidden.includes(row.label) ? "Show" : "Hide"} ${row.label} in ${title}`} onClick={() => setHidden(current => current.includes(row.label) ? current.filter(label => label !== row.label) : [...current, row.label])}><i style={{ backgroundColor: row.color }} /><span className={hidden.includes(row.label) ? "client-series-hidden" : ""}>{row.label} | {value(row.value)}</span></button></li>)}</ul>
  </div>;
}

const monthLabel = (month: string) => new Date(month + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }).replace(" ", "-");

function MonthlyLines({ title, months, series, currency = false, area = false }: { title: string; months: string[]; series: ClientChartSeries[]; currency?: boolean; area?: boolean }) {
  const id = useId(), root = useRef<HTMLDivElement>(null);
  const tooltip = useChartTooltip();
  const [width, setWidth] = useState(650), [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    if (!root.current) return;
    const observer = new ResizeObserver(entries => { const measured = Math.floor(entries[0].contentRect.width); if (measured > 0) setWidth(Math.max(220, measured)); });
    observer.observe(root.current); return () => observer.disconnect();
  }, []);
  const visible = series.filter(row => !hidden.includes(row.label)), maximum = Math.max(1, ...visible.flatMap(row => row.values));
  const power = 10 ** Math.floor(Math.log10(maximum / 4));
  const step = currency ? Math.ceil(maximum / 4 / power) * power : Math.max(1, Math.ceil(maximum / 4)), ceiling = step * 4;
  const left = currency ? 76 : 46, right = width - 16;
  const x = (index: number) => months.length === 1 ? (left + right) / 2 : left + index * (right - left) / Math.max(1, months.length - 1);
  const y = (value: number) => 274 - value / ceiling * 240;
  const activity = visible.some(row => row.values.some(value => value > 0));
  const labelIndices = new Set(months.length <= 6 || width >= 650 ? months.map((_, index) => index) : [0, Math.floor((months.length - 1) / 2), months.length - 1]);
  return <figure className="client-monthly-chart" data-chart={area ? "client-area" : "client-lines"}>
    <div ref={root}><ChartTooltip detail={tooltip.detail}/><svg viewBox={`0 0 ${width} 325`} role="img" aria-labelledby={id}><title id={id}>{title}. {months.length ? `${monthLabel(months[0])} to ${monthLabel(months.at(-1)!)}.` : "No dates selected."}{activity ? "" : " No recorded activity in the visible series."}</title>
      {[0, 1, 2, 3, 4].map(index => <g key={index}><line x1={left} x2={right} y1={34 + index * 60} y2={34 + index * 60} stroke="#dfdfe4" /><text x={left - 10} y={39 + index * 60} textAnchor="end" fill="#213752" fontSize="13">{currency ? (step * (4 - index)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2, ...(ceiling >= 1_000_000 ? { notation: "compact" as const } : {}) }) : step * (4 - index)}</text></g>)}
      {visible.map(row => <g key={row.label} data-series={row.label}>
        {area && months.length > 1 && <polygon points={`${x(0)},274 ${row.values.map((value, index) => `${x(index)},${y(value)}`).join(" ")} ${x(months.length - 1)},274`} fill={row.color} opacity=".18" />}
        {months.length > 1 && <polyline points={row.values.map((value, index) => `${x(index)},${y(value)}`).join(" ")} fill="none" stroke={row.color} strokeWidth="4" strokeLinejoin="round" />}
        {row.values.map((value, index) => <circle key={months[index]} cx={x(index)} cy={y(value)} r="4.5" fill={row.color} stroke="transparent" strokeWidth="10" tabIndex={0} role="img" aria-label={`${monthLabel(months[index])}, ${row.label}: ${currency ? formatINR(value) : value}`} {...tooltip.events(`${monthLabel(months[index])} · ${row.label}: ${currency ? formatINR(value) : value}`)} />)}
      </g>)}
      {months.map((month, index) => labelIndices.has(index) && <text key={month} x={x(index)} y="303" textAnchor={months.length === 1 ? "middle" : index === 0 ? "start" : index === months.length - 1 ? "end" : "middle"} fill="#213752" fontSize="13">{monthLabel(month)}</text>)}
      {!activity && <text x={(left + right) / 2} y="146" textAnchor="middle" fill="#718096" fontSize="14">No recorded activity</text>}
    </svg></div>
    <figcaption><ul className="client-chart-legend client-line-legend">{series.map(row => <li key={row.label}><button type="button" aria-pressed={!hidden.includes(row.label)} onClick={() => setHidden(current => current.includes(row.label) ? current.filter(label => label !== row.label) : [...current, row.label])}><i style={{ backgroundColor: row.color }} /><span className={hidden.includes(row.label) ? "client-series-hidden" : ""}>{row.label}</span></button></li>)}</ul></figcaption>
  </figure>;
}

export function ClientDashboardAnalytics({ allRecords, records, clients, anchor, windowRange, range }: { allRecords: Transaction[]; records: Transaction[]; clients: Client[]; anchor: string; windowRange: { from: string; to: string } | null; range: TransactionRange }) {
  const today=useToday();
  const redemptionPeriod=useChartPeriod(anchor);
  const [ranges, setRanges] = useState<Record<string, ChartPeriod>>({});
  const periodFor=(title:string)=>ranges[title]?.range==="all"?null:ranges[title]?chartPeriodWindow(ranges[title],today||anchor):windowRange;
  const chartRecords = (title: string) => ranges[title] ? filterTransactions(allRecords, { query: "", method: "all", paymentStatus: "all", ...periodFor(title) }) : records;
  const monthlyFor = (title: string) => clientMonthlyCharts(allRecords, chartRecords(title), clients, anchor, periodFor(title));
  const genders = clientGenderCharts(clients, chartRecords("Revenue by Gender"));
  const revenue = monthlyFor("Revenue from Clients"), segment = monthlyFor("Customer Segment"), source = monthlyFor("Customer Source");
  const prepaid = prepaidSalesMix(filterTransactions(allRecords, { query: "", method: "all", paymentStatus: "all", ...redemptionPeriod.window }));
  const selector = (title: string) => <ChartRange label={title} value={ranges[title]?.range ?? range} custom={ranges[title]?.custom??(range==="custom"?windowRange??undefined:undefined)} onChange={(value,custom) => setRanges(current => ({ ...current, [title]: {range:value,custom} }))} />;
  const options = (label: string, monthly: ReturnType<typeof clientMonthlyCharts>, series: ClientChartSeries[]) => <>{selector(label)}<DataOptions label={label} filename={`${label.toLowerCase().replaceAll(" ", "-")}.csv`} rows={[["Month", ...series.map(row => row.label)], ...monthly.months.map((month, index) => [month, ...series.map(row => row.values[index])])]} exportOnly triggerLabel="Export" /></>;
  return <div className="client-reference-analytics">
    <ChartCard title="Revenue by Gender" actions={selector("Revenue by Gender")}><CircularBreakdown title="Revenue by Gender" data={genders.revenue} currency /><p className="client-chart-note">Recorded sales by the client’s saved gender. Missing details and walk-ins appear as No Data; credit top-ups are excluded.</p></ChartCard>
    <ChartCard title="Walk-In by Gender" actions={selector("Walk-In by Gender")}><CircularBreakdown title="Walk-In by Gender" data={walkInGenderChart(chartRecords("Walk-In by Gender"))} /><p className="client-chart-note">Walk-in invoices in the selected range. Anonymous walk-ins have no saved gender, so they appear as No Data. Registered-client invoices are excluded.</p></ChartCard>
    <ChartCard title="Revenue from Clients" actions={options("Revenue from Clients", revenue, revenue.revenue)}><MonthlyLines title="Revenue from Clients" months={revenue.months} series={revenue.revenue} currency /><p className="client-chart-note">New/existing cohorts use the first recorded invoice month, not an assumed registration date. All dates shows the last 12 months through the selected date.</p></ChartCard>
    <ChartCard title="Customer Segment" actions={options("Customer Segment", segment, segment.segment)}><MonthlyLines title="Customer Segment" months={segment.months} series={segment.segment} /><p className="client-chart-note">Monthly unique clients served, grouped by their current saved segment. Defected means Inactive. Historical segment changes are not recorded; New customer overlaps the saved segments.</p></ChartCard>
    <ChartCard title="Customer Source" actions={options("Customer Source", source, source.source)}><MonthlyLines title="Customer Source" months={source.months} series={source.source} area /><p className="client-chart-note">Saved sources by first recorded invoice month. Clients without invoices have no dated source activity; unavailable sources appear as No Data.</p></ChartCard>
    <ChartCard title="Prepaid vs Non-Prepaid Redemption" actions={<ChartRange label="Prepaid redemption" value={redemptionPeriod.range} custom={redemptionPeriod.custom} onChange={redemptionPeriod.onChange} />}><CircularBreakdown title="Prepaid vs Non-Prepaid Redemption" data={prepaid} currency donut /><p className="client-chart-note">Paid sales allocated by payment method. Top-ups, tips and outstanding balances are excluded; this is not the client’s prepaid credit balance.</p></ChartCard>
  </div>;
}
