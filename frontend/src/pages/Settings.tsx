import { useMutation, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Bell, Check, ClipboardList, KeyRound, Languages, LogOut, Palette, Repeat, Trash2, UserRound, UtensilsCrossed } from "lucide-react";
import NotificationSettings from "../components/NotificationSettings";
import { useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api, surveyApi } from "../api";
import ProfileSurvey from "../components/ProfileSurvey";
import LifeSettings from "../components/LifeSettings";
import RoutinesSection from "../components/RoutinesSection";
import { useAuth } from "../auth";
import { ThemeGrid } from "../components/Logo";
import ProfileEditor from "../components/ProfileEditor";
import { Button, Card, Modal, PageHeader } from "../components/ui";
import { LANGS, useI18n } from "../i18n";

function Section({ icon, title, sub, children }: { icon: ReactNode; title: string; sub?: string; children: ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">{icon}</span>
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {sub && <p className="text-sm text-slate-500">{sub}</p>}
        </div>
      </div>
      {children}
    </Card>
  );
}

export default function Settings() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { data: profile } = useQuery({ queryKey: ["profile"], queryFn: surveyApi.profile });
  const [surveyOpen, setSurveyOpen] = useState(false);
  const { t, tErr, lang, setLang } = useI18n();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  const [delOpen, setDelOpen] = useState(false);
  const [delPassword, setDelPassword] = useState("");
  const del = useMutation({
    mutationFn: () => api.deleteAccount(user?.google ? null : delPassword),
    onSuccess: () => { toast.success(t("account_deleted")); logout(); },
    onError: (e) => toast.error(tErr(e)),
  });

  const change = useMutation({
    mutationFn: () => api.changePassword(current, next),
    onSuccess: () => { toast.success(t("password_changed")); setCurrent(""); setNext(""); setConfirm(""); },
    onError: (e) => toast.error(tErr(e)),
  });

  const mismatch = confirm.length > 0 && next !== confirm;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (next.length < 6) return toast.error(t("password_too_short"));
    if (next !== confirm) return toast.error(t("passwords_mismatch"));
    change.mutate();
  }

  return (
    <>
      <PageHeader title={t("nav_settings")} subtitle={t("settings_sub")} />
      <div className="grid gap-6">
        <Section icon={<UserRound className="h-4 w-4" />} title={t("profile")}>
          {user && <ProfileEditor key={user.display_name} user={user} />}
        </Section>

        <Section icon={<ClipboardList className="h-4 w-4" />} title={t("settings_profile")} sub={t("settings_profile_sub")}>
          <div className="flex flex-wrap items-center gap-3">
            {!profile?.exists && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">{t("profile_missing")}</span>}
            <Button variant={profile?.exists ? "secondary" : "primary"} onClick={() => setSurveyOpen(true)}>
              {profile?.exists ? t("edit_profile") : t("fill_profile")}
            </Button>
          </div>
          <ProfileSurvey open={surveyOpen} onClose={() => setSurveyOpen(false)} initial={profile?.exists ? profile : null} />
        </Section>

        <Section icon={<Repeat className="h-4 w-4" />} title={t("routines_title")} sub={t("routines_sub")}>
          <RoutinesSection />
        </Section>

        <Section icon={<UtensilsCrossed className="h-4 w-4" />} title={t("life_title")} sub={t("life_sub")}>
          <LifeSettings />
        </Section>

        <Section icon={<Palette className="h-4 w-4" />} title={t("appearance")} sub={t("appearance_sub")}>
          <ThemeGrid />
        </Section>

        <Section icon={<Languages className="h-4 w-4" />} title={t("language")} sub={t("language_sub")}>
          <div className="grid gap-3 sm:grid-cols-3">
            {LANGS.map((l) => (
              <button key={l.id} onClick={() => setLang(l.id)}
                className={clsx("flex items-center gap-3 rounded-xl border p-3 text-left transition",
                  l.id === lang ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20" : "border-slate-200 hover:border-slate-300 hover:bg-slate-100")}>
                <span className="text-2xl">{l.flag}</span>
                <span className="flex-1 text-sm font-semibold text-slate-800">{l.label}</span>
                {l.id === lang && <Check className="h-4 w-4 text-brand-600" />}
              </button>
            ))}
          </div>
        </Section>

        <Section icon={<Bell className="h-4 w-4" />} title={t("notif_settings")} sub={t("notif_settings_sub")}>
          <NotificationSettings />
        </Section>

        <Section icon={<KeyRound className="h-4 w-4" />} title={t("security")} sub={t("change_password")}>
          <form onSubmit={submit} className="grid max-w-md gap-3">
            <div>
              <label className="label" htmlFor="cur">{t("current_password")}</label>
              <input id="cur" type="password" className="input" autoComplete="current-password" required
                value={current} onChange={(e) => setCurrent(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="new">{t("new_password")}</label>
              <input id="new" type="password" className="input" autoComplete="new-password" required minLength={6}
                value={next} onChange={(e) => setNext(e.target.value)} />
              <p className="mt-1 text-xs text-slate-500">{t("password_too_short")}</p>
            </div>
            <div>
              <label className="label" htmlFor="conf">{t("confirm_password")}</label>
              <input id="conf" type="password" className={clsx("input", mismatch && "border-rose-400 focus:border-rose-500 focus:ring-rose-500/20")}
                autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              {mismatch && <p className="mt-1 text-xs text-rose-600">{t("passwords_mismatch")}</p>}
            </div>
            <Button type="submit" className="justify-self-start" loading={change.isPending} disabled={mismatch}>{t("update_password")}</Button>
          </form>
        </Section>

        <Section icon={<LogOut className="h-4 w-4" />} title={t("session")} sub={t("logout_sub")}>
          <Button variant="danger" onClick={() => { navigate("/login", { replace: true }); logout(); }}><LogOut className="h-4 w-4" /> {t("logout")}</Button>
        </Section>

        <Section icon={<Trash2 className="h-4 w-4" />} title={t("delete_account")} sub={t("delete_account_sub")}>
          <Button variant="ghost" className="text-rose-600 ring-1 ring-rose-200 hover:bg-rose-50" onClick={() => setDelOpen(true)}>
            <Trash2 className="h-4 w-4" /> {t("delete_account")}
          </Button>
        </Section>
      </div>

      <Modal open={delOpen} onClose={() => { setDelOpen(false); setDelPassword(""); }} title={t("delete_account_q")}
        footer={<>
          <Button variant="secondary" onClick={() => setDelOpen(false)}>{t("cancel")}</Button>
          <Button variant="danger" loading={del.isPending} disabled={!user?.google && !delPassword} onClick={() => del.mutate()}>
            {t("delete_account_confirm")}
          </Button>
        </>}>
        <p className="text-sm text-slate-600">{t("delete_account_text")}</p>
        {!user?.google && (
          <div className="mt-4">
            <label className="label" htmlFor="delpw">{t("current_password")}</label>
            <input id="delpw" type="password" className="input" autoComplete="current-password" value={delPassword}
              onChange={(e) => setDelPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && delPassword && del.mutate()} />
          </div>
        )}
      </Modal>
    </>
  );
}
