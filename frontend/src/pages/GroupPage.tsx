import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Copy, FolderOpen, LayoutList, Sparkles } from "lucide-react";
import { useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { api } from "../api";
import { Avatar, Card, PageHeader, Spinner, Tabs } from "../components/ui";
import FilesTab from "./group/FilesTab";
import PlannerTab from "./group/PlannerTab";
import ProjectsTab from "./group/ProjectsTab";
import SlotsTab from "./group/SlotsTab";

type Tab = "projets" | "planifier" | "creneaux" | "fichiers";

export default function GroupPage() {
  const groupId = Number(useParams().groupId);
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "projets";
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });
  const { data: group, isLoading, error } = useQuery({ queryKey: ["group", groupId], queryFn: () => api.groups.get(groupId) });

  if (isLoading) return <Spinner />;
  if (error || !group) return <p className="text-rose-600">{(error as Error)?.message ?? "Groupe introuvable"}</p>;

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(group!.invite_code);
      toast.success("Code copié");
    } catch {
      toast.info(`Code : ${group!.invite_code}`);
    }
  }

  return (
    <>
      <PageHeader
        title={group.name}
        subtitle={`${group.members.length} membre(s)`}
        actions={
          <button onClick={copyCode} className="flex items-center gap-2 rounded-lg border border-dashed border-brand-300 bg-brand-50 px-3 py-2 text-sm text-brand-700 hover:bg-brand-100">
            Code d'invitation <span className="font-mono font-bold tracking-widest">{group.invite_code}</span> <Copy className="h-3.5 w-3.5" />
          </button>
        }
      />
      <Card className="mb-6 flex flex-wrap items-center gap-4 p-4">
        {group.members.map((m) => (
          <div key={m.id} className="flex items-center gap-2">
            <Avatar user={m} />
            <span className="text-sm font-medium text-slate-700">{m.display_name}</span>
          </div>
        ))}
      </Card>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "projets", label: "Projets", icon: <LayoutList className="h-4 w-4" /> },
          { id: "planifier", label: "Rétroplanning auto", icon: <Sparkles className="h-4 w-4" /> },
          { id: "creneaux", label: "Créneaux communs", icon: <CalendarClock className="h-4 w-4" /> },
          { id: "fichiers", label: "Fichiers", icon: <FolderOpen className="h-4 w-4" /> },
        ]}
      />

      {tab === "projets" && <ProjectsTab group={group} onPlan={() => setTab("planifier")} />}
      {tab === "planifier" && <PlannerTab group={group} />}
      {tab === "creneaux" && <SlotsTab group={group} />}
      {tab === "fichiers" && <FilesTab group={group} />}
    </>
  );
}
