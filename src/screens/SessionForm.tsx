import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Field, StatusBadge } from "../ui/components";
import {
  getSession, saveSession, deleteSession,
  listPatientProtocols, getStage, listStageExercises, listBranches, lastProgressionPain,
  addProgression, setCurrentStage, setPatientProtocolStatus, deleteProgressionForSession, listStages,
} from "../db/database";
import { todayISO } from "../lib/date";
import { parseMoney } from "../lib/money";
import { printExerciseProgram, printSessionSummary } from "../lib/exerciseProgram";
import type { SessionStatus, Branch, Stage, StageExercise } from "../types";

type NextChoice = { kind: "stay" } | { kind: "end"; branchId?: number | null } | { kind: "stage"; id: number; branchId?: number | null };

function triggerText(b: Branch): string { return b.finding ? `🔎 ${b.finding}` : "✋ manual"; }
function branchFires(b: Branch, findings: Set<string>): { fires: boolean; cause: string } {
  if (!b.finding || !findings.has(b.finding)) return { fires: false, cause: "" };
  return { fires: true, cause: `🔎 ${b.finding}` };
}
function fmtDose(se: StageExercise): string {
  const bits: string[] = [];
  if (se.sets || se.reps) bits.push(`${se.sets || "?"}×${se.reps || "?"}`);
  if (se.weight) bits.push(String(se.weight));
  if (se.hold) bits.push(`hold ${se.hold}`);
  if (se.rest) bits.push(`rest ${se.rest}`);
  let line = `• ${se.name || "Exercise"}`;
  if (bits.length) line += ` — ${bits.join(", ")}`;
  if (se.note) line += ` (${se.note})`;
  return line;
}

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
  const [soapMode, setSoapMode] = useState(false);
  const [soap, setSoap] = useState({ s: "", o: "", a: "", p: "" });

  const [proto, setProto] = useState<{
    ppId: number; stageId: number; stage: string; text: string;
    branches: Branch[]; stages: Stage[]; prevPain: number | null; stageFindings: string[];
  } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [nextOverride, setNextOverride] = useState<NextChoice | null>(null);

  useEffect(() => {
    if (editId) getSession(editId).then((s) => {
      if (!s) return;
      setPid(s.patient_id); setDate(s.date); setTime(s.time || "");
      setType(s.type || ""); setPain(s.pain_score != null ? String(s.pain_score) : "");
      setDuration(s.duration ? String(s.duration) : ""); setExercises(s.exercises || "");
      setNotes(s.notes || ""); setFee(s.fee != null ? String(s.fee) : "");
      setStatus(s.status || "scheduled");
      setPicked((s.findings || "").split(",").map((x) => x.trim()).filter(Boolean));
      if (s.soap) { try { const so = JSON.parse(s.soap); setSoapMode(true); setSoap({ s: so.s || "", o: so.o || "", a: so.a || "", p: so.p || "" }); } catch { /* ignore */ } }
    });
  }, [editId]);

  // Load the patient's active protocol current stage.
  useEffect(() => {
    if (!pid) { setProto(null); return; }
    let active = true;
    (async () => {
      const pps = await listPatientProtocols(pid);
      const act = pps.find((p) => p.status === "active");
      if (!act || act.current_stage_id == null || act.id == null) { if (active) setProto(null); return; }
      const [st, exs, branches, stages, prevPain] = await Promise.all([
        getStage(act.current_stage_id), listStageExercises(act.current_stage_id),
        listBranches(act.current_stage_id), listStages(act.protocol_id ?? -1), lastProgressionPain(act.id),
      ]);
      if (!active) return;
      const text = exs.map(fmtDose).join("\n");
      setProto({ ppId: act.id, stageId: act.current_stage_id, stage: st?.label || "Current stage", text, branches, stages, prevPain, stageFindings: (st?.findings || "").split(",").map((x) => x.trim()).filter(Boolean) });
      setNextOverride(null);
      if (!editId && text) setExercises((prev) => (prev.trim() ? prev : text));
    })();
    return () => { active = false; };
  }, [pid, editId]);

  const toggleFinding = (n: string) => setPicked((prev) => prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]);

  const fired = useMemo(() => {
    const causeById: Record<number, string> = {}; const orderedIds: number[] = [];
    if (proto) {
      const set = new Set(picked);
      for (const b of [...proto.branches].sort((a, b2) => (a.position ?? 0) - (b2.position ?? 0))) {
        const r = branchFires(b, set);
        if (r.fires && b.id != null) { causeById[b.id] = r.cause; orderedIds.push(b.id); }
      }
    }
    return { causeById, orderedIds };
  }, [proto, picked]);

  const defaultChoice: NextChoice = useMemo(() => {
    if (!proto) return { kind: "stay" };
    const first = fired.orderedIds[0];
    if (first == null) return { kind: "stay" };
    const b = proto.branches.find((x) => x.id === first)!;
    return b.target_stage_id == null ? { kind: "end", branchId: b.id } : { kind: "stage", id: b.target_stage_id, branchId: b.id };
  }, [proto, fired]);
  const nextChoice = nextOverride ?? defaultChoice;
  const sameChoice = (a: NextChoice, b: NextChoice) => a.kind === b.kind && (a.kind !== "stage" || (b.kind === "stage" && a.id === b.id));
  const nextLabel = (c: NextChoice) => !proto ? "" : c.kind === "end" ? "End (finish protocol)" : c.kind === "stay" ? `Stay on ${proto.stage}` : (proto.stages.find((s) => s.id === c.id)?.label || "Stage");

  async function onSave() {
    setError("");
    if (!pid) return setError("Missing patient.");
    if (!date) return setError("Date is required.");
    if (!time) return setError("Time is required.");
    if (duration.trim() !== "" && !(parseInt(duration, 10) > 0)) return setError("Duration must be a positive number of minutes.");
    const painNum = pain ? parseInt(pain, 10) : null;
    const savedId = await saveSession({
      id: editId, patient_id: pid, date, time, type,
      pain_score: painNum, duration: duration ? parseInt(duration, 10) : null,
      exercises, notes, fee: fee ? parseMoney(fee) : null, status,
      findings: picked.length ? picked.join(", ") : null,
      soap: soapMode ? JSON.stringify(soap) : null,
    });
    if (proto && painNum != null) {
      await deleteProgressionForSession(savedId);
      const c = nextChoice;
      const toStageId = c.kind === "stay" ? proto.stageId : c.kind === "end" ? null : c.id;
      const branchId = c.kind === "stay" ? null : (c.branchId ?? null);
      await addProgression({ patient_protocol_id: proto.ppId, session_id: savedId, date, from_stage_id: proto.stageId, prev_pain: proto.prevPain, pain: painNum, branch_id: branchId, to_stage_id: toStageId });
      await setCurrentStage(proto.ppId, toStageId);
      if (c.kind === "end") await setPatientProtocolStatus(proto.ppId, "completed");
    }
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
  async function onPrintProgram() {
    if (!editId) return;
    const s = await getSession(editId);
    if (s) { const r = await printExerciseProgram(s); if (r === "no-exercises") alert("This session has no exercises to print."); }
  }
  async function onPrintSummary() {
    if (!editId) return;
    const s = await getSession(editId);
    if (s) await printSessionSummary(s);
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

      {proto && <div className="mb-4 rounded-xl bg-brand/10 border border-brand/40 px-3 py-2 text-sm text-brand font-semibold">🔗 On protocol · current stage: {proto.stage}</div>}

      <Field label="Exercises" textarea value={exercises} onChange={(e) => setExercises(e.target.value)} placeholder="Prescribed home programme…" />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Pain score (0-10)" value={pain} onChange={(e) => setPain(e.target.value)} inputMode="numeric" />
        <Field label="Duration (min)" value={duration} onChange={(e) => setDuration(e.target.value.replace(/[^\d]/g, "").slice(0, 3))} inputMode="numeric" />
      </div>

      {proto && (
        <>
          <div className="text-sm font-semibold text-dim mb-2">Assessment findings — {proto.stage}</div>
          <div className="flex flex-wrap gap-2 mb-4">
            {proto.stageFindings.length === 0 ? <span className="text-faint text-sm">No findings set for this stage.</span> :
              proto.stageFindings.map((f) => (
                <button key={f} onClick={() => toggleFinding(f)}
                  className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition ${picked.includes(f) ? "bg-brand/15 text-brand border-brand" : "bg-surfacealt text-dim border-border2 hover:text-ink"}`}>{f}</button>
              ))}
          </div>

          <div className="rounded-xl border border-border2 bg-surface p-3 mb-4">
            <div className="font-bold text-ink text-sm">Next session's stage</div>
            <div className="text-xs text-dim mb-2">{picked.length ? `${picked.length} finding(s) ticked` : "no findings ticked"}{pain ? ` · pain ${pain}/10 (recorded)` : ""}</div>
            {picked.length === 0 ? (
              <p className="text-faint text-xs">Tick the findings above to get suggestions. The protocol advances when you save.</p>
            ) : (
              <>
                {fired.orderedIds.length === 0 && <p className="text-faint text-xs mb-1">No branch matched — pick one below or stay.</p>}
                {proto.branches.map((b) => {
                  const choice: NextChoice = b.target_stage_id == null ? { kind: "end", branchId: b.id } : { kind: "stage", id: b.target_stage_id, branchId: b.id };
                  const selected = sameChoice(nextChoice, choice);
                  const cause = b.id != null ? fired.causeById[b.id] : undefined;
                  return (
                    <button key={b.id} onClick={() => setNextOverride(choice)}
                      className={`w-full text-left rounded-lg border p-2 mb-1.5 ${selected ? "border-brand bg-brand/10" : cause ? "border-amber-400/60 bg-surfacealt" : "border-border2 bg-surfacealt"}`}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-ink text-sm">{b.label}</span>
                        {!!cause && <span className="text-[11px] font-bold text-amber-500">★ suggested</span>}
                      </div>
                      <div className="text-[11px] text-faint">{triggerText(b)}{cause ? ` · because: ${cause}` : ""} → {b.target_stage_id == null ? "End" : (proto.stages.find((s) => s.id === b.target_stage_id)?.label || "—")}</div>
                    </button>
                  );
                })}
                <button onClick={() => setNextOverride({ kind: "stay" })}
                  className={`w-full text-left rounded-lg border p-2 ${nextChoice.kind === "stay" ? "border-brand bg-brand/10" : "border-border2 bg-surfacealt"}`}>
                  <span className="font-bold text-ink text-sm">Stay on this stage</span>
                  <div className="text-[11px] text-faint">→ {proto.stage}</div>
                </button>
                <div className="text-xs font-bold text-ink mt-2">On save → {nextLabel(nextChoice)}</div>
              </>
            )}
          </div>
        </>
      )}

      <div className="flex gap-2 mb-3">
        <button onClick={() => setSoapMode(false)} className={`px-3 py-1.5 rounded-full text-sm font-semibold border ${!soapMode ? "bg-brand/15 text-brand border-brand" : "bg-surfacealt text-dim border-border2"}`}>Simple note</button>
        <button onClick={() => setSoapMode(true)} className={`px-3 py-1.5 rounded-full text-sm font-semibold border ${soapMode ? "bg-brand/15 text-brand border-brand" : "bg-surfacealt text-dim border-border2"}`}>SOAP</button>
      </div>
      {soapMode ? (
        <>
          <Field label="S — Subjective" textarea value={soap.s} onChange={(e) => setSoap({ ...soap, s: e.target.value })} placeholder="Symptoms, how they feel…" />
          <Field label="O — Objective" textarea value={soap.o} onChange={(e) => setSoap({ ...soap, o: e.target.value })} placeholder="ROM, strength, tests…" />
          <Field label="A — Assessment" textarea value={soap.a} onChange={(e) => setSoap({ ...soap, a: e.target.value })} placeholder="Interpretation, progress…" />
          <Field label="P — Plan" textarea value={soap.p} onChange={(e) => setSoap({ ...soap, p: e.target.value })} placeholder="Next steps…" />
        </>
      ) : (
        <Field label="Progress notes" textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      )}
      <Field label="Fee ₹ (optional)" value={fee} onChange={(e) => setFee(e.target.value)} inputMode="numeric" placeholder="Default consultation fee if blank" />
      {error && <p className="text-bad text-sm mb-3">{error}</p>}
      <div className="flex flex-wrap gap-2.5">
        <Button onClick={onSave}>Save session</Button>
        {editId && status !== "cancelled" && <Button kind="secondary" onClick={() => setAndSave("cancelled")}>Cancel session</Button>}
        {editId && status === "cancelled" && <Button kind="secondary" onClick={() => setAndSave("scheduled")}>Restore</Button>}
        {editId && <Button kind="danger" onClick={onDelete}>Delete</Button>}
      </div>
      {editId && (
        <div className="flex flex-wrap gap-2.5 mt-3 pt-3 border-t border-border2">
          <Button kind="secondary" onClick={onPrintProgram}>Exercise Program PDF</Button>
          <Button kind="secondary" onClick={onPrintSummary}>Session Summary PDF</Button>
        </div>
      )}
    </div>
  );
}
