import { CalendarClock, CalendarSearch, FolderOpen, Scale } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../auth";
import { Logo, ThemePicker } from "../components/Logo";
import { Button } from "../components/ui";
import { useTheme } from "../theme";

const FEATURES = [
  { icon: CalendarClock, title: "Rétroplanning automatique", text: "Entrez la date de rendu : les étapes sont créées et réparties équitablement." },
  { icon: CalendarSearch, title: "Créneaux communs", text: "Trouvez en un clic quand tout le groupe est libre." },
  { icon: FolderOpen, title: "Fichiers partagés", text: "Cours, données et brouillons rangés par matière." },
  { icon: Scale, title: "Équité & météo du projet", text: "Qui fait quoi, et êtes-vous dans les temps ?" },
];

export default function Login() {
  const { login, register } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "login") await login(username, password);
      else await register(username, password, displayName);
      navigate("/");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function demo(u: string) {
    setBusy(true);
    try { await login(u, "demo1234"); navigate("/"); }
    catch (err) { toast.error((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col" style={{ background: theme.hero }}>
        <div className="flex items-center gap-3 font-head text-xl font-bold">
          <Logo className="h-11 w-11 drop-shadow-lg" /> Confluence
        </div>
        <div className="relative z-10 my-auto max-w-md">
          <h1 className="text-4xl font-bold leading-tight">Là où vos projets de groupe se rejoignent.</h1>
          <p className="mt-4 text-white/75">Planning automatique, répartition équitable, réunions calées en un clic.</p>
          <div className="mt-10 space-y-5">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20"><Icon className="h-5 w-5" /></span>
                <div><p className="font-semibold">{title}</p><p className="text-sm text-white/70">{text}</p></div>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-white/60">Hackathon ENSAI 2026</p>
        {/* filigrane : les flux du logo */}
        <svg className="pointer-events-none absolute -bottom-24 -right-28 h-[30rem] w-[30rem] opacity-[0.12]" viewBox="0 0 48 48" fill="none" stroke="#fff" strokeLinecap="round">
          <path d="M36 12.5A14.5 14.5 0 1 0 36 35.5" strokeWidth="2.2" /><path d="M32.5 17.5A8.8 8.8 0 1 0 32.5 30.5" strokeWidth="2" /><path d="M29 21.8A3.6 3.6 0 1 0 29 26.2" strokeWidth="1.8" />
        </svg>
      </div>

      <div className="relative flex items-center justify-center p-6">
        <ThemePicker up={false} className="absolute right-4 top-4 w-auto" />
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 font-head text-lg font-bold text-slate-900 lg:hidden">
            <Logo className="h-8 w-8" /> Confluence
          </div>
          <h2 className="text-2xl font-bold text-slate-900">{mode === "login" ? "Bon retour 👋" : "Créer un compte"}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {mode === "login" ? "Connectez-vous pour retrouver vos groupes." : "Quelques secondes et c'est parti."}
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "register" && (
              <div>
                <label className="label" htmlFor="dn">Nom affiché</label>
                <input id="dn" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Léa Martin" required />
              </div>
            )}
            <div>
              <label className="label" htmlFor="un">Nom d'utilisateur</label>
              <input id="un" className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required minLength={3} />
            </div>
            <div>
              <label className="label" htmlFor="pw">Mot de passe</label>
              <input id="pw" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={6} />
            </div>
            <Button type="submit" className="w-full" loading={busy}>{mode === "login" ? "Se connecter" : "Créer mon compte"}</Button>
          </form>

          <p className="mt-4 text-center text-sm text-slate-500">
            {mode === "login" ? "Pas encore de compte ? " : "Déjà inscrit ? "}
            <button className="font-semibold text-brand-600 hover:underline" onClick={() => setMode(mode === "login" ? "register" : "login")}>
              {mode === "login" ? "S'inscrire" : "Se connecter"}
            </button>
          </p>

          <div className="mt-8 rounded-xl border border-dashed border-slate-300 p-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Comptes de démo</p>
            <div className="flex gap-2">
              {[["lea", "Léa"], ["hugo", "Hugo"], ["ines", "Inès"]].map(([u, n]) => (
                <Button key={u} variant="secondary" size="sm" className="flex-1" onClick={() => demo(u)} disabled={busy}>{n}</Button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
