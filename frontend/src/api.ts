// Client de l'API â€” miroir de docs/API.md
export type User = {
  id: number; username: string; display_name: string; color: string; avatar?: string | null;
  email?: string | null; email_notifs?: boolean; google?: boolean; // champs privés : seulement pour soi
};
export type AuthConfig = { google_client_id: string | null; push_key: string | null; email: boolean; demo?: boolean; app_url?: string | null };
export type EventKind = "cours" | "perso" | "reunion" | "tache";
export type CalEvent = {
  id: number; title: string; start: string; end: string; kind: EventKind;
  location: string | null; group_id: number | null; task_id: number | null;
  subject: string | null; slot_type: SlotType | null; color: string | null;
  rsvp?: Rsvp | null; // réunions de groupe uniquement
};
export type Rsvp = "pending" | "accepted" | "declined";
export type Attendee = { user_id: number; display_name: string; color: string; rsvp: Rsvp | null };
export type SlotType = "cm" | "td" | "tp" | "perso" | "sport" | "groupe" | "reunion" | "autre" | "revision";
export type Group = { id: number; name: string; invite_code: string; created_by: number; members: User[] };
export type GroupPreview = { id: number; name: string; members: User[] };
export type Slot = { start: string; end: string; ideal?: boolean };
export type ProjectType = "rapport" | "oral" | "code" | "mixte";
export type TaskStatus = "todo" | "doing" | "done";
export type PlannedTask = {
  title: string; phase: string; est_hours: number; assignee_id: number | null; start: string; due: string; order: number;
};
export type Task = PlannedTask & {
  id: number; project_id: number; status: TaskStatus; skill?: Skill | null;
  members?: number[]; comments_count?: number; // co-équipiers en plus du responsable, nb de commentaires
  done_hours?: number; // avancement déclaré (heures faites)
};
export type Project = {
  id: number; group_id: number; title: string; deadline: string; type: ProjectType; created_at: string; tasks: Task[];
  status?: "draft" | "active"; created_by?: number | null;
};
export type Health = {
  progress: number; expected_progress: number; weather: "soleil" | "nuageux" | "pluie"; days_left: number;
  members: { user_id: number; display_name: string; color: string; hours_assigned: number; hours_done: number }[];
  alerts: Alert[];
};
export type Alert = {
  code: "late" | "unassigned" | "overloaded" | "underloaded" | "behind";
  params: Record<string, string | number>;
};
export type FileItem = {
  id: number; group_id: number; subject: string; filename: string; content_type: string; size: number;
  uploaded_by: User; uploaded_at: string;
};
type Auth = { access_token: string; user: User };

const TOKEN_KEY = "gp_token";
export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t: string) => { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* navigation privÃ©e */ } },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* idem */ } },
};

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

type Opts = { method?: string; body?: unknown; form?: FormData; blob?: boolean };

async function request<T>(path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body !== undefined || opts.form ? "POST" : "GET"),
    headers,
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/")) {
      tokenStore.clear();
      window.location.assign("/login");
    }
    let msg = res.statusText || "Erreur";
    try {
      const j = await res.json();
      msg = typeof j.detail === "string" ? j.detail : j.detail?.[0]?.msg ?? msg;
    } catch { /* corps non JSON */ }
    throw new ApiError(msg, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (opts.blob ? res.blob() : res.json()) as Promise<T>;
}

const qs = (p: Record<string, string | undefined>) => {
  const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString();
  return s ? `?${s}` : "";
};

export const api = {
  login: (username: string, password: string) => request<Auth>("/auth/login", { body: { username, password } }),
  register: (username: string, password: string, display_name: string, email?: string) =>
    request<Auth>("/auth/register", { body: { username, password, display_name, email: email?.trim() || null } }),
  me: () => request<User>("/auth/me"),
  updateMe: (p: { display_name?: string; avatar?: string | null; email?: string | null; email_notifs?: boolean }) =>
    request<User>("/auth/me", { method: "PATCH", body: p }),
  authConfig: () => request<AuthConfig>("/auth/config"),
  google: (credential: string) => request<Auth>("/auth/google", { body: { credential } }),
  push: {
    subscribe: (sub: PushSubscriptionJSON) => request<void>("/push/subscribe", { body: sub }),
    unsubscribe: (endpoint: string) => request<void>("/push/unsubscribe", { body: { endpoint } }),
    test: () => request<{ sent: number }>("/push/test", { method: "POST" }),
  },
  deleteAccount: (password: string | null) => request<void>("/auth/delete-account", { body: { password } }),
  changePassword: (current_password: string, new_password: string) =>
    request<void>("/auth/change-password", { body: { current_password, new_password } }),

  events: {
    list: (start?: string, end?: string) => request<CalEvent[]>(`/events${qs({ start, end })}`),
    create: (e: { title: string; start: string; end: string; kind?: EventKind; location?: string | null; subject?: string | null; slot_type?: SlotType; color?: string | null }) =>
      request<CalEvent>("/events", { body: e }),
    update: (id: number, e: Partial<CalEvent>) => request<CalEvent>(`/events/${id}`, { method: "PATCH", body: e }),
    remove: (id: number) => request<void>(`/events/${id}`, { method: "DELETE" }),
    rsvp: (id: number, status: "accepted" | "declined") => request<CalEvent>(`/events/${id}/rsvp`, { body: { status } }),
    attendees: (id: number) => request<Attendee[]>(`/events/${id}/attendees`),
    importIcs: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return request<{ imported: number; skipped: number }>("/events/import-ics", { form });
    },
  },

  groups: {
    list: () => request<Group[]>("/groups"),
    get: (id: number) => request<Group>(`/groups/${id}`),
    invite: (code: string) => request<GroupPreview>(`/groups/invite/${encodeURIComponent(code)}`),
    create: (name: string) => request<Group>("/groups", { body: { name } }),
    join: (invite_code: string) => request<Group>("/groups/join", { body: { invite_code } }),
    leave: (id: number) => request<void>(`/groups/${id}/leave`, { method: "DELETE" }),
    removeMember: (id: number, userId: number) => request<void>(`/groups/${id}/members/${userId}`, { method: "DELETE" }),
    slots: (id: number, q: { start: string; end: string; duration_minutes: number; day_start_hour: number; day_end_hour: number; member_ids?: number[] }) =>
      request<Slot[]>(`/groups/${id}/slots`, { body: q }),
    createMeeting: (id: number, m: { title: string; start: string; end: string; location?: string; member_ids?: number[] }) =>
      request<CalEvent[]>(`/groups/${id}/meetings`, { body: m }),
  },

  projects: {
    list: (groupId: number) => request<Project[]>(`/groups/${groupId}/projects`),
    get: (id: number) => request<Project>(`/projects/${id}`),
    remove: (id: number) => request<void>(`/projects/${id}`, { method: "DELETE" }),
    health: (id: number) => request<Health>(`/projects/${id}/health`),
    updateTask: (id: number, t: { status?: TaskStatus; assignee_id?: number | null; title?: string; done_hours?: number }) =>
      request<Task>(`/tasks/${id}`, { method: "PATCH", body: t }),
  },

  files: {
    list: (groupId: number, subject?: string, q?: string) =>
      request<FileItem[]>(`/groups/${groupId}/files${qs({ subject, q })}`),
    upload: (groupId: number, file: File, subject: string) => {
      const form = new FormData();
      form.append("file", file);
      form.append("subject", subject);
      return request<FileItem>(`/groups/${groupId}/files`, { form });
    },
    download: async (f: FileItem) => {
      const blob = await request<Blob>(`/files/${f.id}/download`, { blob: true });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = f.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    remove: (id: number) => request<void>(`/files/${id}`, { method: "DELETE" }),
  },
};

// --- Travail personnel -------------------------------------------------------
export type Priority = "low" | "medium" | "high";
export type PersonalTask = {
  id: number; title: string; subject: string; due: string; est_minutes: number; priority: Priority;
  done: boolean; done_at: string | null; focus_minutes: number; created_at: string;
  done_minutes: number; planned_minutes: number; next_session: string | null; // avancement, séances à venir
};
export type PersonalTaskInput = { title: string; subject: string; due: string; est_minutes: number; priority: Priority };

export const personalApi = {
  list: () => request<PersonalTask[]>("/personal-tasks"),
  create: (t: PersonalTaskInput) => request<PersonalTask>("/personal-tasks", { body: t }),
  update: (id: number, t: Partial<PersonalTaskInput> & { done?: boolean; done_minutes?: number }) =>
    request<PersonalTask>(`/personal-tasks/${id}`, { method: "PATCH", body: t }),
  remove: (id: number) => request<void>(`/personal-tasks/${id}`, { method: "DELETE" }),
  slots: (id: number, minutes: number) => request<Slot[]>(`/personal-tasks/${id}/slots${qs({ minutes: String(minutes) })}`),
  /** avec `start` : une séance à l'heure choisie ; sans : tout le reste placé automatiquement */
  schedule: (id: number, b?: { start: string; minutes: number }) =>
    request<CalEvent[]>(`/personal-tasks/${id}/schedule`, { method: "POST", body: b ?? null }),
};

// --- Questionnaires & rÃ©partition --------------------------------------------
export type Skill = "code" | "stats" | "redaction" | "oral" | "biblio" | "forme" | "orga";
export type Period = "matin" | "aprem" | "soir";
export type Profile = {
  skills: Partial<Record<Skill, number>>; likes: Skill[]; avoids: Skill[]; availability: Period[][];
  wake_week: string; sleep_week: string; wake_weekend: string; sleep_weekend: string;
  chronotype: "matin" | "soir" | "neutre"; meeting_mode: "presentiel" | "visio" | "indifferent";
  meeting_freq: "2/sem" | "1/sem" | "1/2sem" | "demande"; contact: string;
};
export type ProfileOut = Profile & { exists: boolean };
export type Answer = {
  wanted_tasks: number[]; avoided_tasks: number[]; role: Skill | null; max_hours_week: number;
  target: "valider" | "bien" | "max"; unavailable: string[]; buffer_days: number;
  wanted_skills: Skill[]; avoid_skills: Skill[]; familiarity: "decouverte" | "aise" | "expert";
  work_mode: "seul" | "binome" | "ensemble"; note: string;
};
export type Charter = {
  meeting_freq: string; meeting_mode: string; targets: Record<string, number>; divergent: boolean;
  buffer_days: number; internal_deadline: string; capacity_week: number;
  work_modes: Record<string, number>; notes: { name: string; note: string }[];
};
export type AnswersOverview = { members: { user: User; answered: boolean; has_profile: boolean }[]; charter: Charter; ready: boolean };
export type Team = {
  members: { user: User; profile: Profile | null; role: Skill | null }[];
  heat: number[][]; meeting_mode: string; meeting_freq: string;
};
export type PendingSurvey = { project_id: number; project_title: string; group_id: number; group_name: string; status: string };
export type TaskDraft = {
  title: string; phase?: string; skill?: Skill | null; est_hours: number; assignee_id?: number | null; members?: number[];
  start?: string | null; due?: string | null; order?: number;
};
export type Reason = { k: "wanted" | "stars" | "likes" | "role" | "load"; skill?: Skill; n?: number };
export type AssignedTask = TaskDraft & { start: string; due: string; reasons: Reason[] };
export type Suggestion = { title: string; phase: string; skill: Skill | null; est_hours: number };

export const surveyApi = {
  profile: () => request<ProfileOut>("/me/profile"),
  saveProfile: (p: Profile) => request<ProfileOut>("/me/profile", { method: "PUT", body: p }),
  pending: () => request<PendingSurvey[]>("/me/pending-surveys"),
  answer: (projectId: number) => request<Answer & { exists: boolean }>(`/projects/${projectId}/answer`),
  saveAnswer: (projectId: number, a: Answer) => request<Answer>(`/projects/${projectId}/answer`, { method: "PUT", body: a }),
  answers: (projectId: number) => request<AnswersOverview>(`/projects/${projectId}/answers`),
  team: (groupId: number) => request<Team>(`/groups/${groupId}/team`),
  suggestions: (groupId: number, type: ProjectType, lang: string) =>
    request<Suggestion[]>(`/groups/${groupId}/projects/suggestions?type=${type}&lang=${lang}`),
  assign: (groupId: number, deadline: string, tasks: TaskDraft[], projectId?: number) =>
    request<{ tasks: AssignedTask[]; load: { user_id: number; display_name: string; hours: number }[] }>(
      `/groups/${groupId}/projects/assign`, { body: { deadline, tasks, project_id: projectId ?? null } }),
  plan: (projectId: number, tasks: TaskDraft[]) => request<Project>(`/projects/${projectId}/plan`, { body: { tasks } }),
  createProject: (groupId: number, p: { title: string; deadline: string; type: ProjectType; tasks: TaskDraft[]; status: "draft" | "active" }) =>
    request<Project>(`/groups/${groupId}/projects`, { body: p }),
  schedulePersonal: (taskId: number) => request<CalEvent[]>(`/personal-tasks/${taskId}/schedule`, { method: "POST" }),
};

// ---------- Discussion de projet & notifications ----------
export type Channel = {
  id: number; project_id: number; name: string; is_default: boolean; created_by: number | null;
  member_ids?: number[] | null; // sous-groupe (null = tout le groupe)
  unread: number; mentions: number; muted: boolean; last_message_at: string | null;
};
export type ChatMessage = {
  id: number; channel_id: number; author: User; body: string; created_at: string; edited_at: string | null;
  deleted: boolean; pinned: boolean; pinned_by: string | null;
  reply_to: { id: number; author: string; excerpt: string } | null; mentions_me: boolean;
};
export type NotificationKind = "mention" | "reply" | "pin" | "channel" | "meeting" | "task_mention" | "task_comment" | "task_join" | "task_added" | "poll"
  | "reminder_task" | "reminder_project" | "reminder_meeting" | "reminder_exam" | "setback";
export type AppNotification = {
  id: number; kind: NotificationKind; actor: User | null; project_id: number | null; project_title: string | null; group_id: number | null;
  channel_id: number | null; channel_name: string | null; message_id: number | null; excerpt: string;
  task_id?: number | null; poll_id?: number | null;
  created_at: string; read: boolean;
};
export type NotificationsSummary = {
  items: AppNotification[]; unread_notifications: number; unread_messages: number;
  projects: { project_id: number; group_id: number; project_title: string; unread: number; mentions: number }[];
};

export const chatApi = {
  channels: (projectId: number) => request<Channel[]>(`/projects/${projectId}/channels`),
  createChannel: (projectId: number, name: string, memberIds?: number[]) =>
    request<Channel>(`/projects/${projectId}/channels`, { body: { name, member_ids: memberIds?.length ? memberIds : null } }),
  deleteChannel: (id: number) => request<void>(`/channels/${id}`, { method: "DELETE" }),
  mute: (id: number, muted: boolean) => request<Channel>(`/channels/${id}/mute`, { body: { muted } }),
  messages: (channelId: number, afterId = 0) => request<ChatMessage[]>(`/channels/${channelId}/messages${qs({ after_id: String(afterId) })}`),
  pins: (channelId: number) => request<ChatMessage[]>(`/channels/${channelId}/pins`),
  send: (channelId: number, body: string, replyToId?: number | null) =>
    request<ChatMessage>(`/channels/${channelId}/messages`, { body: { body, reply_to_id: replyToId ?? null } }),
  edit: (id: number, body: string) => request<ChatMessage>(`/messages/${id}`, { method: "PATCH", body: { body } }),
  remove: (id: number) => request<void>(`/messages/${id}`, { method: "DELETE" }),
  pin: (id: number) => request<ChatMessage>(`/messages/${id}/pin`, { method: "POST" }),
  unpin: (id: number) => request<ChatMessage>(`/messages/${id}/pin`, { method: "DELETE" }),
  read: (channelId: number, messageId: number) => request<void>(`/channels/${channelId}/read`, { body: { message_id: messageId } }),
};

export const notifApi = {
  summary: () => request<NotificationsSummary>("/notifications"),
  read: (ids?: number[]) => request<void>("/notifications/read", { body: { ids: ids ?? null } }),
};

// --- Collaboration : commentaires de tâche, tâches à plusieurs, sondages ---------
export type TaskComment = { id: number; task_id: number; author: User; body: string; created_at: string };
export type Poll = {
  id: number; project_id: number; author: User; question: string; multiple: boolean; closed: boolean; created_at: string;
  options: { id: number; label: string; voters: User[] }[]; my_votes: number[]; voters_count: number; members_count: number;
};
export const collabApi = {
  comments: (taskId: number) => request<TaskComment[]>(`/tasks/${taskId}/comments`),
  addComment: (taskId: number, body: string) => request<TaskComment>(`/tasks/${taskId}/comments`, { body: { body } }),
  deleteComment: (id: number) => request<void>(`/comments/${id}`, { method: "DELETE" }),
  join: (taskId: number) => request<Task>(`/tasks/${taskId}/join`, { method: "POST" }),
  leave: (taskId: number) => request<Task>(`/tasks/${taskId}/join`, { method: "DELETE" }),
  setPeople: (taskId: number, userIds: number[]) => request<Task>(`/tasks/${taskId}/people`, { method: "PUT", body: { user_ids: userIds } }),
  polls: (projectId: number) => request<Poll[]>(`/projects/${projectId}/polls`),
  createPoll: (projectId: number, p: { question: string; options: string[]; multiple: boolean }) =>
    request<Poll>(`/projects/${projectId}/polls`, { body: p }),
  vote: (pollId: number, optionIds: number[]) => request<Poll>(`/polls/${pollId}/vote`, { body: { option_ids: optionIds } }),
  closePoll: (pollId: number) => request<Poll>(`/polls/${pollId}/close`, { method: "POST" }),
  deletePoll: (pollId: number) => request<void>(`/polls/${pollId}`, { method: "DELETE" }),
};

// --- Révisions, activité et bilan ---------------------------------------------------------
export type Exam = {
  id: number; subject: string; title: string; date: string; difficulty: number; prep_hours: number;
  planned_hours: number; done_hours: number; days_left: number; sessions: number; next_session: string | null;
};
export const examApi = {
  list: () => request<Exam[]>("/exams"),
  create: (e: { subject: string; title?: string; date: string; difficulty: number; prep_hours?: number | null }) =>
    request<Exam>("/exams", { body: e }),
  reschedule: (id: number) => request<Exam>(`/exams/${id}/reschedule`, { method: "POST" }),
  update: (id: number, e: { prep_hours?: number; date?: string; difficulty?: number }) =>
    request<Exam>(`/exams/${id}`, { method: "PATCH", body: e }),
  remove: (id: number) => request<void>(`/exams/${id}`, { method: "DELETE" }),
};

export type Activity = {
  id: number; kind: "task_status" | "task_progress" | "task_people" | "setback" | "comment" | "poll_created" | "poll_closed" | "plan" | "project_created";
  actor: User | null; label: string; task_id: number | null; created_at: string;
};
export type ProjectReportData = {
  title: string; type: string; created_at: string; deadline: string; progress: number; total_hours: number; done_hours: number;
  tasks_total: number; tasks_done: number;
  members: { user: User; hours_planned: number; hours_done: number; share_done: number; comments: number;
    tasks: { title: string; status: TaskStatus; hours: number; hours_done: number; shared: boolean }[] }[];
  polls: { question: string; winner: string | null; votes: number }[];
  generated_at: string;
};
export const reportApi = {
  activity: (projectId: number, limit = 30) => request<Activity[]>(`/projects/${projectId}/activity${qs({ limit: String(limit) })}`),
  report: (projectId: number) => request<ProjectReportData>(`/projects/${projectId}/report`),
  challenges: (projectId: number) => request<Challenges>(`/projects/${projectId}/challenges`),
};

// --- Coup dur, agenda sur le téléphone, défis d'équipe ----------------------------------------
export type SetbackResult = {
  lost_hours: number; unplaced_hours: number; feasible: boolean;
  actions: { task_id: number; title: string; kind: "help" | "transfer"; to: User; hours: number }[];
  members: { user: User; before: number; after: number }[];
};
export const setbackApi = {
  preview: (projectId: number, b: { start: string; end: string }) =>
    request<SetbackResult>(`/projects/${projectId}/setback/preview`, { body: b }),
  apply: (projectId: number, b: { start: string; end: string }) =>
    request<SetbackResult>(`/projects/${projectId}/setback/apply`, { body: b }),
};
export type Badge = { code: "reliable" | "backup" | "engine"; user: User };
export type Challenges = { streak: number; best_streak: number; badges: Badge[] };

// --- Rythme de vie : activités récurrentes, repas et récupération, bilan de la semaine ------------------
export type Routine = { id: number; title: string; kind: "sport" | "job" | "asso" | "trajet" | "autre"; days: number[]; start: string; end: string };
export type Life = { lunch_time: string; dinner_time: string; class_break: number; heavy_day: number };
export type WeekSummary = {
  days: { date: string; classes: number; work: number; activities: number; free: number; sleep: number; late: number }[];
  classes: number; work: number; activities: number; free: number; sleep_avg: number;
  alerts: { code: "late" | "overloaded" | "no_rest" | "short_sleep"; params: Record<string, unknown> }[];
};
export const lifeApi = {
  routines: () => request<Routine[]>("/routines"),
  addRoutine: (r: Omit<Routine, "id">) => request<Routine>("/routines", { body: r }),
  removeRoutine: (id: number) => request<void>(`/routines/${id}`, { method: "DELETE" }),
  get: () => request<Life>("/me/life"),
  set: (l: Life) => request<Life>("/me/life", { method: "PATCH", body: l }),
  week: () => request<WeekSummary>("/me/week"),
};
