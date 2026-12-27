"use client";
import { displayDate } from "@/lib/date-display";

import { useEffect, useId, useRef, useState } from "react";
import { chartColors, type ChartDatum } from "@/lib/dashboard-charts";
import { formatINR } from "@/lib/money";
import { ChartTooltip, useChartTooltip } from "./chart-tooltip";

const compact = (value: number) => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(value);
function valueLabel(value: number, currency: boolean) { return currency ? formatINR(value) : String(value); }

export function DonutChart({ data: source, title, currency = false }: { data: ChartDatum[]; title: string; currency?: boolean }) {
  const titleId = useId();
  const tooltip = useChartTooltip();
  const data = source.map((item, index) => ({ ...item, key: item.id ?? `${displayDate(item.label)}-${index}` }));
  const [hidden, setHidden] = useState<string[]>([]);
  const total = data.filter(item => !hidden.includes(item.key)).reduce((sum, item) => sum + item.value, 0);
  const slices = data.map((item, index) => {
    const length = total > 0 && !hidden.includes(item.key) ? item.value / total * 100 : 0;
    const offset = total > 0 ? data.slice(0, index).filter(previous => !hidden.includes(previous.key)).reduce((sum, previous) => sum + previous.value / total * 100, 0) : 0;
    return { ...item, color: chartColors[index % chartColors.length], offset, length };
  });
  return <div className="flex min-h-72 min-w-0 flex-wrap items-center justify-center gap-5 p-5" data-chart="donut">
    <div className="relative size-48 shrink-0">
      <svg className="block size-full -rotate-90" viewBox="0 0 200 200" role="img" aria-labelledby={titleId}>
        <title id={titleId}>{title}: {valueLabel(total, currency)}{total === 0 ? ". No recorded data." : ""}</title>
        <circle cx="100" cy="100" r="76" fill="none" stroke="#edf0f6" strokeWidth="28" />
        {slices.filter(item => item.length > 0).map(item => { const detail = `${displayDate(item.label)} | ${valueLabel(item.value, currency)}`; return <circle key={item.key} cx="100" cy="100" r="76" pathLength="100" fill="none" stroke={item.color} strokeWidth="28" strokeDasharray={`${item.length} ${100 - item.length}`} strokeDashoffset={-item.offset} tabIndex={0} role="img" aria-label={detail} {...tooltip.events(detail)} />; })}
      </svg>
      <ChartTooltip detail={tooltip.detail}/>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
        <strong className="text-xl tabular-nums text-ink">{currency ? "₹" : ""}{compact(total)}</strong><span className="text-sm text-muted">{total > 0 ? "Total shown" : "No data yet"}</span>
      </div>
    </div>
    <ul className="m-0 grid min-w-40 flex-1 list-none gap-1 p-0">
      {slices.map(item => <li key={item.key}><button type="button" className="flex min-h-10 w-full items-center gap-2 rounded-md border-0 bg-transparent px-2 py-2 text-left text-sm hover:bg-surface focus-visible:outline-2 focus-visible:outline-brand" aria-label={`${hidden.includes(item.key) ? "Show" : "Hide"} ${displayDate(item.label)} in ${title}`} aria-pressed={!hidden.includes(item.key)} onClick={() => setHidden(current => current.includes(item.key) ? current.filter(label => label !== item.key) : [...current, item.key])}>
        <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: hidden.includes(item.key) ? "#dfe3e9" : item.color }} /><span className={`min-w-0 flex-1 ${hidden.includes(item.key) ? "line-through opacity-60" : ""}`}>{displayDate(item.label)}</span><b className="shrink-0 font-semibold tabular-nums">{valueLabel(item.value, currency)}</b>
      </button></li>)}
    </ul>
    <p className="m-0 w-full text-center text-[13px] text-muted">{total === 0 ? "No values in this selection. Recorded activity will appear here." : "Select a legend item to show or hide it."}</p>
  </div>;
}

export function HorizontalBarChart({ data, title, currency = false }: { data: ChartDatum[]; title: string; currency?: boolean }) {
  const tooltip = useChartTooltip();
  const maximum = Math.max(1, ...data.map(item => item.value));
  const total = data.reduce((sum, item) => sum + item.value, 0);
  return <div className="relative grid min-h-64 min-w-0 content-center gap-5 p-5" data-chart="bar" role="group" aria-label={title}>
    <ChartTooltip detail={tooltip.detail}/>
    {data.map((item, index) => <div key={displayDate(item.label)} className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap justify-between gap-2 text-sm"><span className="break-words text-muted">{displayDate(item.label)}</span><strong className="font-semibold tabular-nums">{valueLabel(item.value, currency)}</strong></div>
      <div className="h-3 overflow-hidden rounded-full bg-surface" role="img" tabIndex={0} aria-label={`${displayDate(item.label)}: ${valueLabel(item.value, currency)}`} {...tooltip.events(`${displayDate(item.label)} | ${valueLabel(item.value, currency)}`)}><div className="h-full rounded-full" style={{ width: `${item.value / maximum * 100}%`, backgroundColor: chartColors[index % chartColors.length] }} /></div>
    </div>)}
    {total === 0 && <p className="m-0 text-center text-sm text-muted">No recorded activity in this selection.</p>}
  </div>;
}

export function RevenueChart({ data, title, currency = true }: { data: ChartDatum[]; title: string; currency?: boolean }) {
  const tooltip = useChartTooltip();
  const titleId = useId(), gradientId = useId().replaceAll(":", "");
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(entries => {
      const measured = Math.floor(entries[0].contentRect.width);
      if (measured > 0) setWidth(Math.max(240, measured));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const left = 58, right = width - 16;
  const maximum = Math.max(1, ...data.map(item => item.value));
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const point = (value: number, index: number) => ({ x: data.length === 1 ? (left + right) / 2 : left + index * (right - left) / Math.max(1, data.length - 1), y: 200 - value / maximum * 160 });
  const points = data.map((item, index) => point(item.value, index));
  const indices = new Set([0, Math.floor((data.length - 1) / 2), data.length - 1]);
  return <figure className="m-0 min-w-0 p-4 sm:p-5" data-chart="revenue">
    <div ref={container} className="relative min-w-0" role="group" aria-label={`${title} graph`}>
      <ChartTooltip detail={tooltip.detail}/>
      <svg className="block h-64 w-full" viewBox={`0 0 ${width} 260`} role="img" aria-labelledby={titleId}>
        <title id={titleId}>{title}. {data.length ? `${data.length} periods, ${valueLabel(total, currency)} ${currency ? "sales" : "appointments"}.` : "No recorded activity."}</title>
        <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6851ff" stopOpacity=".18" /><stop offset="100%" stopColor="#6851ff" stopOpacity="0" /></linearGradient></defs>
        {[0, 1, 2, 3, 4].map(index => <g key={index}><line x1={left} x2={right} y1={40 + index * 40} y2={40 + index * 40} stroke="#e8ebf1" strokeDasharray="4 4" /><text x={left - 10} y={45 + index * 40} textAnchor="end" fill="#65748a" fontSize="13">{compact(maximum * (4 - index) / 4)}</text></g>)}
        <line x1={left} x2={right} y1="200" y2="200" stroke="#cbd3df" />
        {points.length > 1 && <><polygon points={`${points[0].x},200 ${points.map(p => `${p.x},${p.y}`).join(" ")} ${points.at(-1)!.x},200`} fill={`url(#${gradientId})`} /><polyline points={points.map(p => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#6851ff" strokeWidth="3" strokeLinejoin="round" /></>}
        {data.map((item, index) => <g key={displayDate(item.label)}>
          <circle cx={points[index].x} cy={points[index].y} r={data.length > 40 ? 2 : 4} fill="#f3932b" stroke="transparent" strokeWidth="10" tabIndex={0} role="img" aria-label={`${displayDate(item.label)}: ${valueLabel(item.value, currency)}`} {...tooltip.events(`${displayDate(item.label)} | ${valueLabel(item.value, currency)}`)} />
          {indices.has(index) && !(width < 400 && index > 0 && index < data.length - 1) && <text x={points[index].x} y="230" textAnchor={data.length === 1 ? "middle" : index === 0 ? "start" : index === data.length - 1 ? "end" : "middle"} fill="#65748a" fontSize="13">{displayDate(item.label)}</text>}
        </g>)}
        {!data.length && <text x={(left + right) / 2} y="126" textAnchor="middle" fill="#65748a" fontSize="14">No recorded activity</text>}
      </svg>
    </div>
    <figcaption className="mt-2 flex flex-wrap justify-between gap-2 text-[13px] text-muted">{!currency&&<span>Appointment count</span>}<span>{data.length ? `${displayDate(data[0].label)} – ${displayDate(data.at(-1)!.label)}` : "No recorded activity"}</span></figcaption>
  </figure>;
}
