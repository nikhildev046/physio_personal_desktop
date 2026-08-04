import { useCallback, useEffect, useState } from "react";
import { Card, Button, Field } from "../ui/components";
import {
  getSetting, setSetting, listTemplates, saveTemplate, deleteTemplate,
  updateConsultFee, findTemplateByName,
} from "../db/database";
import { formatMoney, parseMoney } from "../lib/money";
import { exportBackup, importBackup } from "../lib/backup";
import type { Template } from "../types";

export default function Settings() {
  const [fee, setFee] = useState("");
  const [feeSaved, setFeeSaved] = useState(false);
  const [clinicName, setClinicName] = useState("");
  const [therapistName, setTherapistName] = useState("");
  const [packages, setPackages] = useState<Template[]>([]);
  const [monthlies, setMonthlies] = useState<Template[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setFee((await getSetting("default_consult_fee")) || "500");
    setClinicName((await getSetting("clinic_name")) || "");
    setTherapistName((await getSetting("therapist_name")) || "");
    setPackages(await listTemplates("package"));
    setMonthlies(await listTemplates("monthly"));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function saveFee() {
    const amt = parseMoney(fee);
    if (!(amt > 0)) { alert("Consultation fee must be greater than 0."); return; }
    if (!confirm(`Update consultation fee to ${formatMoney(amt)}? New sessions will use this. Past sessions keep their current fee and are not affected.`)) return;
    await updateConsultFee(amt);
    setFeeSaved(true); setTimeout(() => setFeeSaved(false), 1500);
  }

  async function onExport() {
    setBusy(true); setMsg("");
    try {
      const p = await exportBackup();
      setMsg(p ? `Backup saved to ${p}` : "Export cancelled.");
    } catch (e: any) { setMsg(`Export failed: ${e?.message || e}`); }
    finally { setBusy(false); }
  }
  async function onImport() {
    if (!confirm("Importing replaces ALL current data with the backup contents. Continue?")) return;
    setBusy(true); setMsg("");
    try {
      const r = await importBackup();
      if (r) { setMsg(`Imported ${r.patients} patients and ${r.sessions} sessions.`); load(); }
      else setMsg("Import cancelled.");
    } catch (e: any) { setMsg(`Import failed: ${e?.message || e}`); }
    finally { setBusy(false); }
  }

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <h1 className="text-2xl font-extrabold text-ink mb-6">Settings</h1>

      {/* Clinic details (branding for PDFs) */}
      <Card className="mb-5">
        <h2 className="font-bold text-ink mb-1">Clinic details</h2>
        <p className="text-dim text-sm mb-3">Shown on the Exercise Program &amp; Session Summary PDFs.</p>
        <Field label="Clinic name" value={clinicName}
          onChange={(e) => { setClinicName(e.target.value); setSetting("clinic_name", e.target.value.trim()); }}
          placeholder="e.g. Sunrise Physiotherapy" />
        <Field label="Therapist name (optional)" value={therapistName}
          onChange={(e) => { setTherapistName(e.target.value); setSetting("therapist_name", e.target.value.trim()); }}
          placeholder="e.g. Dr. A. Sharma (PT)" />
      </Card>

      {/* Consultation fee */}
      <Card className="mb-5">
        <h2 className="font-bold text-ink mb-1">Consultation fee</h2>
        <p className="text-dim text-sm mb-3">Default charge for a standalone session.</p>
        <div className="flex gap-2 items-end">
          <div className="flex-1"><Field label="Fee ₹" value={fee} onChange={(e) => setFee(e.target.value)} inputMode="numeric" /></div>
          <Button onClick={saveFee} className="mb-4">{feeSaved ? "Saved ✓" : "Save"}</Button>
        </div>
      </Card>

      <TemplateSection title="Session packages" type="package" hasSessions
        items={packages} reload={load} />
      <TemplateSection title="Monthly plans" type="monthly"
        items={monthlies} reload={load} />

      {/* Backup */}
      <Card className="mb-5">
        <h2 className="font-bold text-ink mb-1">Backup</h2>
        <p className="text-dim text-sm mb-3">
          Export a <span className="text-ink">.zip</span> backup, or import one to restore.
          Compatible with the PhysioApp mobile app — move data between phone and desktop.
        </p>
        <div className="flex gap-2">
          <Button onClick={onExport} disabled={busy}>Export backup (.zip)</Button>
          <Button kind="secondary" onClick={onImport} disabled={busy}>Import backup</Button>
        </div>
        {msg && <p className="text-dim text-sm mt-3 break-words">{msg}</p>}
      </Card>
    </div>
  );
}

function TemplateSection({ title, type, hasSessions, items, reload }:
  { title: string; type: "package" | "monthly"; hasSessions?: boolean; items: Template[]; reload: () => void }) {
  const [name, setName] = useState("");
  const [sessions, setSessions] = useState("");
  const [amount, setAmount] = useState("");
  const [adding, setAdding] = useState(false);

  async function add() {
    const label = type === "package" ? "package" : "monthly plan";
    if (!name.trim()) { alert(`Give this ${label} a name.`); return; }
    if (!(parseMoney(amount) > 0)) { alert("Amount must be greater than 0."); return; }
    if (hasSessions && !(parseInt(sessions, 10) > 0)) { alert("Enter the number of sessions in the package."); return; }
    const dup = await findTemplateByName(type, name);
    if (dup) { alert(`A ${label} named "${dup.name}" already exists.`); return; }
    if (!confirm(`Add ${name.trim()} (${formatMoney(parseMoney(amount))})?`)) return;
    await saveTemplate({
      type, name: name.trim(), amount: parseMoney(amount),
      sessions_total: hasSessions ? parseInt(sessions, 10) : null,
    });
    setName(""); setSessions(""); setAmount(""); setAdding(false); reload();
  }

  return (
    <Card className="mb-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-bold text-ink">{title}</h2>
        <button onClick={() => setAdding((v) => !v)} className="text-brand font-bold text-sm">
          {adding ? "Close" : "+ Add"}
        </button>
      </div>

      {items.length === 0 && !adding && <p className="text-faint text-sm">None yet.</p>}

      <div className="flex flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className="flex items-center justify-between bg-surfacealt border border-border2 rounded-xl px-3.5 py-2.5">
            <div>
              <div className="font-semibold text-ink text-sm">{t.name}</div>
              <div className="text-xs text-dim">
                {hasSessions ? `${t.sessions_total} sessions · ` : ""}{formatMoney(t.amount)}{type === "monthly" ? " / month" : ""}
              </div>
            </div>
            <button onClick={async () => { if (confirm(`Delete "${t.name}"?`)) { await deleteTemplate(t.id!); reload(); } }}
              className="text-bad text-xs font-semibold">Delete</button>
          </div>
        ))}
      </div>

      {adding && (
        <div className="mt-3 pt-3 border-t border-border2">
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)}
            placeholder={type === "package" ? "e.g. 10-session package" : "e.g. Monthly standard"} />
          <div className={hasSessions ? "grid grid-cols-2 gap-3" : ""}>
            {hasSessions && (
              <Field label="Number of sessions" value={sessions} onChange={(e) => setSessions(e.target.value)} inputMode="numeric" placeholder="10" />
            )}
            <Field label={type === "monthly" ? "Monthly fee ₹" : "Package price ₹"} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" placeholder="e.g. 5000" />
          </div>
          <Button onClick={add}>Add {type === "package" ? "package" : "plan"}</Button>
        </div>
      )}
    </Card>
  );
}
