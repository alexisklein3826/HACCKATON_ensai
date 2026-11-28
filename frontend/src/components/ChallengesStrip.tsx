import { useQuery } from "@tanstack/react-query";
import { Flame, HandHelping, ShieldCheck, Zap } from "lucide-react";
import { reportApi, type Badge } from "../api";
import { useI18n, type Key } from "../i18n";
import { Avatar, Card } from "./ui";

export const BADGE: Record<Badge["code"], { icon: typeof Zap; label: Key; hint: Key }> = {
  reliable: { icon: ShieldCheck, label: "badge_reliable", hint: "badge_reliable_hint" },
  backup: { icon: HandHelping, label: "badge_backup", hint: "badge_backup_hint" },
  engine: { icon: Zap, label: "badge_engine", hint: "badge_engine_hint" },
};

export function BadgeChip({ b, withName = true }: { b: Badge; withName?: boolean }) {
  const { t } = useI18n();
  const B = BADGE[b.code];
  return (
    <span title={t(B.hint)} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2.5 text-xs font-medium text-slate-700">
      {withName ? <Avatar user={b.user} size={6} /> : null}
      <B.icon className="h-3.5 w-3.5 text-brand-600" />
      {withName ? `${b.user.display_name} · ` : ""}{t(B.label)}
    </span>
  );
}

/** Défis d'équipe, discrets : série de jours dans les temps + badges (une ligne sur la page projet). */
export default function ChallengesStrip({ projectId }: { projectId: number }) {
  const { t } = useI18n();
  const { data } = useQuery({ queryKey: ["project", projectId, "challenges"], queryFn: () => reportApi.challenges(projectId) });
  if (!data || (!data.streak && !data.badges.length)) return null;
  return (
    <Card className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800" title={t("challenge_streak_hint")}>
        <Flame className="h-4 w-4 text-orange-500" />
        {t("challenge_streak", { n: data.streak })}
        {data.best_streak > data.streak && <span className="font-normal text-slate-500">· {t("challenge_best", { n: data.best_streak })}</span>}
      </span>
      <span className="flex flex-wrap gap-1.5">{data.badges.map((b) => <BadgeChip key={`${b.code}-${b.user.id}`} b={b} />)}</span>
    </Card>
  );
}
