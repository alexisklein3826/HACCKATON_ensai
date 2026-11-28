// Horloge de démo : quand le serveur est en mode démo (GP_DEMO_DATE), l'interface se décale du même nombre de jours,
// pour que « aujourd'hui », l'agenda, les comptes à rebours et les « il y a … » restent cohérents avec les données.

export function installDemoClock(offsetMs: number): void {
  if (!offsetMs) return;
  const RealDate = Date;
  class DemoDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(RealDate.now() + offsetMs);
      else super(...(args as [number]));
    }
    static now() {
      return RealDate.now() + offsetMs;
    }
  }
  (globalThis as { Date: DateConstructor }).Date = DemoDate as unknown as DateConstructor;
}

/** Lit le décalage annoncé par le serveur avant le premier rendu (sans bloquer si le serveur ne répond pas). */
export async function syncDemoClock(): Promise<void> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const r = await fetch("/api/auth/config", { signal: ctrl.signal });
    clearTimeout(timer);
    if (r.ok) installDemoClock(Number((await r.json()).clock_offset_ms) || 0);
  } catch {
    /* heure réelle */
  }
}
