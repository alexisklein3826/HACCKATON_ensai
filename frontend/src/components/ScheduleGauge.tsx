import { useId } from "react";
import type { Health } from "../api";
import { useI18n } from "../i18n";
import { useTheme } from "../theme";
import { fmtH } from "../lib/dates";

const CX = 200, CY = 196, R = 150, W = 22;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const pt = (v: number, r = R) => {
  const a = Math.PI * (1 - clamp(v));
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)] as const;
};
const arc = (from: number, to: number, r = R) => {
  const [x1, y1] = pt(from, r), [x2, y2] = pt(to, r);
  return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
};
const fmt = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(n);

export default function ScheduleGauge({ health }: { health: Health }) {
  const { t } = useI18n();
  const g = useTheme().theme.gauge;
  const id = useId().replace(/:/g, "");
  const p = clamp(health.progress), e = clamp(health.expected_progress);
  const gap = Math.round((p - e) * 100);
  const total = health.members.reduce((s, m) => s + m.hours_assigned, 0);
  const late = Math.max(0, (e - p) * total);
  const perDay = health.days_left > 0 ? (total * (1 - p)) / health.days_left : 0;
  const gapColor = gap < -15 ? g.critical : gap < 0 ? g.behind : g.ahead;
  const glow = g.glow ? `url(#glow${id})` : undefined;
  const grad = `url(#grad${id})`;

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
          <filter id={`glow${id}`} filterUnits="userSpaceOnUse" x="0" y="0" width="400" height="220">
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id={`shadow${id}`} filterUnits="userSpaceOnUse" x="0" y="0" width="400" height="220">
            <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor={g.from} floodOpacity="0.25" />
          </filter>
          <linearGradient id={`grad${id}`} gradientUnits="userSpaceOnUse" x1={CX - R} y1="0" x2={CX + R} y2="0">
            <stop offset="0" stopColor={g.from} />
            <stop offset="1" stopColor={g.to} />
          </linearGradient>
        </defs>

        <path d={arc(0, 1)} fill="none" stroke={g.track} strokeWidth={W} />
        {Math.abs(p - e) > 0.005 && (
          <g fill="none" stroke={gapColor}>
            {/* zone d'écart : fond translucide + filets qui suivent la courbe */}
            <path d={arc(Math.min(p, e), Math.max(p, e))} strokeWidth={W} strokeOpacity={0.15} />
            {[-6.5, 0, 6.5].map((dr) => (
              <path key={dr} d={arc(Math.min(p, e), Math.max(p, e), R + dr)} strokeWidth={2.2} strokeLinecap="round" />
            ))}
          </g>
        )}
        {p > 0.002 && (
          <path d={arc(0, p)} fill="none" stroke={grad} strokeWidth={W} filter={glow ?? `url(#shadow${id})`} />
        )}
        {tick(p, g.text)}
        {tick(e, g.target)}
        <g transform={`translate(${fx} ${fy})`}>
          <line x1="0" y1="0" x2="0" y2="-22" stroke={g.target} strokeWidth="2" />
          <path d="M 0 -22 L 14 -17 L 0 -12 Z" fill={g.target} />
        </g>

        <text x={CX} y={CY - 40} textAnchor="middle" fontSize="52" fontWeight="800" fill={g.text}
          filter={glow} style={{ fontFamily: "var(--font-head)" }}>
          {Math.round(p * 100)}%
        </text>
        <text x={CX} y={CY - 12} textAnchor="middle" fontSize="15" fontWeight="600" fill={g.text}>{t("gauge_progress")}</text>
        <text x={CX - R - W / 2} y={CY + 22} textAnchor="start" fontSize="11" fill="rgb(var(--slate-500))">{t("gauge_start")}</text>
        <text x={CX + R + W / 2} y={CY + 22} textAnchor="end" fontSize="11" fill="rgb(var(--slate-500))">
          {t("gauge_end", { n: Math.ceil(health.days_left) })}
        </text>
      </svg>

      <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: `linear-gradient(90deg, ${g.from}, ${g.to})` }} />
          {t("gauge_you", { n: Math.round(p * 100) })}
        </span>
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: g.target }} /> {t("gauge_target", { n: Math.round(e * 100) })}
        </span>
      </div>

      <p className="mt-3 text-center text-sm font-semibold" style={{ color: gapColor }}>
        {gap < 0 ? t("gauge_behind", { n: gap, h: fmtH(late) }) : gap > 0 ? t("gauge_ahead", { n: gap }) : t("gauge_ontrack")}
      </p>
      {health.days_left > 0 && p < 1 && (
        <p className="mt-1 text-center text-xs text-slate-500">
          {t("gauge_cadence", { h: fmtH(perDay), d: Math.round(health.days_left) })}
        </p>
      )}
    </div>
  );
}
