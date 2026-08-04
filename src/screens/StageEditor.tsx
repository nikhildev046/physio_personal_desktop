import { useEffect, useState, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Card, Button, Field } from "../ui/components";
import {
  getStage, saveStage, listStages, getProtocol, saveProtocol,
  listStageExercises, saveStageExercise, deleteStageExercise,
  listBranches, saveBranch, deleteBranch, listExercises, listFindings, saveFinding,
} from "../db/database";
import type { Stage, StageExercise, Branch, Exercise, Protocol, Finding } from "../types";

const splitFindings = (s?: string) => (s || "").split(",").map((x) => x.trim()).filter(Boolean);
function dosage(se: StageExercise): string {
  const p: string[] = [];
  if (se.sets || se.reps) p.push(`${se.sets || "?"}×${se.reps || "?"}`);
  if (se.weight) p.push(se.weight);
  if (se.hold) p.push(`hold ${se.hold}`);
  if (se.rest) p.push(`rest ${se.rest}`);
  return p.join(" · ");
}

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-6 z-50" onClick={onClose}>
      <div className="bg-surface border border-border2 rounded-2xl p-5 w-full max-w-lg max-h-[86vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
function Chip({ label, active, onClick }: { label: string; active?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition ${active ? "bg-brand/15 text-brand border-brand" : "bg-surfacealt text-dim border-border2 hover:text-ink"}`}>
      {label}
    </button>
  );
}

export default function StageEditor() {
  const nav = useNavigate();
  const { pid, sid } = useParams();
  const protocolId = Number(pid);
  const stageId = Number(sid);

  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [stageFindings, setStageFindings] = useState<string[]>([]);
  const [exs, setExs] = useState<StageExercise[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);
  const [protocol, setProtocol] = useState<Protocol | null>(null);
  const [catalog, setCatalog] = useState<Finding[]>([]);
  const [newFinding, setNewFinding] = useState("");

  const [pickerOpen, setPickerOpen] = useState(false);
  const [library, setLibrary] = useState<Exercise[]>([]);
  const [dose, setDose] = useState<StageExercise | null>(null);
  const [branch, setBranch] = useState<Branch | null>(null);

  const load = useCallback(async () => {
    const st = await getStage(stageId);
    if (st) { setLabel(st.label || ""); setNote(st.note || ""); setStageFindings(splitFindings(st.findings)); }
    setExs(await listStageExercises(stageId));
    setBranches(await listBranches(stageId));
    setStages(await listStages(protocolId));
    setProtocol(await getProtocol(protocolId));
    setCatalog(await listFindings());
  }, [stageId, protocolId]);
  useEffect(() => { load(); }, [load]);

  const persist = async (findings: string[]) =>
    saveStage({ id: stageId, protocol_id: protocolId, label: label.trim() || "Stage", note, findings: findings.join(", ") });
  const saveHeader = async () => { await persist(stageFindings); alert("Saved"); };

  const addStageFinding = async (nRaw: string) => {
    const n = nRaw.trim(); if (!n || stageFindings.includes(n)) { setNewFinding(""); return; }
    const next = [...stageFindings, n];
    setStageFindings(next); setNewFinding("");
    await saveFinding(n); setCatalog(await listFindings()); await persist(next);
  };
  const removeStageFinding = async (n: string) => { const next = stageFindings.filter((x) => x !== n); setStageFindings(next); await persist(next); };

  const openPicker = async () => { setLibrary(await listExercises("")); setPickerOpen(true); };
  const pickExercise = (e: Exercise) => {
    setPickerOpen(false);
    setDose({ stage_id: stageId, exercise_id: e.id ?? null, name: e.name, sets: "3", reps: "10", weight: "", hold: "", rest: "", note: "" });
  };
  const saveDose = async () => { if (!dose) return; await saveStageExercise({ ...dose, position: dose.id ? dose.position : exs.length }); setDose(null); load(); };
  const removeEx = async (se: StageExercise) => { await deleteStageExercise(se.id!); load(); };

  const newBranch = () => setBranch({ stage_id: stageId, label: "", cond_type: "none", cond_value: null, finding: null, target_stage_id: null });
  const saveBranchNow = async () => {
    if (!branch) return;
    if (!branch.label.trim()) { alert("Give the branch a label."); return; }
    await saveBranch({ ...branch, position: branch.id ? branch.position : branches.length });
    setBranch(null); load();
  };
  const removeBranch = async (b: Branch) => { await deleteBranch(b.id!); load(); };

  const isStart = protocol?.start_stage_id === stageId;
  const setStart = async () => { await persist(stageFindings); await saveProtocol({ id: protocolId, name: protocol?.name || "Protocol", description: protocol?.description, start_stage_id: stageId }); load(); };
  const stageLabelOf = (id?: number | null) => (id == null ? "End" : stages.find((s) => s.id === id)?.label || "—");

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <button onClick={() => nav(`/protocols/${protocolId}`)} className="text-brand text-sm font-semibold mb-4">‹ Back to protocol</button>
      <h1 className="text-2xl font-extrabold text-ink mb-5">Edit stage</h1>

      <Field label="Stage label *" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Stabilisation" />
      <Field label="Note (optional)" textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Aim of this stage…" />
      <div className="flex gap-3 mb-7">
        <Button kind="secondary" onClick={saveHeader}>Save stage</Button>
        {isStart ? <span className="px-4 py-3 rounded-xl bg-brand/15 text-brand font-bold text-sm">Start stage</span>
          : <Button onClick={setStart}>Set as start</Button>}
      </div>

      {/* Exercises */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-extrabold text-ink">Exercises</h2>
        <button onClick={openPicker} className="text-brand text-sm font-bold">+ Add</button>
      </div>
      {exs.length === 0 ? <p className="text-faint text-sm mb-5">No exercises yet.</p> : (
        <div className="flex flex-col gap-2 mb-5">
          {exs.map((se) => (
            <div key={se.id} className="flex items-center gap-3 bg-surface border border-border2 rounded-xl p-3">
              <button className="flex-1 text-left" onClick={() => setDose(se)}>
                <div className="font-bold text-ink">{se.name}</div>
                <div className="text-sm text-dim">{dosage(se) || "Set dosage"}</div>
                {!!se.note && <div className="text-xs text-faint">{se.note}</div>}
              </button>
              <button onClick={() => removeEx(se)} className="text-bad font-bold px-2">✕</button>
            </div>
          ))}
        </div>
      )}

      {/* Assessment findings */}
      <h2 className="text-lg font-extrabold text-ink mb-1">Assessment findings</h2>
      <p className="text-faint text-xs mb-3">What you check at this stage. Branches are recommended from these.</p>
      <div className="flex flex-wrap gap-2 mb-2">
        {stageFindings.length === 0 && <span className="text-faint text-sm italic">None yet — add below.</span>}
        {stageFindings.map((f) => (
          <button key={f} onClick={() => removeStageFinding(f)}
            className="px-3 py-1.5 rounded-full text-sm font-semibold bg-brand/15 text-brand border border-brand">🔎 {f} ✕</button>
        ))}
      </div>
      {catalog.some((c) => !stageFindings.includes(c.name)) && (
        <div className="flex flex-wrap gap-2 mb-2">
          {catalog.filter((c) => !stageFindings.includes(c.name)).map((c) => (
            <button key={c.id} onClick={() => addStageFinding(c.name)}
              className="px-3 py-1 rounded-full text-xs font-semibold bg-surfacealt text-dim border border-border2 hover:text-ink">+ {c.name}</button>
          ))}
        </div>
      )}
      <div className="flex gap-2 mb-7">
        <input value={newFinding} onChange={(e) => setNewFinding(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") addStageFinding(newFinding); }}
          placeholder="Add a finding (e.g. Glute weak)…"
          className="flex-1 px-3.5 py-2.5 rounded-xl bg-surfacealt border border-border2 text-ink placeholder-faint focus:border-brand focus:outline-none" />
        <Button kind="secondary" onClick={() => addStageFinding(newFinding)}>Add</Button>
      </div>

      {/* Branches */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-extrabold text-ink">Branches</h2>
        <button onClick={newBranch} className="text-brand text-sm font-bold">+ Add branch</button>
      </div>
      {branches.length === 0 ? <p className="text-faint text-sm">No branches. Add outcomes like “Glute weak → strength”.</p> : (
        <div className="flex flex-col gap-2">
          {branches.map((b) => (
            <div key={b.id} className="flex items-center gap-3 bg-surface border border-border2 rounded-xl p-3">
              <button className="flex-1 text-left" onClick={() => setBranch(b)}>
                <div className="font-bold text-ink">{b.label}</div>
                <div className="text-sm text-dim">{b.finding ? `🔎 ${b.finding}` : "✋ manual"} → {stageLabelOf(b.target_stage_id)}</div>
              </button>
              <button onClick={() => removeBranch(b)} className="text-bad font-bold px-2">✕</button>
            </div>
          ))}
        </div>
      )}

      {/* Exercise picker modal */}
      {pickerOpen && (
        <Modal onClose={() => setPickerOpen(false)}>
          <h3 className="text-lg font-extrabold text-ink mb-3">Pick an exercise</h3>
          {library.length === 0 ? <p className="text-faint text-sm">No exercises. Add some in the library first.</p> : (
            <div className="flex flex-col">
              {library.map((e) => (
                <button key={e.id} onClick={() => pickExercise(e)} className="text-left py-3 border-b border-border2 last:border-0">
                  <div className="font-semibold text-ink">{e.name}</div>
                  {!!e.region && <div className="text-xs text-dim">{e.region}</div>}
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}

      {/* Dosage modal */}
      {dose && (
        <Modal onClose={() => setDose(null)}>
          <h3 className="text-lg font-extrabold text-ink mb-3">{dose.name}</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Sets" value={dose.sets || ""} onChange={(e) => setDose({ ...dose, sets: e.target.value })} />
            <Field label="Reps" value={dose.reps || ""} onChange={(e) => setDose({ ...dose, reps: e.target.value })} />
            <Field label="Weight" value={dose.weight || ""} onChange={(e) => setDose({ ...dose, weight: e.target.value })} />
            <Field label="Hold" value={dose.hold || ""} onChange={(e) => setDose({ ...dose, hold: e.target.value })} />
            <Field label="Rest" value={dose.rest || ""} onChange={(e) => setDose({ ...dose, rest: e.target.value })} />
          </div>
          <Field label="Note" value={dose.note || ""} onChange={(e) => setDose({ ...dose, note: e.target.value })} placeholder="Cue…" />
          <div className="flex gap-3">
            <Button kind="secondary" onClick={() => setDose(null)} className="flex-1">Cancel</Button>
            <Button onClick={saveDose} className="flex-1">Save</Button>
          </div>
        </Modal>
      )}

      {/* Branch modal */}
      {branch && (
        <Modal onClose={() => setBranch(null)}>
          <h3 className="text-lg font-extrabold text-ink mb-3">Branch</h3>
          <Field label="Label *" value={branch.label} onChange={(e) => setBranch({ ...branch, label: e.target.value })} placeholder="e.g. Glute weak → strength" />
          <div className="mb-4">
            <div className="text-sm font-semibold text-dim mb-2">Recommend when finding:</div>
            {stageFindings.length === 0 ? <p className="text-faint text-xs">Add findings to this stage first, then pick one here.</p> : (
              <div className="flex flex-wrap gap-2">
                <Chip label="Any / manual" active={!branch.finding} onClick={() => setBranch({ ...branch, finding: null })} />
                {stageFindings.map((f) => (
                  <Chip key={f} label={f} active={branch.finding === f} onClick={() => setBranch({ ...branch, finding: branch.finding === f ? null : f })} />
                ))}
              </div>
            )}
          </div>
          <div className="mb-4">
            <div className="text-sm font-semibold text-dim mb-2">Go to:</div>
            <div className="flex flex-wrap gap-2">
              {stages.map((s) => (
                <Chip key={s.id} label={s.label} active={branch.target_stage_id === s.id} onClick={() => setBranch({ ...branch, target_stage_id: s.id! })} />
              ))}
              <Chip label="End" active={branch.target_stage_id == null} onClick={() => setBranch({ ...branch, target_stage_id: null })} />
            </div>
          </div>
          <div className="flex gap-3">
            <Button kind="secondary" onClick={() => setBranch(null)} className="flex-1">Cancel</Button>
            <Button onClick={saveBranchNow} className="flex-1">Save branch</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
