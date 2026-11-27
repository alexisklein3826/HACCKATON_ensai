import { useQuery } from "@tanstack/react-query";
import { CalendarClock, CalendarSearch, FolderOpen, Scale } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api } from "../api";
import { useAuth } from "../auth";
import GoogleButton from "../components/GoogleButton";
import { Logo, QuickPickers } from "../components/Logo";
import { Button } from "../components/ui";
import { useI18n } from "../i18n";
import { useTheme } from "../theme";

export default function Login() {
  const { login, register, loginWithGoogle } = useAuth();
  const { theme } = useTheme();
  const { t, tErr } = useI18n();
  const { data: config } = useQuery({ queryKey: ["auth-config"], queryFn: api.authConfig, staleTime: 60_000 });
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  const FEATURES = [
    { icon: CalendarClock, title: t("feat_plan_title"), text: t("feat_plan_text") },
    { icon: CalendarSearch, title: t("feat_slots_title"), text: t("feat_slots_text") },
    { icon: FolderOpen, title: t("feat_files_title"), text: t("feat_files_text") },
    { icon: Scale, title: t("feat_health_title"), text: t("feat_health_text") },
  ];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "login") await login(username, password);
      else await register(username, password, displayName, email);
      navigate("/");
    } catch (err) {
      toast.error(tErr(err));
    } finally {
      setBusy(false);
    }
  }

  async function google(credential: string) {
    setBusy(true);
    try { await loginWithGoogle(credential); navigate("/"); }
    catch (err) { toast.error(tErr(err)); }
    finally { setBusy(false); }
  }

  async function demo(u: string) {
    setBusy(true);
    try { await login(u, "demo1234"); navigate("/"); }
    catch (err) { toast.error(tErr(err)); }
    finally { setBusy(false); }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col" style={{ background: theme.hero }}>
        <div className="flex items-center gap-3 font-head text-xl font-bold">
          <Logo className="h-11 w-11 drop-shadow-lg" /> Confluence
        </div>
        <div className="relative z-10 my-auto max-w-md">
          <h1 className="text-4xl font-bold leading-tight">{t("login_hero_title")}</h1>
          <p className="mt-4 text-white/75">{t("login_hero_sub")}</p>
          <div className="mt-10 space-y-5">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20"><Icon className="h-5 w-5" /></span>
                <div><p className="font-semibold">{title}</p><p className="text-sm text-white/70">{text}</p></div>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-white/60">{t("app_tagline")}</p>
        <svg className="pointer-events-none absolute -bottom-24 -right-28 h-[30rem] w-[30rem] opacity-[0.12]" viewBox="0 0 48 48" fill="none" stroke="#fff" strokeLinecap="round">
          <path d="M36 12.5A14.5 14.5 0 1 0 36 35.5" strokeWidth="2.2" /><path d="M32.5 17.5A8.8 8.8 0 1 0 32.5 30.5" strokeWidth="2" /><path d="M29 21.8A3.6 3.6 0 1 0 29 26.2" strokeWidth="1.8" />
        </svg>
      </div>

      <div className="relative flex items-center justify-center p-6 pt-[calc(env(safe-area-inset-top)+5rem)]">
        <div className="absolute right-4 top-[calc(env(safe-area-inset-top)+1rem)] z-20"><QuickPickers /></div>
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 font-head text-lg font-bold text-slate-900 lg:hidden">
            <Logo className="h-8 w-8" /> Confluence
          </div>
          <h2 className="text-2xl font-bold text-slate-900">{mode === "login" ? t("login_welcome") : t("register_title")}</h2>
          <p className="mt-1 text-sm text-slate-500">{mode === "login" ? t("login_sub") : t("register_sub")}</p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "register" && (
              <div>
                <label className="label" htmlFor="dn">{t("display_name")}</label>
                <input id="dn" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Camille Dupont" required />
              </div>
            )}
            <div>
              <label className="label" htmlFor="un">{t("username")}</label>
              <input id="un" className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required minLength={3} />
            </div>
                        {mode === "register" && (
              <div>
                <label className="label" htmlFor="em">{t("email_optional")}</label>
                <input id="em" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="prenom.nom@gmail.com" />
              </div>
            )}
            <div>
              <label className="label" htmlFor="pw">{t("password")}</label>
              <input id="pw" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={6} />
            </div>
            <Button type="submit" className="w-full" loading={busy}>{mode === "login" ? t("login_btn") : t("register_btn")}</Button>
          </form>

          <GoogleButton onCredential={google} />

          <p className="mt-4 text-center text-sm text-slate-500">
            {mode === "login" ? t("no_account") : t("have_account")}
            <button className="font-semibold text-brand-600 hover:underline" onClick={() => setMode(mode === "login" ? "register" : "login")}>
              {mode === "login" ? t("signup") : t("login_btn")}
            </button>
          </p>

          {config?.demo && <div className="mt-8 rounded-xl border border-dashed border-slate-300 p-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">{t("demo_accounts")}</p>
            <div className="flex gap-2">
              {[["alexis", "Alexis"], ["remi", "Rémi"], ["marius", "Marius"]].map(([u, n]) => (
                <Button key={u} variant="secondary" size="sm" className="flex-1" onClick={() => demo(u)} disabled={busy}>{n}</Button>
              ))}
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
}
