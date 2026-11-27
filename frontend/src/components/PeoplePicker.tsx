import clsx from "clsx";
import type { User } from "../api";
import { Avatar } from "./ui";

/** Choix de plusieurs personnes sur une tâche (avatars cliquables). Ordre de clic : le 1er = responsable. */
export default function PeoplePicker({ members, value, onChange, disabled }: {
  members: User[]; value: number[]; onChange: (ids: number[]) => void; disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {members.map((m) => {
        const i = value.indexOf(m.id);
        const on = i >= 0;
        return (
          <button type="button" key={m.id} disabled={disabled} title={m.display_name} aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== m.id) : [...value, m.id])}
            className={clsx("relative rounded-full transition disabled:cursor-not-allowed",
              on ? "ring-2 ring-brand-500 ring-offset-1 ring-offset-surface" : "opacity-35 grayscale hover:opacity-70")}>
            <Avatar user={m} size={6} />
            {on && value.length > 1 && i === 0 && (
              <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-400 text-[8px] text-white">★</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
