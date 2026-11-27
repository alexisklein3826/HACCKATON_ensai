import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import { useTheme } from "../theme";

type GoogleId = {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
};
declare global { interface Window { google?: { accounts: { id: GoogleId } } } }

let loader: Promise<void> | null = null;
function loadGis(): Promise<void> {
  loader ??= new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => { loader = null; ko(new Error("gis")); };
    document.head.appendChild(s);
  });
  return loader;
}

/** Bouton officiel « Se connecter avec Google » — affiché seulement si le serveur a un ID client Google. */
export default function GoogleButton({ onCredential }: { onCredential: (credential: string) => void }) {
  const { lang, t } = useI18n();
  const { theme } = useTheme();
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;
  const { data: config } = useQuery({ queryKey: ["auth-config"], queryFn: api.authConfig, staleTime: 60_000 });
  const clientId = config?.google_client_id;

  useEffect(() => {
    if (!clientId) return;
    let alive = true;
    loadGis().then(() => {
      const g = window.google?.accounts.id;
      if (!alive || !g || !ref.current) return;
      g.initialize({ client_id: clientId, callback: (r) => cb.current(r.credential) });
      g.renderButton(ref.current, {
        theme: theme.dark ? "filled_black" : "outline", size: "large", shape: "pill", text: "continue_with",
        width: Math.min(384, ref.current.clientWidth || 320), locale: lang,
      });
    }).catch(() => {});
    return () => { alive = false; };
  }, [clientId, lang, theme.dark]);

  if (!clientId) return null;
  return (
    <>
      <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />{t("or")}<span className="h-px flex-1 bg-slate-200" />
      </div>
      <div ref={ref} className="flex min-h-[44px] w-full justify-center" />
    </>
  );
}
