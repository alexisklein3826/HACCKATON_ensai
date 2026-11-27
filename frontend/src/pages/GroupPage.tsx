import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CalendarClock, Crown, FolderOpen, LayoutList, MessagesSquare, QrCode, Sparkles, UserMinus, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../auth";
import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { api, surveyApi } from "../api";
import InviteDialog from "../components/InviteDialog";
import { Avatar, Button, Card, PageHeader, Spinner, Tabs } from "../components/ui";
import { useI18n } from "../i18n";
import { useNotifications } from "../components/Notifications";
import ChatTab from "./group/ChatTab";
import FilesTab from "./group/FilesTab";
import PlannerTab from "./group/PlannerTab";
import ProjectsTab from "./group/ProjectsTab";
import SlotsTab from "./group/SlotsTab";
import TeamTab from "./group/TeamTab";
import { addDays, startOfDay, toLocalISO } from "../lib/dates";
import { FREQ_DAYS, FREQ_KEY } from "../lib/survey";

type Tab = "projets" | "planifier" | "creneaux" | "fichiers" | "discussion" | "equipe";

export default function GroupPage() {
  const groupId = Number(useParams().groupId);
  const { t, tErr } = useI18n();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "projets";
  const setTab = (x: Tab) => setParams({ tab: x }, { replace: true });
  const [inviting, setInviting] = useState(false);
  const { user } = useAuth();
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: (m: { id: number; display_name: string }) => api.groups.removeMember(groupId, m.id),
    onSuccess: (_, m) => {
      qc.invalidateQueries({ queryKey: ["group", groupId] });
      qc.invalidateQueries({ queryKey: ["groups"] });
      toast.success(t("member_removed", { name: m.display_name }));
    },
    onError: (e) => toast.error(tErr(e)),
  });
  const { data: group, isLoading, error } = useQuery({ queryKey: ["group", groupId], queryFn: () => api.groups.get(groupId) });
  const { data: notif } = useNotifications();
  const chatUnread = (notif?.projects ?? []).filter((p) => p.group_id === groupId).reduce((s, p) => s + p.unread + p.mentions, 0);
  const { data: team } = useQuery({ queryKey: ["team", groupId], queryFn: () => surveyApi.team(groupId) });
  const now = new Date();
  const from = toLocalISO(addDays(startOfDay(now), -60)), to = toLocalISO(addDays(startOfDay(now), 30));
  const { data: evs = [] } = useQuery({ queryKey: ["events", from, to], queryFn: () => api.events.list(from, to) });
  // Rappel « pas de réunion depuis X jours » selon le rythme voulu par l'équipe
  const meetings = evs.filter((e) => e.kind === "reunion" && e.group_id === groupId);
  const upcoming = meetings.some((e) => new Date(e.start) > now);
  const last = meetings.filter((e) => new Date(e.start) <= now).map((e) => new Date(e.start).getTime()).sort().pop();
  const maxGap = team ? FREQ_DAYS[team.meeting_freq] : null;
  const sinceDays = last ? Math.floor((now.getTime() - last) / 86_400_000) : null;
  const remind = !!maxGap && !upcoming && sinceDays !== null && sinceDays > maxGap;

  if (isLoading) return <Spinner />;
  if (error || !group) return <p className="text-rose-600">{error ? tErr(error) : t("group_not_found")}</p>;

  return (
    <>
      <PageHeader
        title={group.name}
        subtitle={t("members_n", { n: group.members.length })}
        actions={
          <button onClick={() => setInviting(true)} title={t("invite_title", { name: group.name })}
            className="flex items-center gap-2 rounded-lg border border-dashed border-brand-300 bg-brand-50 px-3 py-2 text-sm text-brand-700 hover:bg-brand-100">
            <QrCode className="h-4 w-4" /> {t("invite_btn")} <span className="font-mono font-bold tracking-widest">{group.invite_code}</span>
          </button>
        }
      />
      <InviteDialog group={group} open={inviting} onClose={() => setInviting(false)} />
      {remind && team && (
        <Card className="mb-4 flex flex-wrap items-center gap-3 border-amber-200 bg-amber-50/60 p-4">
          <BellRing className="h-5 w-5 text-amber-600" />
          <p className="flex-1 text-sm font-medium text-amber-800">{t("meeting_reminder", { n: sinceDays ?? 0, freq: t(FREQ_KEY[team.meeting_freq]) })}</p>
          <Button size="sm" onClick={() => setTab("creneaux")}>{t("find_slot_cta")}</Button>
        </Card>
      )}
      <Card className="mb-6 flex flex-wrap items-center gap-4 p-4">
        {group.members.map((m) => (
          <div key={m.id} className="flex items-center gap-2">
            <Avatar user={m} />
            <span className="text-sm font-medium text-slate-700">{m.display_name}</span>
            {m.id === group.created_by && (
              <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                <Crown className="h-3 w-3" /> {t("group_admin")}
              </span>
            )}
            {user?.id === group.created_by && m.id !== user.id && (
              <button title={t("remove_member")} aria-label={t("remove_member")} disabled={remove.isPending}
                onClick={() => window.confirm(t("remove_member_confirm", { name: m.display_name })) && remove.mutate(m)}
                className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                <UserMinus className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </Card>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "projets", label: t("tab_projects"), icon: <LayoutList className="h-4 w-4" /> },
          { id: "planifier", label: t("tab_planner"), icon: <Sparkles className="h-4 w-4" /> },
          { id: "creneaux", label: t("tab_slots"), icon: <CalendarClock className="h-4 w-4" /> },
          { id: "fichiers", label: t("tab_files"), icon: <FolderOpen className="h-4 w-4" /> },
          { id: "discussion", label: chatUnread ? `${t("tab_chat")} (${chatUnread})` : t("tab_chat"), icon: <MessagesSquare className="h-4 w-4" /> },
          { id: "equipe", label: t("tab_team"), icon: <Users className="h-4 w-4" /> },
        ]}
      />

      {tab === "projets" && <ProjectsTab group={group} onPlan={() => setTab("planifier")} />}
      {tab === "planifier" && <PlannerTab group={group} />}
      {tab === "creneaux" && <SlotsTab group={group} />}
      {tab === "fichiers" && <FilesTab group={group} />}
      {tab === "discussion" && <ChatTab group={group} />}
      {tab === "equipe" && <TeamTab group={group} />}
    </>
  );
}
