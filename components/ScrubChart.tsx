"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useMeasuredWidth } from "./AxisChart";

export type ScrubPoint = {
  key: string;
  /** Which slot along the x axis the point sits in, 0-based. */
  slot: number;
  value: number;
  /** First line of the readout: the value as it should be read. */
  title: string;
  /** Second line of the readout: when, and anything else worth saying. */
  detail: string;
  /** Today / this week / this month. */
  current?: boolean;
};

export type ScrubTick = {
  slot: number;
  /** Printed under the axis; without one the slot is marked by a dot only. */
  label?: string;
  emphasis?: boolean;
};

/**
 * A chart you read by touching it: a value axis up the side with round,
 * evenly spaced steps, a time axis along the bottom with every slot marked,
 * and plain dots (or bars) for the readings. Press and drag across it — or
 * hover with a mouse — and a crosshair follows the nearest reading and says
 * exactly what it was.
 */
export function ScrubChart({
  points,
  slots,
  ticks,
  kind,
  label,
  formatAxis,
  reference,
  onPick,
  height = 210,
}: {
  points: ScrubPoint[];
  /** How many positions the x axis has. */
  slots: number;
  /** The x axis marks, given the plot's width so they can thin to fit. */
  ticks: (plotWidth: number) => ScrubTick[];
  kind: "line" | "bar";
  /** Read to screen readers. */
  label: string;
  formatAxis: (v: number) => string;
  /** A dashed level across the plot, such as a daily plan. */
  reference?: { value: number; label: string };
  /** Called with the reading under the finger when it lifts. */
  onPick?: (key: string) => void;
  height?: number;
}) {
  const [ref, width] = useMeasuredWidth();
  const [active, setActiveState] = useState<number | null>(null);
  const activeRef = useRef<number | null>(null);
  const setActive = (i: number | null) => {
    activeRef.current = i;
    setActiveState(i);
  };
  const dragging = useRef(false);
  const wrap = useRef<HTMLDivElement>(null);

  // A tap anywhere else puts the readout away.
  useEffect(() => {
    if (active === null) return;
    const away = (e: globalThis.PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setActive(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [active]);

  // Points can change under a held readout (period switch); drop it then.
  const identity = points.map((p) => `${p.key}:${p.value}`).join("|");
  useEffect(() => setActive(null), [identity]);

  const sorted = [...points].sort((a, b) => a.slot - b.slot);
  const values = sorted.map((p) => p.value);
  if (reference) values.push(reference.value);
  const axis = kind === "bar" ? barAxis(values) : lineAxis(values);

  const longest = Math.max(...axis.ticks.map((t) => formatAxis(t).length), 2);
  const pad = { top: 14, right: 8, bottom: 26, left: longest * 6.6 + 10 };
  const plotW = Math.max(1, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const slotW = plotW / Math.max(1, slots);
  const x = (slot: number) => pad.left + slotW * slot + slotW / 2;
  const y = (v: number) => pad.top + (1 - (v - axis.lo) / (axis.hi - axis.lo)) * plotH;
  const barW = Math.max(2, Math.min(26, slotW * 0.64));

  function nearest(clientX: number): number | null {
    const box = wrap.current?.getBoundingClientRect();
    if (!box || sorted.length === 0) return null;
    const px = clientX - box.left;
    let best = 0;
    for (let i = 1; i < sorted.length; i++) {
      if (Math.abs(x(sorted[i]!.slot) - px) < Math.abs(x(sorted[best]!.slot) - px)) best = i;
    }
    return best;
  }

  function down(e: PointerEvent<HTMLDivElement>) {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setActive(nearest(e.clientX));
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (dragging.current || e.pointerType === "mouse") setActive(nearest(e.clientX));
  }
  function up() {
    dragging.current = false;
    const i = activeRef.current;
    const point = i === null ? null : sorted[i];
    if (point && onPick) onPick(point.key);
  }
  function leave(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && !dragging.current) setActive(null);
  }

  const hot = active === null ? null : sorted[active] ?? null;

  // Consecutive slots join; a skipped day breaks the line rather than bridging
  // it as if the reading were known.
  const runs: ScrubPoint[][] = [];
  if (kind === "line") {
    for (const p of sorted) {
      const run = runs.at(-1);
      if (run && p.slot - run.at(-1)!.slot <= gapAllowance(slots)) run.push(p);
      else runs.push([p]);
    }
  }

  // The readout sits beside the crosshair, on whichever side has room.
  const tipW = 148;
  const tipLeft = hot
    ? x(hot.slot) + 10 + tipW <= width
      ? x(hot.slot) + 10
      : Math.max(0, x(hot.slot) - 10 - tipW)
    : 0;

  return (
    <div ref={ref} className="px-4 pb-4 pt-3 sm:px-5">
      <div
        ref={wrap}
        className="relative select-none"
        style={{ height, touchAction: "pan-y", WebkitTapHighlightColor: "transparent" }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          dragging.current = false;
        }}
        onPointerLeave={leave}
      >
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={label} className="block">
            {axis.ticks.map((t) => (
              <g key={t}>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={y(t)}
                  y2={y(t)}
                  stroke="var(--color-line)"
                  strokeDasharray={t === axis.lo ? undefined : "3 3"}
                />
                <text
                  x={pad.left - 8}
                  y={y(t) + 4}
                  textAnchor="end"
                  fontSize={11}
                  fill="var(--color-ink-3)"
                  className="tnum"
                >
                  {formatAxis(t)}
                </text>
              </g>
            ))}

            {/* Every slot gets a mark on the axis; only some get a number. */}
            {ticks(plotW).map((t) =>
              t.label ? (
                <text
                  key={t.slot}
                  x={x(t.slot)}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={t.emphasis ? 600 : 400}
                  fill={t.emphasis ? "var(--color-ink)" : "var(--color-ink-3)"}
                  className="tnum"
                >
                  {t.label}
                </text>
              ) : (
                <circle
                  key={t.slot}
                  cx={x(t.slot)}
                  cy={height - 10}
                  r={1.2}
                  fill={t.emphasis ? "var(--color-ink)" : "var(--color-line-strong)"}
                />
              ),
            )}

            {reference && (
              <g>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={y(reference.value)}
                  y2={y(reference.value)}
                  stroke="var(--color-ink-2)"
                  strokeDasharray="5 4"
                />
                <text
                  x={width - pad.right}
                  y={y(reference.value) - 5}
                  textAnchor="end"
                  fontSize={10.5}
                  fontWeight={500}
                  fill="var(--color-ink-2)"
                  className="tnum"
                >
                  {reference.label}
                </text>
              </g>
            )}

            {kind === "bar" &&
              sorted.map((p) => {
                const top = y(p.value);
                const isHot = hot?.key === p.key;
                return (
                  <rect
                    key={p.key}
                    x={x(p.slot) - barW / 2}
                    y={top}
                    width={barW}
                    height={Math.max(2, y(axis.lo) - top)}
                    rx={Math.min(4, barW / 3)}
                    fill={
                      isHot || p.current ? "var(--color-accent-600)" : "var(--color-accent-500)"
                    }
                    opacity={hot && !isHot ? 0.55 : 1}
                  />
                );
              })}

            {kind === "line" &&
              runs.map((run) => (
                <polyline
                  key={run[0]!.key}
                  points={run.map((p) => `${x(p.slot)},${y(p.value)}`).join(" ")}
                  fill="none"
                  stroke="var(--color-ink)"
                  strokeWidth={1.75}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ))}
            {kind === "line" &&
              sorted.map((p) => (
                <circle
                  key={p.key}
                  cx={x(p.slot)}
                  cy={y(p.value)}
                  r={3}
                  fill={p.current ? "var(--color-accent-500)" : "var(--color-ink)"}
                  stroke="var(--color-surface)"
                  strokeWidth={1.5}
                />
              ))}

            {hot && (
              <g pointerEvents="none">
                <line
                  x1={x(hot.slot)}
                  x2={x(hot.slot)}
                  y1={pad.top}
                  y2={pad.top + plotH}
                  stroke="var(--color-ink-2)"
                  strokeWidth={1}
                />
                {kind === "line" && (
                  <circle
                    cx={x(hot.slot)}
                    cy={y(hot.value)}
                    r={6}
                    fill="var(--color-accent-500)"
                    stroke="var(--color-surface)"
                    strokeWidth={2.5}
                  />
                )}
              </g>
            )}
          </svg>
        )}

        {hot && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute rounded-[var(--radius-badge)] bg-ink px-2.5 py-1.5 text-surface shadow-sm"
            style={{ left: tipLeft, top: pad.top, width: tipW }}
          >
            <span className="block text-[13.5px] font-semibold leading-tight tnum">{hot.title}</span>
            <span className="block truncate text-[11.5px] leading-tight opacity-75">{hot.detail}</span>
          </div>
        )}
      </div>
      <ul className="visually-hidden">
        {sorted.map((p) => (
          <li key={p.key}>
            {p.title} — {p.detail}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Days on a calendar break the line at a skipped day; periods never do. */
function gapAllowance(slots: number) {
  return slots > 14 ? 1 : Infinity;
}

/** A round step — 1, 2 or 5 times a power of ten — at or above `raw`. */
function niceStep(raw: number) {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
}

function ticksOf(lo: number, hi: number, step: number) {
  const out: number[] = [];
  for (let t = lo; t <= hi + step / 1000; t += step) out.push(Math.round(t * 1000) / 1000);
  return out;
}

/**
 * Around the readings, on whole kilos: 84 · 85 · 86, or 80 · 82 · 84 over a
 * wider spread. Never finer than a kilo a step, so the day-to-day wobble of a
 * scale does not look like a cliff.
 */
function lineAxis(values: number[]) {
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi - lo < 2) {
    const mid = (lo + hi) / 2;
    lo = mid - 1;
    hi = mid + 1;
  }
  const step = Math.max(1, niceStep((hi - lo) / 5));
  const a = Math.floor(lo / step) * step;
  const b = Math.ceil(hi / step) * step;
  return { lo: a, hi: b, ticks: ticksOf(a, b, step) };
}

/** From zero, so a bar's height is its amount. */
function barAxis(values: number[]) {
  const max = Math.max(...values, 1);
  const step = niceStep(max / 5);
  const b = Math.ceil((max * 1.04) / step) * step;
  return { lo: 0, hi: b, ticks: ticksOf(0, b, step) };
}

/**
 * Which days of a month carry a number under the axis: as many as fit, on
 * round days — 1, 5, 10, 15… on a phone, every other day on a wide screen.
 */
export function monthTicks(days: number, plotWidth: number, today: string | null, month: string) {
  const slotW = plotWidth / days;
  const every = [1, 2, 5, 10].find((k) => slotW * k >= 22) ?? 10;
  return Array.from({ length: days }, (_, i): ScrubTick => {
    const d = i + 1;
    const shown = every === 1 ? true : every === 2 ? d % 2 === 1 : d === 1 || d % every === 0;
    const key = `${month.slice(0, 7)}-${String(d).padStart(2, "0")}`;
    return { slot: i, label: shown ? String(d) : undefined, emphasis: key === today };
  });
}

/** For evenly spaced periods: label as many as fit, newest always, the rest dots. */
export function periodTicks(labels: string[], plotWidth: number, current: number | null) {
  const slotW = plotWidth / Math.max(1, labels.length);
  const every = Math.max(1, Math.ceil(46 / slotW));
  return labels.map((label, i): ScrubTick => ({
    slot: i,
    label: (labels.length - 1 - i) % every === 0 ? label : undefined,
    emphasis: i === current,
  }));
}
