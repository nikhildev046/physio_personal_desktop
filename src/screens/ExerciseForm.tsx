import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Field } from "../ui/components";
import { getExercise, saveExercise, deleteExercise } from "../db/database";

export default function ExerciseForm() {
  const nav = useNavigate();
  const { id } = useParams();
  const editId = id ? Number(id) : undefined;
  const [name, setName] = useState("");
  const [region, setRegion] = useState("");
  const [details, setDetails] = useState("");
  const [links, setLinks] = useState("");

  useEffect(() => {
    if (!editId) return;
    getExercise(editId).then((e) => {
      if (!e) return;
      setName(e.name || ""); setRegion(e.region || "");
      setDetails(e.details || ""); setLinks(e.links || "");
    });
  }, [editId]);

  const onSave = async () => {
    if (!name.trim()) { alert("Please enter an exercise name."); return; }
    await saveExercise({ id: editId, name: name.trim(), region: region.trim(), details, links });
    nav("/exercises");
  };
  const onDelete = async () => {
    if (!editId) return;
    if (!confirm("Delete this exercise?")) return;
    await deleteExercise(editId);
    nav("/exercises");
  };

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <h1 className="text-2xl font-extrabold text-ink mb-5">{editId ? "Edit exercise" : "New exercise"}</h1>
      <Field label="Name *" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Glute bridge" />
      <Field label="Region / area" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="e.g. Hip / Glute" />
      <Field label="Details (optional)" textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Cues, precautions…" />
      <Field label="Video / image links (one per line)" textarea value={links} onChange={(e) => setLinks(e.target.value)} placeholder="https://youtu.be/…" />
      <div className="flex gap-3 mt-2">
        <Button onClick={onSave} className="flex-1">Save</Button>
        <Button kind="secondary" onClick={() => nav("/exercises")} className="flex-1">Cancel</Button>
      </div>
      {editId && <Button kind="danger" onClick={onDelete} className="w-full mt-3">Delete exercise</Button>}
    </div>
  );
}
