import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2Off } from "lucide-react";
import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { api } from "../api";
import { Logo } from "../components/Logo";
import { AvatarStack, Button, Card, Spinner } from "../components/ui";
import { useI18n } from "../i18n";

/** /rejoindre/:code — ouverte depuis un QR code ou un lien d'invitation (connecté). */
export default function JoinGroup() {
  const { code = "" } = useParams();
  const { t, tErr } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: inv, isLoading, error } = useQuery({ queryKey: ["invite", code], queryFn: () => api.groups.invite(code), retry: false });
  const { data: groups } = useQuery({ queryKey: ["groups"], queryFn: api.groups.list });
  const already = !!inv && !!groups?.some((g) => g.id === inv.id);

  useEffect(() => {
    if (!already || !inv) return;
    toast.info(t("join_already", { name: inv.name }), { id: "join-already" });
    navigate(`/groupes/${inv.id}`, { replace: true });
  }, [already]); // eslint-disable-line react-hooks/exhaustive-deps

  const join = useMutation({
    mutationFn: () => api.groups.join(code),
    onSuccess: (g) => {
      qc.invalidateQueries({ queryKey: ["groups"] });
      toast.success(t("welcome_group", { name: g.name }));
      navigate(`/groupes/${g.id}`, { replace: true });
    },
    onError: (e) => toast.error(tErr(e)),
  });

  if (isLoading || already) return <Spinner />;

  return (
    <div className="mx-auto mt-4 max-w-sm sm:mt-16">
      <Card className="p-6 text-center">
        {error || !inv ? (
          <>
            <Link2Off className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 font-semibold text-slate-800">{t("invite_invalid")}</p>
            <Button variant="secondary" className="mt-5 w-full" onClick={() => navigate("/groupes", { replace: true })}>{t("nav_groups")}</Button>
          </>
        ) : (
          <>
            <Logo className="mx-auto h-12 w-12" />
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-brand-600">{t("invite_label")}</p>
            <h1 className="mt-1 break-words text-xl font-bold text-slate-900">{inv.name}</h1>
            <div className="mt-3 flex items-center justify-center gap-2 text-sm text-slate-500">
              <AvatarStack users={inv.members} /> {t("members_n", { n: inv.members.length })}
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row">
              <Button variant="secondary" className="flex-1" onClick={() => navigate("/", { replace: true })}>{t("join_later")}</Button>
              <Button className="flex-1" loading={join.isPending} onClick={() => join.mutate()}>{t("invite_cta")}</Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
