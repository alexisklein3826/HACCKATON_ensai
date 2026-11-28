import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Coffee, HeartPulse, Moon } from "lucide-react";
import { Link } from "react-router-dom";
import { lifeApi, type WeekSummary } from "../api";
import { useI18n, type Key } from "../i18n";
import { fmtH } from "../lib/dates";
import { Card } from "./ui";

const COLORS = { classes: "#3b82f6", work: "rgb(var(--brand-500))", activities: "#f97316" };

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
  const stats: { label: Key; value: string; color?: string; icon?: typeof Moon }[] = [
    { label: "week_classes", value: fmtH(w.classes), color: COLORS.classes },
    { label: "week_work", value: fmtH(w.work), color: COLORS.work },
    { label: "week_activities", value: fmtH(w.activities), color: COLORS.activities },
    { label: "week_free", value: fmtH(w.free), icon: Coffee },
    { label: "week_sleep", value: fmtH(w.sleep_avg), icon: Moon },
  ];
  return (
    <Card accent className="mt-6 p-5">
      <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-800"><HeartPulse className="h-4 w-4 text-brand-500" /> {t("week_title")}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200/70">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              {s.color ? <span className="h-2 w-2 rounded-full" style={{ background: s.color }} /> : s.icon && <s.icon className="h-3.5 w-3.5" />}
              {t(s.label)}
            </p>
            <p className="mt-1 font-head text-xl font-bold text-slate-900">{s.value}</p>
          </div>
        ))}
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
