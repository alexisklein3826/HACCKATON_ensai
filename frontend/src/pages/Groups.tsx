import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Plus, Ticket, Users } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api } from "../api";
import { AvatarStack, Button, Card, EmptyState, PageHeader, Spinner } from "../components/ui";

export default function Groups() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: groups, isLoading } = useQuery({ queryKey: ["groups"], queryFn: api.groups.list });
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  const create = useMutation({
    mutationFn: () => api.groups.create(name),
    onSuccess: (g) => {
      qc.invalidateQueries({ queryKey: ["groups"] });
      toast.success(`Groupe créé — code d'invitation : ${g.invite_code}`);
      navigate(`/groupes/${g.id}`);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const join = useMutation({
    mutationFn: () => api.groups.join(code),
    onSuccess: (g) => {
      qc.invalidateQueries({ queryKey: ["groups"] });
      toast.success(`Bienvenue dans « ${g.name} »`);
      navigate(`/groupes/${g.id}`);
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <>
      <PageHeader title="Mes groupes" subtitle="Un groupe par projet ou par binôme/trinôme de TD." />

      <div className="mb-8 grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-800"><Plus className="h-4 w-4 text-brand-600" /> Créer un groupe</h3>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <input className="input" placeholder="Projet Économétrie — Groupe 7" value={name} onChange={(e) => setName(e.target.value)} required />
            <Button type="submit" loading={create.isPending}>Créer</Button>
          </form>
        </Card>
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-800"><Ticket className="h-4 w-4 text-brand-600" /> Rejoindre avec un code</h3>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); join.mutate(); }}>
            <input className="input font-mono uppercase tracking-widest" placeholder="ENSAI7" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())} required />
            <Button type="submit" variant="secondary" loading={join.isPending}>Rejoindre</Button>
          </form>
        </Card>
      </div>

      {isLoading ? <Spinner /> : !groups?.length ? (
        <EmptyState icon={<Users className="h-10 w-10" />} title="Aucun groupe pour l'instant">
          Créez un groupe et partagez son code à vos coéquipiers.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <Link key={g.id} to={`/groupes/${g.id}`}>
              <Card className="group h-full p-5 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">{g.name}</h3>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500" />
                </div>
                <p className="mt-1 text-xs text-slate-500">{g.members.length} membre(s) · code <span className="font-mono font-semibold">{g.invite_code}</span></p>
                <div className="mt-4"><AvatarStack users={g.members} /></div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
