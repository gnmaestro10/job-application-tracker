"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useDroppable } from "@dnd-kit/core";
import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";

type Status = "Applied" | "Test" | "Interview" | "Offer" | "Rejected";

type Application = {
  id: string;
  user_id: string;
  company: string;
  role: string;
  status: Status;
  source: string | null;          // where applied
  job_id: string | null;          // optional
  location: string | null;        // existing
  sector: string | null;          // job sector
  job_start_date: string | null;  // "YYYY-MM-DD"
  interview_date: string | null;  // "YYYY-MM-DD"
  test_date: string | null;

  // Automatic
  created_at: string;             // date added (auto)
};

function parseYMD(dateStr?: string | null) {
  // Supabase date comes as "YYYY-MM-DD". Force midnight local to avoid timezone shifting.
  if (!dateStr) return null;
  return new Date(`${dateStr}T00:00:00`);
}

function daysUntil(dateStr?: string | null) {
  const d = parseYMD(dateStr);
  if (!d) return null;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()); // midnight today
  const diffMs = d.getTime() - today.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24)); // can be negative if in the past
}

function urgencyMark(days: number) {
  // only warn for upcoming dates (today or later)
  if (days < 0) return "";
  if (days <= 2) return "!!!";
  if (days <= 7) return "!!";
  if (days <= 14) return "!";
  return "";
}

const STATUSES: Status[] = ["Applied", "Test", "Interview", "Offer", "Rejected"];

export default function DashboardPage() {
  const router = useRouter();
  const sensors = useSensors(useSensor(PointerSensor));

  const [userId, setUserId] = useState<string | null>(null);
  const [apps, setApps] = useState<Application[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // form
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [source, setSource] = useState("");
const [jobId, setJobId] = useState("");
const [location, setLocation] = useState("");
const [sector, setSector] = useState("");
const [jobStartDate, setJobStartDate] = useState("");   // YYYY-MM-DD
const [interviewDate, setInterviewDate] = useState(""); // YYYY-MM-DD
const [deleteTarget, setDeleteTarget] = useState<Application | null>(null);

// EDIT MODAL STATE 
const [editTarget, setEditTarget] = useState<Application | null>(null);
const [editCompany, setEditCompany] = useState("");
const [editRole, setEditRole] = useState("");
const [editStatus, setEditStatus] = useState<Status>("Applied");
const [editSource, setEditSource] = useState("");
const [editJobId, setEditJobId] = useState("");
const [editLocation, setEditLocation] = useState("");
const [editSector, setEditSector] = useState("");
const [editJobStartDate, setEditJobStartDate] = useState("");
const [editInterviewDate, setEditInterviewDate] = useState("");
const [editTestDate, setEditTestDate] = useState("");

async function deleteApplication(id: string) {
  const previous = apps;

  // Optimistic UI: remove instantly
  setApps((prev) => prev.filter((a) => a.id !== id));
  setError(null);

  const { error: deleteErr } = await supabase
  .from("applications")
  .delete()
  .eq("id", id);

if (deleteErr) {
  setApps(previous);
  setError(deleteErr.message);
}
}
function openEdit(app: Application) {
  setEditTarget(app);
  setEditCompany(app.company);
  setEditRole(app.role);
  setEditStatus(app.status);
  setEditSource(app.source ?? "");
  setEditJobId(app.job_id ?? "");
  setEditLocation(app.location ?? "");
  setEditSector(app.sector ?? "");
  setEditJobStartDate(app.job_start_date ?? "");
  setEditInterviewDate(app.interview_date ?? "");
  setEditTestDate(app.test_date ?? "");
}

async function saveEdit() {
  if (!editTarget) return;

  const id = editTarget.id;

  setApps((prev) =>
    prev.map((a) =>
      a.id === id
        ? { 
            ...a,
            company: editCompany.trim(),
            role: editRole.trim(),
            status: editStatus,
            source: editSource.trim() || null,
            job_id: editJobId.trim() || null,
            location: editLocation.trim() || null,
            sector: editSector.trim() || null,
            job_start_date: editJobStartDate || null,
            interview_date: editInterviewDate || null,
            test_date: editStatus === "Test" ? (editTestDate || null) : null,
        }
        : a
    )
  );

  const { error: updateErr } = await supabase
  .from("applications")
  .update({
    company: editCompany.trim(),
    role: editRole.trim(),
    status: editStatus,
    source: editSource.trim() || null,
    job_id: editJobId.trim() || null,
    location: editLocation.trim() || null,
    sector: editSector.trim() || null,
    job_start_date: editJobStartDate || null,
    interview_date: editInterviewDate || null,
    test_date: editStatus === "Test" ? (editTestDate || null) : null,
  })
  .eq("id", id);

  if (updateErr) setError(updateErr.message);

  setEditTarget(null);
}
  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);

      const { data: auth, error: authErr } = await supabase.auth.getUser();
      if (authErr || !auth.user) {
        router.push("/login");
        return;
      }
      setUserId(auth.user.id);

      const { data, error } = await supabase
        .from("applications")
        .select("id,user_id,company,role,status,source,job_id,location,sector,job_start_date,interview_date,test_date,created_at")
        .order("created_at", { ascending: false });

      if (error) setError(error.message);
      setApps((data as Application[]) ?? []);
      setLoading(false);
    })();
  }, [router]);

  const grouped = useMemo(() => {
  const map: Record<Status, Application[]> = {
    Applied: [],
    Test: [],
    Interview: [],
    Offer: [],
    Rejected: [],
  };

  // bucket
  for (const a of apps) map[a.status].push(a);

  // helpers
  const byCreatedDesc = (a: Application, b: Application) =>
    new Date(b.created_at).getTime() - new Date(a.created_at).getTime();

  const byDateAscNullable = (getDate: (x: Application) => string | null) => {
    return (a: Application, b: Application) => {
      const da = getDate(a) ? new Date(getDate(a) as string).getTime() : Number.POSITIVE_INFINITY;
      const db = getDate(b) ? new Date(getDate(b) as string).getTime() : Number.POSITIVE_INFINITY;
      return da - db; // soonest first, nulls last
    };
  };

  // sorting rules
  map.Applied.sort(byCreatedDesc);  // newest at top
  map.Offer.sort(byCreatedDesc);
  map.Rejected.sort(byCreatedDesc);

  map.Interview.sort(byDateAscNullable((x) => x.interview_date)); // soonest first
  map.Test.sort(byDateAscNullable((x) => x.test_date));          // soonest first

  return map;
}, [apps]);

  async function logout() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  async function addApplication(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;

    setError(null);

    const payload = {
  user_id: userId,
  company: company.trim(),
  role: role.trim(),
  status: "Applied" as Status,
  source: source.trim() || null,
  job_id: jobId.trim() || null,
  location: location.trim() || null,
  sector: sector.trim() || null,
  job_start_date: jobStartDate || null,
  interview_date: interviewDate || null,

    };

    if (!payload.company || !payload.role) {
      setError("Company and role are required.");
      return;
    }

    const { data, error } = await supabase
      .from("applications")
      .insert(payload)
      .select("id,user_id,company,role,status,source,job_id,location,sector,job_start_date,interview_date,test_date,created_at")
      .single();

    if (error) return setError(error.message);

setApps((prev) => [data as Application, ...prev]);
setCompany("");
setRole("");
setSource("");
setJobId("");
setLocation("");
setSector("");
setJobStartDate("");
setInterviewDate("");
  }

  async function updateStatus(id: string, status: Status) {
    // optimistic UI
    setApps((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));

    const { error } = await supabase
      .from("applications")
      .update({ status })
      .eq("id", id);

    if (error) setError(error.message);
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveId(null);

    const activeId = event.active.id as string;
    const overId = event.over?.id as string | undefined;
    if (!overId) return;

    const overStatus = overId.startsWith("col-")
      ? (overId.replace("col-", "") as Status)
      : null;

    if (!overStatus) return;

    const activeApp = apps.find((a) => a.id === activeId);
    if (!activeApp) return;

    if (activeApp.status !== overStatus) updateStatus(activeId, overStatus);
  }

  if (loading) return <div className="p-6">Loading…</div>;

  return (
  <>
    <div className="min-h-screen p-6 space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <button className="underline" onClick={logout}>
          Log out
        </button>
      </header>

      <section className="rounded-2xl border p-4">
        <h2 className="font-semibold mb-3">Add application</h2>
        <form onSubmit={addApplication} className="flex gap-2 flex-wrap">
          <input
            className="rounded-lg border p-2 flex-1 min-w-[220px]"
            placeholder="Company"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
          <input
            className="rounded-lg border p-2 flex-1 min-w-[220px]"
            placeholder="Role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
          <input
  className="rounded-lg border p-2 flex-1 min-w-[220px]"
  placeholder="Where you applied (e.g. LinkedIn, Indeed, Company site)"
  value={source}
  onChange={(e) => setSource(e.target.value)}
/>

<input
  className="rounded-lg border p-2 flex-1 min-w-[220px]"
  placeholder="Job ID (optional)"
  value={jobId}
  onChange={(e) => setJobId(e.target.value)}
/>

<input
  className="rounded-lg border p-2 flex-1 min-w-[220px]"
  placeholder="Location (optional)"
  value={location}
  onChange={(e) => setLocation(e.target.value)}
/>

<input
  className="rounded-lg border p-2 flex-1 min-w-[220px]"
  placeholder="Sector (e.g. Tech, Engineering, Consulting)"
  value={sector}
  onChange={(e) => setSector(e.target.value)}
/>

<div className="flex gap-3 flex-wrap">
  <div className="flex flex-col">
    <label className="text-sm opacity-70">Job start date</label>
    <input
      className="rounded-lg border p-2"
      type="date"
      value={jobStartDate}
      onChange={(e) => setJobStartDate(e.target.value)}
    />
  </div>

  <div className="flex flex-col">
    <label className="text-sm opacity-70">Interview date</label>
    <input
      className="rounded-lg border p-2"
      type="date"
      value={interviewDate}
      onChange={(e) => setInterviewDate(e.target.value)}
    />
  </div>
</div>
          <button className="rounded-lg border px-4 hover:bg-gray-50">
            Add
          </button>
        </form>
        {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
      </section>

      <DndContext
      sensors={sensors}
      onDragStart={(event) => setActiveId(event.active.id as string)}
      onDragEnd={(event) => {
        setActiveId(null);
        onDragEnd(event);
}}
      onDragCancel={() => setActiveId(null)}
>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-start">
          {STATUSES.map((status) => (
  <Column
  key={status}
  status={status}
  apps={grouped[status]}
  onRequestDelete={(app) => setDeleteTarget(app)}
  onOpenEdit={(app) => openEdit(app)}
/>
))}
        </div>

        <DragOverlay>
  {activeId ? (
    <Card
      app={apps.find((a) => a.id === activeId)!}
      onRequestDelete={(app) => setDeleteTarget(app)}
      onOpenEdit={(app) => openEdit(app)}
    />
  ) : null}
</DragOverlay>

          </DndContext>
    </div>

    {deleteTarget && (
      <div className="fixed inset-0 z-50 flex items-center justify-center">
        <div
          className="absolute inset-0 bg-black/40"
          onClick={() => setDeleteTarget(null)}
        />
        <div className="relative z-10 w-full max-w-md rounded-2xl bg-white p-5 shadow-lg">
          <h3 className="text-lg font-semibold">Delete application?</h3>
          <p className="mt-2 text-sm opacity-80">
            This will permanently delete{" "}
            <span className="font-medium">{deleteTarget.role}</span> at{" "}
            <span className="font-medium">{deleteTarget.company}</span>.
          </p>

          <div className="mt-4 flex justify-end gap-2">
            <button
              className="rounded-lg border px-4 py-2 hover:bg-gray-50"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </button>
            <button
              className="rounded-lg border px-4 py-2 bg-black text-white hover:bg-black/90"
              onClick={() => {
                const id = deleteTarget.id;
                setDeleteTarget(null);
                deleteApplication(id);
              }}
            >
              Delete
            </button>
          </div>
        </div>
      </div>
    )}
{editTarget && (
  <div className="fixed inset-0 z-50 flex items-center justify-center">
    <div
      className="absolute inset-0 bg-black/40"
      onClick={() => setEditTarget(null)}
    />
    <div className="relative z-10 w-full max-w-lg rounded-2xl bg-white p-5 shadow-lg">
      <h3 className="text-lg font-semibold">Edit application</h3>

      <div className="mt-4 space-y-3">
        <div>
          <label className="text-sm opacity-70">Company</label>
          <input
            className="mt-1 w-full rounded-lg border p-2"
            value={editCompany}
            onChange={(e) => setEditCompany(e.target.value)}
          />
        </div>

        <div>
          <label className="text-sm opacity-70">Role</label>
          <input
            className="mt-1 w-full rounded-lg border p-2"
            value={editRole}
            onChange={(e) => setEditRole(e.target.value)}
          />
        </div>

        <div>
          <label className="text-sm opacity-70">Status</label>
          <select
            className="mt-1 w-full rounded-lg border p-2"
            value={editStatus}
            onChange={(e) => setEditStatus(e.target.value as Status)}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>
<div className="text-sm opacity-70">
  Date added: {new Date(editTarget.created_at).toLocaleString()}
</div>

<div>
  <label className="text-sm opacity-70">Where applied</label>
  <input
    className="mt-1 w-full rounded-lg border p-2"
    value={editSource}
    onChange={(e) => setEditSource(e.target.value)}
  />
</div>

<div>
  <label className="text-sm opacity-70">Job ID</label>
  <input
    className="mt-1 w-full rounded-lg border p-2"
    value={editJobId}
    onChange={(e) => setEditJobId(e.target.value)}
  />
</div>

<div>
  <label className="text-sm opacity-70">Location</label>
  <input
    className="mt-1 w-full rounded-lg border p-2"
    value={editLocation}
    onChange={(e) => setEditLocation(e.target.value)}
  />
</div>

<div>
  <label className="text-sm opacity-70">Sector</label>
  <input
    className="mt-1 w-full rounded-lg border p-2"
    value={editSector}
    onChange={(e) => setEditSector(e.target.value)}
  />
</div>

<div className="flex gap-3 flex-wrap">
  <div className="flex-1">
    <label className="text-sm opacity-70">Job start date</label>
    <input
      className="mt-1 w-full rounded-lg border p-2"
      type="date"
      value={editJobStartDate}
      onChange={(e) => setEditJobStartDate(e.target.value)}
    />
  </div>

  <div className="flex-1">
    <label className="text-sm opacity-70">Interview date</label>
    <input
      className="mt-1 w-full rounded-lg border p-2"
      type="date"
      value={editInterviewDate}
      onChange={(e) => setEditInterviewDate(e.target.value)}
    />
  </div>
  {editStatus === "Test" && (
  <div>
    <label className="text-sm opacity-70">Test date</label>
    <input
      className="mt-1 w-full rounded-lg border p-2"
      type="date"
      value={editTestDate}
      onChange={(e) => setEditTestDate(e.target.value)}
    />
  </div>
)}
</div>
      <div className="mt-5 flex justify-end gap-2">
        <button
          className="rounded-lg border px-4 py-2 hover:bg-gray-50"
          onClick={() => setEditTarget(null)}
        >
          Cancel
        </button>
        <button
          className="rounded-lg px-4 py-2 bg-black text-white hover:bg-black/90"
          onClick={saveEdit}
        >
          Save
        </button>
      </div>
    </div>
  </div>
)}
  </>
);
}

function Column({
  status,
  apps,
  onRequestDelete,
  onOpenEdit,
}: {
  status: Status;
apps: Application[];
onRequestDelete: (app: Application) => void;
onOpenEdit: (app: Application) => void;
}) {
  const droppableId = `col-${status}`;
  const { setNodeRef, isOver } = useDroppable({ id: droppableId });

  return (
    <div
      ref={setNodeRef}
      className={`rounded-2xl border p-3 min-h-[70vh] bg-white ${
        isOver ? "ring-2 ring-black/20" : ""
      }`}
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold">{status}</h3>
        <span className="text-sm opacity-70">{apps.length}</span>
      </div>

      <div className="space-y-2 max-h-[60vh] overflow-y-auto overflow-x-visible pr-1">
        {apps.map((a) => (
            <Card
  key={a.id}
  app={a}
  onRequestDelete={onRequestDelete}
  onOpenEdit={onOpenEdit}
/>
            ))}
        </div>
</div>
  );
}

function Card({
  app,
  onRequestDelete,
  onOpenEdit,
}: {
  app: Application;
  onRequestDelete: (app: Application) => void;
  onOpenEdit: (app: Application) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: app.id });

  const style: React.CSSProperties = {
  transform: CSS.Translate.toString(transform),
  opacity: isDragging ? 0.95 : 1,   // less “faint”
  position: isDragging ? "relative" : undefined,
  zIndex: isDragging ? 50 : undefined,
};
  
const interviewDays = app.interview_date ? daysUntil(app.interview_date) : null;
const testDays = app.test_date ? daysUntil(app.test_date) : null;

const candidates = [
  { kind: "Interview", days: interviewDays },
  { kind: "Test", days: testDays },
].filter((x) => x.days !== null && x.days >= 0) as { kind: "Interview" | "Test"; days: number }[];

const nearest = [...candidates].sort((a, b) => a.days - b.days)[0] ?? null;

const warn = nearest ? urgencyMark(nearest.days) : "";
const nearestUpcoming = nearest ? nearest.days : null;
const nearestKind = nearest ? nearest.kind : null;
  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={() => onOpenEdit(app)}
      className="rounded-xl border p-3 shadow-sm bg-white cursor-grab active:cursor-grabbing isolate"
    >
      <div className="flex items-start justify-between gap-3">
  <div className="flex items-start gap-2">
    <span
      className="cursor-grab select-none px-2 py-1 rounded-md border text-sm opacity-70"
      {...listeners}
      {...attributes}
      title="Drag"
      onClick={(e) => e.stopPropagation()}
    >
      ⠿
    </span>

    <div>
  <div className="font-medium flex items-center gap-2">
  <span>{app.role}</span>
  {warn && (
    <span
      className="text-xs px-2 py-0.5 rounded-full border"
      title={
  nearestUpcoming !== null
    ? `${nearestKind ?? "Upcoming"} in ${nearestUpcoming} day(s)`
    : `${nearestKind ?? "Upcoming"}`
}
    >
      {nearestKind ? `${nearestKind} ${warn}` : warn}
    </span>
  )}
</div>
  <div className="text-sm opacity-70">{app.company}</div>


  {app.sector && (
    <div className="text-xs opacity-70 mt-1">Sector: {app.sector}</div>
  )}

  {app.interview_date && (
  <div className="text-xs opacity-70 mt-1">
    Interview: {app.interview_date}
    {(() => {
      const d = daysUntil(app.interview_date);
      const m = d !== null ? urgencyMark(d) : "";
      return m ? ` ${m}` : "";
    })()}
  </div>
)}

{app.test_date && (
  <div className="text-xs opacity-70 mt-1">
    Test: {app.test_date}
    {(() => {
      const d = daysUntil(app.test_date);
      const m = d !== null ? urgencyMark(d) : "";
      return m ? ` ${m}` : "";
    })()}
  </div>
)}
</div>
  </div>

  <button
    type="button"
    className="p-2 rounded-lg hover:bg-black/5"
    title="Delete"
    onClick={(e) => {
  e.stopPropagation();
  onRequestDelete(app);
}}
  >
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M9 3h6m-8 4h10m-9 0 1 16h6l1-16M10 10v9m4-9v9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </button>
</div>
    </div>
  );
}