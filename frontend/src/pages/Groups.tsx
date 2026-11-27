import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Plus, Ticket, Users } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api } from "../api";
import { AvatarStack, Button, Card, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { codeFromInput } from "../lib/invite";

export default function Groups() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t, tErr } = useI18n();
  const { data: groups, isLoading, error, refetch } = useQuery({ queryKey: ["groups"], queryFn: api.groups.list });
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  const create = useMutation({
    mutationFn: () => api.groups.create(name),
    onSuccess: (g) => {
      qc.invalidateQueries({ queryKey: ["groups"] });
      toast.success(t("group_created", { code: g.invite_code }));
      navigate(`/groupes/${g.id}`);
    },
    onError: (e) => toast.error(tErr(e)),
  });
  const join = useMutation({
    mutationFn: () => api.groups.join(code),
    onSuccess: (g) => {
      qc.invalidateQueries({ queryKey: ["groups"] });
      toast.success(t("welcome_group", { name: g.name }));
      navigate(`/groupes/${g.id}`);
    },
    onError: (e) => toast.error(tErr(e)),
  });

  return (
    <>
      <PageHeader title={t("nav_groups")} subtitle={t("groups_sub")} />

      <div className="mb-8 grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-800"><Plus className="h-4 w-4 text-brand-600" /> {t("create_group")}</h3>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <input className="input" placeholder={t("group_name_ph")} value={name} onChange={(e) => setName(e.target.value)} required />
            <Button type="submit" loading={create.isPending}>{t("create")}</Button>
          </form>
        </Card>
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-800"><Ticket className="h-4 w-4 text-brand-600" /> {t("join_with_code")}</h3>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); join.mutate(); }}>
            <input className="input font-mono uppercase tracking-widest" placeholder="AB12CD" value={code}
              onChange={(e) => setCode(codeFromInput(e.target.value))} required />
            <Button type="submit" variant="secondary" loading={join.isPending}>{t("join")}</Button>
          </form>
        </Card>
      </div>

      {error ? <ErrorState error={error} onRetry={refetch} /> : isLoading ? <Spinner /> : !groups?.length ? (
        <EmptyState icon={<Users className="h-10 w-10" />} title={t("no_groups_title")}>{t("no_groups_text")}</EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <Link key={g.id} to={`/groupes/${g.id}`}>
              <Card className="group h-full p-5 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">{g.name}</h3>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500" />
                </div>
                <p className="mt-1 text-xs text-slate-500">{t("members_code", { n: g.members.length })} <span className="font-mono font-semibold">{g.invite_code}</span></p>
                <div className="mt-4"><AvatarStack users={g.members} /></div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
