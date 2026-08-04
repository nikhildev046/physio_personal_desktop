import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Field } from "../ui/components";
import { getPatient, savePatient, findPatientByPhone } from "../db/database";

export default function PatientForm() {
  const nav = useNavigate();
  const { id } = useParams();
  const editId = id ? Number(id) : undefined;
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [phone, setPhone] = useState("");
  const [condition, setCondition] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (editId) getPatient(editId).then((p) => {
      if (!p) return;
      setName(p.name || ""); setAge(p.age ? String(p.age) : "");
      setPhone(p.phone || ""); setCondition(p.condition || ""); setNotes(p.notes || "");
    });
  }, [editId]);

  async function onSave() {
    setError("");
    if (!name.trim()) return setError("Name is required.");
    const ageNum = parseInt(age, 10);
    if (!(ageNum >= 1 && ageNum <= 120)) return setError("Please enter an age between 1 and 120.");
    if (phone.replace(/\D/g, "").length < 10) return setError("A valid phone number is required.");
    const dup = await findPatientByPhone(phone, editId);
    if (dup) return setError(`This phone number is already saved for ${dup.name}. Each patient must have a unique phone number.`);
    if (!confirm(editId ? `Save changes to ${name.trim()}?` : `Add ${name.trim()} (age ${ageNum})?`)) return;
    await savePatient({ id: editId, name: name.trim(), age: ageNum, phone: phone.trim(), condition, notes });
    nav(-1);
  }

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <button onClick={() => nav(-1)} className="text-brand text-sm font-semibold mb-3">← Back</button>
      <h1 className="text-2xl font-extrabold text-ink mb-5">{editId ? "Edit patient" : "New patient"}</h1>
      <Field label="Full name *" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Priya Sharma" />
      <Field label="Age *" value={age} onChange={(e) => setAge(e.target.value.replace(/[^\d]/g, "").slice(0, 3))} placeholder="e.g. 34" inputMode="numeric" />
      <Field label="Phone *" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. +91 90000 00000" />
      <Field label="Condition / diagnosis" value={condition} onChange={(e) => setCondition(e.target.value)} placeholder="e.g. Lower back pain" />
      <Field label="Notes" textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="History, precautions…" />
      {error && <p className="text-bad text-sm mb-3">{error}</p>}
      <div className="flex gap-3">
        <Button className="flex-1" onClick={onSave}>Save patient</Button>
        <Button kind="secondary" onClick={() => nav(-1)}>Cancel</Button>
      </div>
    </div>
  );
}
