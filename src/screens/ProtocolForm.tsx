import { useEffect, useState, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Card, Button, Field } from "../ui/components";
import {
  getProtocol, saveProtocol, deleteProtocol, listStages, saveStage,
} from "../db/database";
import type { Protocol, Stage } from "../types";

export default function ProtocolForm() {
  const nav = useNavigate();
  const { id } = useParams();
  const [pid, setPid] = useState<number | undefined>(id ? Number(id) : undefined);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [startStageId, setStartStageId] = useState<number | null>(null);
  const [stages, setStages] = useState<Stage[]>([]);
  const [newStage, setNewStage] = useState("");

  const load = useCallback(async () => {
    if (!pid) return;
    const p = await getProtocol(pid);
    if (p) { setName(p.name || ""); setDescription(p.description || ""); setStartStageId(p.start_stage_id ?? null); }
    setStages(await listStages(pid));
  }, [pid]);

  useEffect(() => { load(); }, [load]);

  const saveHeader = async (): Promise<number | null> => {
    if (!name.trim()) { alert("Please name the protocol."); return null; }
    const savedId = await saveProtocol({ id: pid, name: name.trim(), description, start_stage_id: startStageId });
    if (!pid) setPid(savedId);
    return savedId;
  };
  const onSaveHeader = async () => { if (await saveHeader()) alert("Saved. Now add stages below."); };

  const addStage = async () => {
    const id2 = pid ?? (await saveHeader());
    if (!id2 || !newStage.trim()) return;
    const sid = await saveStage({ protocol_id: id2, label: newStage.trim(), position: stages.length });
    setNewStage("");
    if (!startStageId) { setStartStageId(sid); await saveProtocol({ id: id2, name: name.trim(), description, start_stage_id: sid }); }
    load();
  };

  const onDelete = async () => {
    if (!pid) { nav("/protocols"); return; }
    if (!confirm("Delete the whole protocol?")) return;
    await deleteProtocol(pid);
    nav("/protocols");
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="text-2xl font-extrabold text-ink mb-5">{pid ? "Edit protocol" : "New protocol"}</h1>
      <Field label="Protocol name *" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lower back pain – rehab" />
      <Field label="Description (optional)" textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this protocol is for…" />
      <div className="flex gap-3 mb-6">
        <Button kind="secondary" onClick={onSaveHeader}>Save details</Button>
        {pid && <Button kind="secondary" onClick={() => nav(`/protocols/${pid}/map`)}>View flow map</Button>}
      </div>

      <h2 className="text-lg font-extrabold text-ink mb-3">Stages</h2>
      {!pid ? (
        <Card><p className="text-faint text-sm">Save the protocol first, then add stages.</p></Card>
      ) : stages.length === 0 ? (
        <Card><p className="text-faint text-sm">No stages yet. Add the first one below.</p></Card>
      ) : (
        <div className="flex flex-col gap-2 mb-4">
          {stages.map((s) => (
            <Card key={s.id} onClick={() => nav(`/protocols/${pid}/stages/${s.id}`)} className="flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="font-bold text-ink flex items-center gap-2">
                  {s.label}
                  {startStageId === s.id && <span className="text-[10px] font-black text-brand bg-brand/15 px-2 py-0.5 rounded-full">START</span>}
                </div>
                {!!s.note && <div className="text-sm text-dim truncate">{s.note}</div>}
              </div>
              <span className="text-brand text-sm font-semibold">Edit ›</span>
            </Card>
          ))}
        </div>
      )}

      {pid && (
        <div className="flex gap-2 mb-6">
          <input value={newStage} onChange={(e) => setNewStage(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") addStage(); }}
            placeholder="New stage label (e.g. Stabilisation)"
            className="flex-1 px-3.5 py-3 rounded-xl bg-surfacealt border border-border2 text-ink placeholder-faint focus:border-brand focus:outline-none" />
          <Button onClick={addStage}>Add stage</Button>
        </div>
      )}

      <Button kind="danger" onClick={onDelete} className="w-full">Delete protocol</Button>
    </div>
  );
}
