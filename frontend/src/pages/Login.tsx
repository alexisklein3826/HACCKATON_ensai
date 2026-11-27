import { CalendarClock, Compass, FolderOpen, Scale } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../auth";
import { Button } from "../components/ui";

const FEATURES = [
  { icon: CalendarClock, title: "Rétroplanning automatique", text: "Entrez la date de rendu : les étapes sont créées et réparties équitablement." },
  { icon: Compass, title: "Créneaux communs", text: "Trouvez en un clic quand tout le groupe est libre." },
  { icon: FolderOpen, title: "Fichiers partagés", text: "Cours, données et brouillons rangés par matière." },
  { icon: Scale, title: "Équité & météo du projet", text: "Qui fait quoi, et êtes-vous dans les temps ?" },
];

export default function Login() {
  const { login, register } = useAuth();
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
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-violet-600 p-12 text-white lg:flex lg:flex-col">
        <div className="flex items-center gap-2 text-lg font-bold">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"><Compass className="h-6 w-6" /></span>
          GroupPilot
        </div>
        <div className="my-auto max-w-md">
          <h1 className="text-4xl font-bold leading-tight">Les projets de groupe, enfin sans stress.</h1>
          <p className="mt-4 text-brand-100">Planning automatique, répartition équitable, réunions calées en un clic.</p>
          <div className="mt-10 space-y-5">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15"><Icon className="h-5 w-5" /></span>
                <div><p className="font-semibold">{title}</p><p className="text-sm text-brand-100">{text}</p></div>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-brand-200">Hackathon ENSAI 2026</p>
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 text-lg font-bold text-slate-900 lg:hidden">
            <Compass className="h-6 w-6 text-brand-600" /> GroupPilot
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
