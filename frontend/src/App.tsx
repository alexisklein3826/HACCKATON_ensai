import { Navigate, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "./auth";
import Layout from "./components/Layout";
import { Spinner } from "./components/ui";
import Agenda from "./pages/Agenda";
import Dashboard from "./pages/Dashboard";
import GroupPage from "./pages/GroupPage";
import Groups from "./pages/Groups";
import JoinGroup from "./pages/JoinGroup";
import Login from "./pages/Login";
import ProjectPage from "./pages/ProjectPage";
import ProjectReport from "./pages/ProjectReport";
import PersonalWork from "./pages/PersonalWork";
import Settings from "./pages/Settings";
import { safeNext } from "./lib/invite";

/** Déconnecté : on garde la page demandée (lien d'un mail, d'une notification…) pour y revenir après connexion. */
function ToLogin() {
  const { pathname, search } = useLocation();
  const next = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return <Navigate to={`/login${next}`} replace />;
}

/** Connecté mais encore sur /login : on file vers la page demandée. */
function AfterLogin() {
  const [params] = useSearchParams();
  return <Navigate to={safeNext(params.get("next"))} replace />;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner className="h-screen" />;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/rejoindre/:code" element={<Login />} />
        <Route path="*" element={<ToLogin />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="agenda" element={<Agenda />} />
        <Route path="travail" element={<PersonalWork />} />
        <Route path="groupes" element={<Groups />} />
        <Route path="groupes/:groupId" element={<GroupPage />} />
        <Route path="projets/:projectId" element={<ProjectPage />} />
        <Route path="projets/:projectId/bilan" element={<ProjectReport />} />
        <Route path="parametres" element={<Settings />} />
        <Route path="rejoindre/:code" element={<JoinGroup />} />
      </Route>
      <Route path="login" element={<AfterLogin />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
