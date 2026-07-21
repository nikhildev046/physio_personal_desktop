import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Field, StatusBadge } from "../ui/components";
import { getSession, saveSession, deleteSession } from "../db/database";
import { todayISO } from "../lib/date";
import { parseMoney } from "../lib/money";
import type { SessionStatus } from "../types";

export default function SessionForm() {
  const nav = useNavigate();
  const params = useParams();
  const editId = params.sid ? Number(params.sid) : undefined;
  const patientId = params.id ? Number(params.id) : undefined;

  const [pid, setPid] = useState<number | undefined>(patientId);
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState("10:00");
  const [type, setType] = useState("");
  const [pain, setPain] = useState("");
  const [duration, setDuration] = useState("45");
  const [exercises, setExercises] = useState("");
  const [notes, setNotes] = useState("");
  const [fee, setFee] = useState("");
  const [status, setStatus] = useState<SessionStatus>("scheduled");
  const [error, setError] = useState("");

  useEffect(() => {
    if (editId) getSession(editId).then((s) => {
      if (!s) return;
      setPid(s.patient_id); setDate(s.date); setTime(s.time || "");
      setType(s.type || ""); setPain(s.pain_score != null ? String(s.pain_score) : "");
      setDuration(s.duration ? String(s.duration) : ""); setExercises(s.exercises || "");
      setNotes(s.notes || ""); setFee(s.fee != null ? String(s.fee) : "");
      setStatus(s.status || "scheduled");
    });
  }, [editId]);

  async function onSave() {
    setError("");
    if (!pid) return setError("Missing patient.");
    if (!date) return setError("Date is required.");
    if (!time) return setError("Time is required.");
    await saveSession({
      id: editId, patient_id: pid, date, time, type,
      pain_score: pain ? parseInt(pain, 10) : null,
      duration: duration ? parseInt(duration, 10) : null,
      exercises, notes, fee: fee ? parseMoney(fee) : null, status,
    });
    nav(-1);
  }
  async function setAndSave(st: SessionStatus) {
    if (st === "cancelled" && !confirm("Cancel this session? You can restore it later.")) return;
    if (editId) { const s = await getSession(editId); if (s) { await saveSession({ ...s, status: st }); nav(-1); } }
  }
  async function onDelete() {
    if (!confirm("Delete this session permanently?")) return;
    if (editId) { await deleteSession(editId); nav(-1); }
  }

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <button onClick={() => nav(-1)} className="text-brand text-sm font-semibold mb-3">← Back</button>
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-2xl font-extrabold text-ink">{editId ? "Session" : "New session"}</h1>
        {editId && <StatusBadge status={status} />}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date *" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <Field label="Time *" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      <Field label="Session type" value={type} onChange={(e) => setType(e.target.value)} placeholder="e.g. Manual therapy" />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Pain score (0-10)" value={pain} onChange={(e) => setPain(e.target.value)} inputMode="numeric" />
        <Field label="Duration (min)" value={duration} onChange={(e) => setDuration(e.target.value)} inputMode="numeric" />
      </div>
      <Field label="Exercises" textarea value={exercises} onChange={(e) => setExercises(e.target.value)} placeholder="Prescribed home programme…" />
      <Field label="Progress notes" textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      <Field label="Fee ₹ (optional)" value={fee} onChange={(e) => setFee(e.target.value)} inputMode="numeric" placeholder="Default consultation fee if blank" />
      {error && <p className="text-bad text-sm mb-3">{error}</p>}
      <div className="flex flex-wrap gap-2.5">
        <Button onClick={onSave}>Save session</Button>
        {editId && status !== "cancelled" && <Button kind="secondary" onClick={() => setAndSave("cancelled")}>Cancel session</Button>}
        {editId && status === "cancelled" && <Button kind="secondary" onClick={() => setAndSave("scheduled")}>Restore</Button>}
        {editId && <Button kind="danger" onClick={onDelete}>Delete</Button>}
      </div>
    </div>
  );
}
