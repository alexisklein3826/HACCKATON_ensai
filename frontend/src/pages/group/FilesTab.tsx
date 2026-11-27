import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Download, FileText, FolderOpen, Search, Trash2, UploadCloud } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api, type FileItem, type Group } from "../../api";
import { Avatar, Button, Card, EmptyState, Spinner } from "../../components/ui";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { fmtDate } from "../../lib/dates";

export default function FilesTab({ group }: { group: Group }) {
  const qc = useQueryClient();
  const { t, tErr } = useI18n();
  const { user } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [subject, setSubject] = useState("");
  const [filter, setFilter] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [dragging, setDragging] = useState(false);

  const fmtSize = (b: number) =>
    b < 1024 ? `${b} ${t("unit_b")}` : b < 1048576 ? `${(b / 1024).toFixed(0)} ${t("unit_kb")}` : `${(b / 1048576).toFixed(1)} ${t("unit_mb")}`;

  const { data: all = [], isLoading } = useQuery({ queryKey: ["files", group.id], queryFn: () => api.files.list(group.id) });
  const subjects = useMemo(() => [...new Set(all.map((f) => f.subject))].sort(), [all]);
  const files = all.filter((f) => (!filter || f.subject === filter) && (!q || f.filename.toLowerCase().includes(q.toLowerCase())));

  const upload = useMutation({
    mutationFn: async (list: File[]) => {
      for (const f of list) await api.files.upload(group.id, f, subject || t("subject_default"));
      return list.length;
    },
    onSuccess: (n) => { toast.success(t("files_shared", { n })); qc.invalidateQueries({ queryKey: ["files", group.id] }); },
    onError: (e) => toast.error(tErr(e)),
  });
  const remove = useMutation({
    mutationFn: (f: FileItem) => api.files.remove(f.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["files", group.id] }),
    onError: (e) => toast.error(tErr(e)),
  });

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <div className="grid gap-4 md:grid-cols-[220px_1fr]">
          <div>
            <label className="label">{t("subject")}</label>
            <input className="input" list="subjects" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={t("subject_default")} />
            <datalist id="subjects">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); const l = [...e.dataTransfer.files]; if (l.length) upload.mutate(l); }}
            onClick={() => inputRef.current?.click()}
            className={clsx("flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition",
              dragging ? "border-brand-500 bg-brand-50" : "border-slate-300 hover:border-brand-400 hover:bg-slate-50")}
          >
            <UploadCloud className={clsx("h-8 w-8", upload.isPending ? "animate-bounce text-brand-500" : "text-slate-400")} />
            <p className="mt-2 text-sm font-medium text-slate-700">{upload.isPending ? t("uploading") : t("drop_here")}</p>
            <p className="text-xs text-slate-500">{t("files_hint")}</p>
            <input ref={inputRef} type="file" multiple className="hidden"
              onChange={(e) => { const l = [...(e.target.files ?? [])]; if (l.length) upload.mutate(l); e.target.value = ""; }} />
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setFilter(null)} className={clsx("rounded-full px-3 py-1 text-xs font-medium", !filter ? "bg-slate-800 text-slate-50" : "bg-surface text-slate-600 ring-1 ring-slate-200")}>
          {t("all_n", { n: all.length })}
        </button>
        {subjects.map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={clsx("rounded-full px-3 py-1 text-xs font-medium", filter === s ? "bg-brand-600 text-onbrand" : "bg-surface text-slate-600 ring-1 ring-slate-200")}>
            {s} ({all.filter((f) => f.subject === s).length})
          </button>
        ))}
        <div className="relative ml-auto w-full sm:w-56">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-8" placeholder={t("search_ph")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {isLoading ? <Spinner /> : !files.length ? (
        <EmptyState icon={<FolderOpen className="h-10 w-10" />} title={all.length ? t("no_match") : t("no_files")}>
          {!all.length && t("no_files_text")}
        </EmptyState>
      ) : (
        <Card className="divide-y divide-slate-100">
          {files.map((f) => (
            <div key={f.id} className="flex items-center gap-3 px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><FileText className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800">{f.filename}</p>
                <p className="text-xs text-slate-500">{f.subject} · {fmtSize(f.size)} · {fmtDate(f.uploaded_at)}</p>
              </div>
              <Avatar user={f.uploaded_by} size={6} />
              <Button size="sm" variant="ghost" onClick={() => api.files.download(f).catch((e) => toast.error(tErr(e)))} title={t("download")}>
                <Download className="h-4 w-4" />
              </Button>
              {(f.uploaded_by.id === user?.id || group.created_by === user?.id) && (
                <Button size="sm" variant="ghost" className="text-rose-500 hover:bg-rose-50" title={t("delete")} onClick={() => remove.mutate(f)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
