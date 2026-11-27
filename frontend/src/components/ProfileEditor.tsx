import { useMutation } from "@tanstack/react-query";
import { Camera, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api, type User } from "../api";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { Avatar, Button } from "./ui";

const SIZE = 256; // px : la photo est recadrée en carré et réduite avant envoi (quelques Ko)

/** Recadre l'image au centre en carré SIZE×SIZE et la renvoie en data URL JPEG. */
async function toAvatar(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = ko;
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function ProfileEditor({ user }: { user: User }) {
  const { t, tErr } = useI18n();
  const { updateUser } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pseudo, setPseudo] = useState(user.display_name);

  const save = useMutation({
    mutationFn: api.updateMe,
    onSuccess: (u, vars) => {
      updateUser(u);
      toast.success(t("avatar" in vars ? (vars.avatar ? "avatar_saved" : "avatar_removed") : "pseudo_saved"));
    },
    onError: (e) => toast.error(tErr(e)),
  });

  async function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error(t("avatar_not_image"));
    try { save.mutate({ avatar: await toAvatar(file) }); }
    catch { toast.error(t("avatar_not_image")); }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!pseudo.trim()) return toast.error(t("pseudo_empty"));
    save.mutate({ display_name: pseudo.trim() });
  }

  return (
    <div className="flex flex-wrap items-start gap-5">
      <div className="flex flex-col items-center gap-2">
        <button type="button" onClick={() => fileRef.current?.click()} title={t("avatar_change")}
          className="group relative rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          <Avatar user={user} size={20} />
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition group-hover:opacity-100">
            <Camera className="h-6 w-6" />
          </span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden"
          onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        <div className="flex gap-1">
          <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()} loading={save.isPending && "avatar" in (save.variables ?? {})}>
            <Camera className="h-4 w-4" /> {t("avatar_change")}
          </Button>
          {user.avatar && (
            <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" title={t("avatar_remove")}
              onClick={() => save.mutate({ avatar: null })}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      <form onSubmit={submit} className="min-w-0 flex-1 space-y-3">
        <div>
          <label className="label" htmlFor="pseudo">{t("pseudo")}</label>
          <div className="flex gap-2">
            <input id="pseudo" className="input" value={pseudo} maxLength={50} onChange={(e) => setPseudo(e.target.value)} />
            <Button type="submit" disabled={pseudo.trim() === user.display_name}
              loading={save.isPending && "display_name" in (save.variables ?? {})}>{t("save")}</Button>
          </div>
          <p className="mt-1 text-xs text-slate-500">{t("pseudo_hint", { username: user.username })}</p>
        </div>
      </form>
    </div>
  );
}
