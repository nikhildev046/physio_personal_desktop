import { useEffect, useState, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Card, Button } from "../ui/components";
import {
  getPatientProtocol, getPatient, getStage, listStages, listStageExercises,
  listProgression, setPatientProtocolStatus, getProtocol,
  forkProtocolForPatient, saveProtocolToLibrary,
} from "../db/database";
import { prettyDate } from "../lib/date";
import type { PatientProtocol as PP, Stage, StageExercise, ProgressionLog, Patient } from "../types";

function dosage(se: StageExercise): string {
  const p: string[] = [];
  if (se.sets || se.reps) p.push(`${se.sets || "?"}×${se.reps || "?"}`);
  if (se.weight) p.push(se.weight);
  if (se.hold) p.push(`hold ${se.hold}`);
  if (se.rest) p.push(`rest ${se.rest}`);
  return p.join(" · ");
}

export default function PatientProtocol() {
  const nav = useNavigate();
  const { id } = useParams();
  const ppId = Number(id);
  const [pp, setPp] = useState<PP | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [exs, setExs] = useState<StageExercise[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);
  const [history, setHistory] = useState<ProgressionLog[]>([]);
  const [isPrivate, setIsPrivate] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [libName, setLibName] = useState("");

  const load = useCallback(async () => {
    const p = await getPatientProtocol(ppId);
    setPp(p);
    if (!p) return;
    setPatient(await getPatient(p.patient_id));
    const proto = p.protocol_id != null ? await getProtocol(p.protocol_id) : null;
    setIsPrivate(proto?.owner_patient_id != null && proto.owner_patient_id === p.patient_id);
    setStages(await listStages(p.protocol_id ?? -1));
    setHistory(await listProgression(ppId));
    if (p.current_stage_id) { setStage(await getStage(p.current_stage_id)); setExs(await listStageExercises(p.current_stage_id)); }
    else { setStage(null); setExs([]); }
  }, [ppId]);
  useEffect(() => { load(); }, [load]);

  const endProtocol = async () => { if (confirm("End this protocol? History is kept.")) { await setPatientProtocolStatus(ppId, "ended"); load(); } };
  const editForPatient = async () => {
    if (!pp?.protocol_id) return;
    let target = pp.protocol_id;
    if (!isPrivate) {
      if (!confirm("Make a private copy for this patient? Changes won't affect the shared protocol.")) return;
      target = await forkProtocolForPatient(ppId);
    }
    nav(`/protocols/${target}`);
  };
  const doSaveToLibrary = async () => {
    if (!pp?.protocol_id || !libName.trim()) return;
    await saveProtocolToLibrary(pp.protocol_id, libName.trim());
    setSaveOpen(false);
    alert(`“${libName.trim()}” added to your protocol library.`);
  };

  if (!pp) return null;
  const active = pp.status === "active";

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <button onClick={() => nav(`/patients/${pp.patient_id}`)} className="text-brand text-sm font-semibold mb-3">‹ Back to patient</button>

      <Card className="mb-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-extrabold text-ink">{stage ? stage.label : (active ? "Not started" : "Finished")}</h1>
          <span className={`text-xs font-bold capitalize ${active ? "text-brand" : "text-faint"}`}>{pp.status}</span>
        </div>
        {!!stage?.note && <p className="text-dim text-sm mt-1">{stage.note}</p>}
        {active && <p className="text-faint text-xs mt-2">Progress is recorded from each session — record the visit and the stage advances automatically.</p>}
        {isPrivate && <p className="text-brand text-xs mt-2 font-semibold">✎ Private copy — edits affect only {patient?.name || "this patient"}.</p>}
      </Card>

      {pp.protocol_id != null && (
        <div className="flex gap-2 mb-2">
          <Button kind="secondary" onClick={() => nav(`/patient-protocol/${ppId}/map`)}>View flow map</Button>
          <Button onClick={editForPatient}>{isPrivate ? "Edit protocol" : "Edit for this patient"}</Button>
          <Button kind="secondary" onClick={() => { setLibName((pp.name || "Protocol").replace(/ · .*$/, "")); setSaveOpen(true); }}>Save to library</Button>
        </div>
      )}

      {stage && (
        <>
          <h2 className="text-lg font-extrabold text-ink mt-6 mb-3">Current stage</h2>
          {exs.length === 0 ? <p className="text-faint text-sm">No exercises in this stage.</p> : (
            <div className="flex flex-col gap-2">
              {exs.map((se) => (
                <div key={se.id} className="bg-surface border border-border2 rounded-xl p-3">
                  <div className="font-bold text-ink">{se.name}</div>
                  {!!dosage(se) && <div className="text-sm text-dim">{dosage(se)}</div>}
                  {!!se.note && <div className="text-xs text-faint">{se.note}</div>}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {active && <Button kind="ghost" onClick={endProtocol} className="mt-5">End protocol</Button>}

      {history.length > 0 && (
        <>
          <h2 className="text-lg font-extrabold text-ink mt-6 mb-3">Progress history</h2>
          <div className="flex flex-col gap-2">
            {history.map((h) => (
              <div key={h.id} className="bg-surface border border-border2 rounded-xl p-3">
                <div className="text-xs text-dim">{prettyDate(h.date || "")}</div>
                <div className="text-sm text-ink">
                  pain {h.pain ?? "—"}{h.prev_pain != null ? ` (was ${h.prev_pain})` : ""} · → {h.to_stage_id == null ? "End" : (stages.find((s) => s.id === h.to_stage_id)?.label || "—")}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {saveOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-6 z-50" onClick={() => setSaveOpen(false)}>
          <div className="bg-surface border border-border2 rounded-2xl p-5 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-extrabold text-ink mb-1">Save as new protocol</h3>
            <p className="text-dim text-sm mb-3">Adds a copy of this patient's protocol to your library.</p>
            <input value={libName} onChange={(e) => setLibName(e.target.value)} placeholder="Protocol name"
              className="w-full px-3.5 py-3 rounded-xl bg-surfacealt border border-border2 text-ink placeholder-faint focus:border-brand focus:outline-none mb-3" />
            <div className="flex gap-3">
              <Button kind="secondary" onClick={() => setSaveOpen(false)} className="flex-1">Cancel</Button>
              <Button onClick={doSaveToLibrary} className="flex-1">Save</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
