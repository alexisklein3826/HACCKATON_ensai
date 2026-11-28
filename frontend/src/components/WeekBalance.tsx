import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { AlertTriangle, HeartPulse } from "lucide-react";
import { Link } from "react-router-dom";
import { lifeApi, type WeekSummary } from "../api";
import { useI18n, type Key } from "../i18n";
import { fmtH } from "../lib/dates";
import { Card } from "./ui";

const COLORS = { classes: "#3b82f6", work: "rgb(var(--brand-500))", activities: "#f97316" };
const DAYS: Key[] = ["day_0", "day_1", "day_2", "day_3", "day_4", "day_5", "day_6"];

function alertText(t: (k: Key, p?: Record<string, string | number>) => string, a: WeekSummary["alerts"][number], lang: string) {
  const p = a.params as Record<string, string | number>;
  if (a.code === "late") return t("week_alert_late", { n: p.count });
  if (a.code === "overloaded") {
    const day = new Date(`${p.date}T12:00:00`).toLocaleDateString(lang === "en" ? "en-GB" : lang, { weekday: "long" });
    return t("week_alert_overloaded", { day, h: fmtH(Number(p.hours)) });
  }
  if (a.code === "no_rest") return t("week_alert_no_rest");
  return t("week_alert_short_sleep", { h: fmtH(Number(p.hours)) });
}

/** « Ma semaine » : équilibre cours / travail / activités, temps libre, sommeil prévu, alertes. */
export default function WeekBalance() {
  const { t, lang } = useI18n();
  const { data: w } = useQuery({ queryKey: ["week"], queryFn: lifeApi.week });
  if (!w) return null;
  const max = Math.max(8, ...w.days.map((d) => d.classes + d.work + d.activities));
  const today = new Date().toDateString();
  const legend: [keyof typeof COLORS, Key, number][] = [
    ["classes", "week_classes", w.classes], ["work", "week_work", w.work], ["activities", "week_activities", w.activities],
  ];
  return (
    <Card accent className="mt-6 p-5">
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <h2 className="flex items-center gap-2 font-semibold text-slate-800"><HeartPulse className="h-4 w-4 text-brand-500" /> {t("week_title")}</h2>
        {legend.map(([k, label, h]) => (
          <span key={k} className="flex items-center gap-1.5 text-xs text-slate-600">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[k] }} /> {t(label)} · <b className="text-slate-800">{fmtH(h)}</b>
          </span>
        ))}
        <span className="text-xs text-slate-600">{t("week_free")} · <b className="text-slate-800">{fmtH(w.free)}</b></span>
        <span className="text-xs text-slate-600">{t("week_sleep")} · <b className="text-slate-800">{fmtH(w.sleep_avg)}</b></span>
      </div>
      <div className="grid grid-cols-7 gap-2">
        {w.days.map((d, i) => {
          const isToday = new Date(`${d.date}T12:00:00`).toDateString() === today;
          return (
            <div key={d.date} className="flex flex-col items-center gap-1.5">
              <div className="flex h-28 w-full max-w-12 flex-col-reverse overflow-hidden rounded-lg bg-slate-100"
                title={`${t("week_classes")} ${fmtH(d.classes)} · ${t("week_work")} ${fmtH(d.work)} · ${t("week_activities")} ${fmtH(d.activities)}`}>
                {(["classes", "work", "activities"] as const).map((k) => (
                  <div key={k} style={{ height: `${(d[k] / max) * 100}%`, background: COLORS[k] }} />
                ))}
              </div>
              <span className={clsx("text-xs font-semibold", isToday ? "text-brand-600" : "text-slate-500")}>
                {t(DAYS[i])}{d.late > 0 && <span className="ml-0.5 text-amber-500" title={t("week_alert_late", { n: d.late })}>●</span>}
              </span>
            </div>
          );
        })}
      </div>
      {w.alerts.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {w.alerts.map((a, i) => (
            <Link key={i} to="/agenda" className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 hover:underline">
              <AlertTriangle className="h-3.5 w-3.5" /> {alertText(t, a, lang)}
            </Link>
          ))}
        </div>
      ) : <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{t("week_ok")}</p>}
    </Card>
  );
}
