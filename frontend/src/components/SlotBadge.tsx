import clsx from "clsx";
import type { CalEvent } from "../api";
import { useI18n } from "../i18n";
import { SLOT, colorOf, slotOf } from "../lib/agenda";

/** Pastille de type de créneau (CM, TD, TP, Devoirs, Groupe, Réunion, Info) à la couleur de la matière */
export function SlotBadge({ e, className }: { e: CalEvent; className?: string }) {
  const { t } = useI18n();
  return (
    <span className={clsx("inline-flex shrink-0 items-center rounded-full px-1.5 py-px text-[10px] font-bold uppercase leading-4 tracking-wide text-white", className)}
      style={{ backgroundColor: colorOf(e) }}>
      {t(SLOT[slotOf(e)].badge)}
    </span>
  );
}
