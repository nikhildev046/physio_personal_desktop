import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, Button, Avatar } from "../ui/components";
import { listPatients } from "../db/database";
import type { Patient } from "../types";

export default function Patients() {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [patients, setPatients] = useState<Patient[]>([]);

  useEffect(() => { listPatients(q).then(setPatients); }, [q]);

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-2xl font-extrabold text-ink">Patients</h1>
        <Button onClick={() => nav("/patients/new")}>+ New patient</Button>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patients…"
        className="w-full px-4 py-3 rounded-xl bg-surfacealt border border-border2 text-ink placeholder-faint focus:border-brand focus:outline-none mb-5" />
      {patients.length === 0 ? (
        <Card><p className="text-faint text-sm">No patients yet. Add your first one.</p></Card>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {patients.map((p) => (
            <Card key={p.id} onClick={() => nav(`/patients/${p.id}`)} className="flex items-center gap-3">
              <Avatar name={p.name} />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-ink truncate">{p.name}</div>
                <div className="text-sm text-dim truncate">{p.condition || "—"}</div>
              </div>
              <div className="text-right">
                <div className="text-lg font-black text-brand">{p.session_count ?? 0}</div>
                <div className="text-[11px] text-faint">{p.session_count === 1 ? "visit" : "visits"}</div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
