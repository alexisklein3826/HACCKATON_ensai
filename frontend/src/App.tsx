import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import Layout from "./components/Layout";
import { Spinner } from "./components/ui";
import Agenda from "./pages/Agenda";
import Dashboard from "./pages/Dashboard";
import GroupPage from "./pages/GroupPage";
import Groups from "./pages/Groups";
import Login from "./pages/Login";
import ProjectPage from "./pages/ProjectPage";
import ProjectReport from "./pages/ProjectReport";
import PersonalWork from "./pages/PersonalWork";
import Settings from "./pages/Settings";

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner className="h-screen" />;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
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
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
