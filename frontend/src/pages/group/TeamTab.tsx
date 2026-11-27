import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Moon, Sun, Sunrise } from "lucide-react";
import { surveyApi, type Group } from "../../api";
import { Avatar, Card, Spinner } from "../../components/ui";
import { useI18n } from "../../i18n";
import { DAYS, FREQ_KEY, MODE_KEY, PERIODS, SKILLS, dayKey, periodKey, skillKey } from "../../lib/survey";

const CHRONO = { matin: Sunrise, soir: Moon, neutre: Sun };

/** Profil d'équipe : compétences, disponibilités communes, rôles suggérés */
export default function TeamTab({ group }: { group: Group }) {
  const { t } = useI18n();
  const { data, isLoading } = useQuery({ queryKey: ["team", group.id], queryFn: () => surveyApi.team(group.id) });
  if (isLoading || !data) return <Spinner />;
  const n = data.members.length;

  return (
    <div className="space-y-6">
      <Card className="overflow-x-auto p-5">
        <h3 className="mb-3 font-semibold text-slate-800">{t("team_skills")}</h3>
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="pb-2 text-left font-semibold" />
              {SKILLS.map((s) => <th key={s} className="pb-2 font-semibold">{t(skillKey(s))}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.members.map(({ user, profile }) => (
              <tr key={user.id}>
                <td className="py-2 pr-3">
                  <span className="flex items-center gap-2 font-medium text-slate-800"><Avatar user={user} size={6} />{user.display_name}</span>
                </td>
                {SKILLS.map((s) => {
                  const v = profile?.skills[s];
                  const like = profile?.likes.includes(s), avoid = profile?.avoids.includes(s);
                  return (
                    <td key={s} className="py-2 text-center">
                      {profile ? (
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-white"
                            style={{ backgroundColor: `rgb(var(--brand-600) / ${0.2 + ((v ?? 3) - 1) * 0.2})` }}>{v ?? "–"}</span>
                          {like && <span title={t("ps_like")}>👍</span>}
                          {avoid && <span title={t("ps_avoid")}>👎</span>}
                        </span>
                      ) : <span className="text-xs text-slate-400">—</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="font-semibold text-slate-800">{t("team_heat")}</h3>
          <p className="mb-3 text-xs text-slate-500">{t("team_heat_help")}</p>
          <table className="w-full border-separate border-spacing-1 text-xs">
            <thead><tr><th />{DAYS.map((d) => <th key={d} className="font-semibold text-slate-500">{t(dayKey(d))}</th>)}</tr></thead>
            <tbody>
              {PERIODS.map((per, pi) => (
                <tr key={per}>
                  <td className="pr-2 font-medium text-slate-600">{t(periodKey(per))}</td>
                  {DAYS.map((d) => {
                    const v = data.heat[d][pi];
                    return (
                      <td key={d}>
                        <div className={clsx("flex h-9 items-center justify-center rounded-lg font-bold", v === n && n > 0 ? "text-white" : "text-slate-600")}
                          style={{ backgroundColor: v ? `rgb(var(--brand-500) / ${0.15 + (v / Math.max(1, n)) * 0.85})` : "rgb(var(--slate-100))" }}>
                          {v || ""}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-slate-500">
            🗓️ {t(FREQ_KEY[data.meeting_freq] ?? "freq_1sem")} · {t(MODE_KEY[data.meeting_mode] ?? "mode_indifferent")}
          </p>
        </Card>

        <Card className="p-5">
          <h3 className="mb-3 font-semibold text-slate-800">{t("team_roles")}</h3>
          <div className="space-y-3">
            {data.members.map(({ user, profile, role }) => {
              const Icon = CHRONO[profile?.chronotype ?? "neutre"];
              return (
                <div key={user.id} className="flex items-center gap-3">
                  <Avatar user={user} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-800">{user.display_name}</p>
                    {profile ? (
                      <p className="flex items-center gap-1 text-xs text-slate-500">
                        <Icon className="h-3.5 w-3.5" /> {profile.wake_week} → {profile.sleep_week}
                        {profile.contact && <> · {profile.contact}</>}
                      </p>
                    ) : <p className="text-xs text-slate-400">{t("team_no_profile")}</p>}
                  </div>
                  {role && <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">{t(skillKey(role))}</span>}
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
