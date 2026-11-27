import { AlertTriangle } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { useI18n } from "../i18n";
import { Button } from "./ui";

function CrashScreen({ onReset }: { onReset: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <AlertTriangle className="h-10 w-10 text-amber-500" />
      <h1 className="text-xl font-bold text-slate-900">{t("crash_title")}</h1>
      <p className="max-w-sm text-sm text-slate-500">{t("crash_text")}</p>
      <Button onClick={onReset}>{t("crash_reload")}</Button>
    </div>
  );
}

/** Filet de sécurité : une erreur d'affichage n'emporte plus toute l'appli (page blanche). */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Erreur d'affichage", error, info.componentStack);
  }

  render() {
    if (this.state.failed) return <CrashScreen onReset={() => window.location.reload()} />;
    return this.props.children;
  }
}
