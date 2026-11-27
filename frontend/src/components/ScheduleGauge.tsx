import { useId } from "react";
import type { Health } from "../api";
import { useI18n } from "../i18n";

const CX = 200, CY = 196, R = 150, W = 22;
const AMBER = "#f59e0b", ROSE = "#f43f5e", EMERALD = "#10b981";
const BRAND = "rgb(var(--brand-500))";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const pt = (v: number, r = R) => {
  const a = Math.PI * (1 - clamp(v));
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)] as const;
};
const arc = (from: number, to: number) => {
  const [x1, y1] = pt(from), [x2, y2] = pt(to);
  return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`;
};
const fmt = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(n);

export default function ScheduleGauge({ health }: { health: Health }) {
  const { t } = useI18n();
  const id = useId().replace(/:/g, "");
  const p = clamp(health.progress), e = clamp(health.expected_progress);
  const gap = Math.round((p - e) * 100);
  const total = health.members.reduce((s, m) => s + m.hours_assigned, 0);
  const late = Math.max(0, (e - p) * total);
  const perDay = health.days_left > 0 ? (total * (1 - p)) / health.days_left : 0;
  const gapColor = gap < 0 ? AMBER : EMERALD;

  const tick = (v: number, color: string) => {
    const [x1, y1] = pt(v, R - W / 2 - 6), [x2, y2] = pt(v, R + W / 2 + 6);
    return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={3} strokeLinecap="round" />;
  };
  const [fx, fy] = pt(e, R + W / 2 + 6);

  return (
    <div>
      <svg viewBox="0 0 400 220" className="h-48 w-full" role="img"
        aria-label={`${t("gauge_progress")} ${Math.round(p * 100)} %`}>
        <defs>
          <filter id={`glow${id}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <pattern id={`hatch${id}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="7" height="7" fill={gapColor} fillOpacity="0.18" />
            <line x1="0" y1="0" x2="0" y2="7" stroke={gapColor} strokeWidth="2.5" />
          </pattern>
        </defs>

        <path d={arc(0, 1)} fill="none" stroke="rgb(var(--slate-200))" strokeWidth={W} strokeLinecap="butt" />
        {Math.abs(p - e) > 0.005 && (
          <path d={arc(Math.min(p, e), Math.max(p, e))} fill="none" stroke={`url(#hatch${id})`} strokeWidth={W} />
        )}
        {p > 0.002 && (
          <path d={arc(0, p)} fill="none" stroke={BRAND} strokeWidth={W} filter={`url(#glow${id})`} />
        )}
        {tick(p, BRAND)}
        {tick(e, AMBER)}
        <g transform={`translate(${fx} ${fy})`}>
          <line x1="0" y1="0" x2="0" y2="-22" stroke={AMBER} strokeWidth="2" />
          <path d="M 0 -22 L 14 -17 L 0 -12 Z" fill={AMBER} />
        </g>

        <text x={CX} y={CY - 40} textAnchor="middle" fontSize="52" fontWeight="800" fill={BRAND}
          filter={`url(#glow${id})`} style={{ fontFamily: "var(--font-head)" }}>
          {Math.round(p * 100)}%
        </text>
        <text x={CX} y={CY - 12} textAnchor="middle" fontSize="15" fontWeight="600" fill={BRAND}>{t("gauge_progress")}</text>
        <text x={CX - R} y={CY + 22} textAnchor="middle" fontSize="11" fill="rgb(var(--slate-500))">{t("gauge_start")}</text>
        <text x={CX + R} y={CY + 22} textAnchor="middle" fontSize="11" fill="rgb(var(--slate-500))">
          {t("gauge_end", { n: health.days_left })}
        </text>
      </svg>

      <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <span className="h-2.5 w-2.5 rounded-full bg-brand-500" /> {t("gauge_you", { n: Math.round(p * 100) })}
        </span>
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: AMBER }} /> {t("gauge_target", { n: Math.round(e * 100) })}
        </span>
      </div>

      <p className="mt-3 text-center text-sm font-semibold" style={{ color: gap < -15 ? ROSE : gap < 0 ? AMBER : EMERALD }}>
        {gap < 0 ? t("gauge_behind", { n: gap, h: fmt(late) }) : gap > 0 ? t("gauge_ahead", { n: gap }) : t("gauge_ontrack")}
      </p>
      {health.days_left > 0 && p < 1 && (
        <p className="mt-1 text-center text-xs text-slate-500">
          {t("gauge_cadence", { h: fmt(perDay), d: health.days_left })}
        </p>
      )}
    </div>
  );
}
