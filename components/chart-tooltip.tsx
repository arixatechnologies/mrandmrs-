"use client";

import { useState } from "react";

/** A shared visual detail for both pointer and keyboard chart interactions. */
export function useChartTooltip() {
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  return {
    detail: hovered ?? focused,
    events: (detail: string) => ({
      onPointerEnter: () => setHovered(detail),
      onPointerLeave: () => setHovered(null),
      onFocus: () => setFocused(detail),
      onBlur: () => setFocused(null),
      onClick: () => setHovered(current => current === detail ? null : detail),
    }),
  };
}

export function ChartTooltip({ detail }: { detail: string | null }) {
  return detail ? <div className="chart-hover-tooltip" role="tooltip">{detail}</div> : null;
}
