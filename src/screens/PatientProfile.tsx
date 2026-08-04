import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Card, Button, StatusBadge } from "../ui/components";
import {
  getPatient, listSessions, listPayments, computeBilling, savePayment,
  deletePayment,
  listPatientProtocols, listProtocols, listStages, assignProtocol, deletePatientProtocol,
} from "../db/database";
import { prettyDate, prettyTime, todayISO } from "../lib/date";
import { formatMoney, parseMoney } from "../lib/money";
import type { Patient, Session, Payment, PaidState, PatientProtocol, Protocol, Stage } from "../types";

export default function PatientProfile() {
  const nav = useNavigate();
  const { id } = useParams();
  const pid = Number(id);
  const [p, setP] = useState<Patient | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paid, setPaid] = useState(0);
  const [outstanding, setOutstanding] = useState(0);
  const [paidMap, setPaidMap] = useState<Record<number, PaidState>>({});
  const [payAmt, setPayAmt] = useState("");
  const [pProtocols, setPProtocols] = useState<PatientProtocol[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [templates, setTemplates] = useState<Protocol[]>([]);
  const [startPick, setStartPick] = useState<{ protocolId: number; name: string; stages: Stage[] } | null>(null);

  const load = useCallback(async () => {
    setP(await getPatient(pid));
    setSessions(await listSessions({ patientId: pid }));
    setPayments(await listPayments(pid));
    const b = await computeBilling(pid);
    setPaid(b.paid); setOutstanding(b.outstanding); setPaidMap(b.paidMap);
    setPProtocols(await listPatientProtocols(pid));
  }, [pid]);

  const openAssign = async () => {
    const existing = await listPatientProtocols(pid);
    if (existing.some((x) => x.status === "active")) { alert("This patient already has an active protocol. End it first."); return; }
    setTemplates(await listProtocols());
    setAssignOpen(true);
  };
  const pickProtocol = async (protocolId: number) => {
    const proto = templates.find((t) => t.id === protocolId);
    const stages = await listStages(protocolId);
    setAssignOpen(false);
    if (stages.length === 0) { const ppid = await assignProtocol(pid, protocolId); nav(`/patient-protocol/${ppid}`); return; }
    setStartPick({ protocolId, name: proto?.name || "Protocol", stages });
  };
  const confirmStart = async (stageId: number) => {
    if (!startPick) return;
    const { protocolId } = startPick; setStartPick(null);
    const ppid = await assignProtocol(pid, protocolId, stageId);
    nav(`/patient-protocol/${ppid}`);
  };
  const removeProtocol = async (x: PatientProtocol) => {
    if (!confirm("Remove this assigned protocol and its history?")) return;
    await deletePatientProtocol(x.id!); load();
  };

  useEffect(() => { load(); }, [load]);

  async function recordPayment() {
    const amt = parseMoney(payAmt);
    if (amt <= 0) return;
    await savePayment({ patient_id: pid, amount: amt, date: todayISO() });
    setPayAmt(""); load();
  }
  const painPts = sessions
    .filter((s) => s.pain_score != null && s.status !== "cancelled")
    .slice().sort((a, b) => (a.date + (a.time || "") < b.date + (b.time || "") ? -1 : 1))
    .map((s) => ({ date: s.date, pain: s.pain_score as number }));

  if (!p) return null;
  return (
    <div className="p-8 max-w-3xl mx-auto">
      <button onClick={() => nav("/patients")} className="text-brand text-sm font-semibold mb-3">← Patients</button>

      <Card className="mb-4">
        <h1 className="text-xl font-extrabold text-ink">{p.name}</h1>
        <p className="text-dim text-sm mt-0.5">
          {p.condition || "—"}{p.age ? ` · ${p.age} yrs` : ""}
        </p>
        {p.phone && <p className="text-dim text-sm">{p.phone}</p>}
        {p.notes && <p className="text-faint text-sm mt-1">{p.notes}</p>}
        <div className="flex gap-2 mt-3 pt-3 border-t border-border2">
          <Button kind="secondary" className="flex-1" onClick={() => nav(`/patients/${pid}/edit`)}>Edit</Button>
        </div>
      </Card>

      <Card className="mb-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-dim">Outstanding</div>
            <div className={`text-2xl font-black ${outstanding > 0 ? "text-bad" : "text-ok"}`}>{formatMoney(outstanding)}</div>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold text-dim">Total paid</div>
            <div className="text-lg font-bold text-ink">{formatMoney(paid)}</div>
          </div>
        </div>
        <div className="flex gap-2 mt-3">
          <input value={payAmt} onChange={(e) => setPayAmt(e.target.value)} placeholder="Amount ₹" inputMode="numeric"
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-surfacealt border border-border2 text-ink placeholder-faint focus:border-brand focus:outline-none" />
          <Button onClick={recordPayment}>Record</Button>
        </div>
      </Card>

      {painPts.length >= 2 && (
        <Card className="mb-5">
          <div className="text-[11px] font-semibold text-dim mb-2">Pain trend (0–10)</div>
          <PainChart pts={painPts} />
        </Card>
      )}

      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-bold text-ink">Protocols</h2>
        <button onClick={openAssign} className="text-brand font-bold text-sm">+ Assign</button>
      </div>
      {pProtocols.length === 0 ? (
        <Card className="mb-6"><p className="text-faint text-sm">No protocols assigned. Tap “+ Assign” to start one.</p></Card>
      ) : (
        <div className="flex flex-col gap-2.5 mb-6">
          {pProtocols.map((x) => (
            <Card key={x.id} className="flex items-center gap-3">
              <button className="flex-1 text-left" onClick={() => nav(`/patient-protocol/${x.id}`)}>
                <div className="font-bold text-ink">{x.name || "Protocol"}</div>
                <div className="text-xs text-dim">{x.start_date ? `from ${prettyDate(x.start_date)}` : "assigned"}</div>
              </button>
              <span className={`text-xs font-bold capitalize ${x.status === "active" ? "text-brand" : "text-faint"}`}>{x.status}</span>
              <button onClick={() => removeProtocol(x)} className="text-bad text-xs font-semibold">Remove</button>
            </Card>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-bold text-ink">Sessions ({sessions.length})</h2>
        <button onClick={() => nav(`/patients/${pid}/session/new`)} className="text-brand font-bold text-sm">+ Add</button>
      </div>
      {sessions.length === 0 ? (
        <Card><p className="text-faint text-sm">No sessions yet.</p></Card>
      ) : (
        <div className="flex flex-col gap-2.5 mb-6">
          {sessions.map((s) => (
            <Card key={s.id} onClick={() => nav(`/session/${s.id}`)} className="flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-sm text-dim">{prettyDate(s.date)} · {prettyTime(s.time) || "—"}</div>
                <div className="font-bold text-ink truncate">{s.type || "Session"}</div>
              </div>
              {paidMap[s.id!] === "paid" && <span className="text-[11px] font-bold text-ok">Paid ✓</span>}
              {paidMap[s.id!] === "unpaid" && <span className="text-[11px] font-bold text-bad">Unpaid</span>}
              <StatusBadge status={s.status} />
            </Card>
          ))}
        </div>
      )}

      <h2 className="text-lg font-bold text-ink mb-3">Payments ({payments.length})</h2>
      {payments.length === 0 ? (
        <Card><p className="text-faint text-sm">No payments recorded yet.</p></Card>
      ) : (
        <div className="flex flex-col gap-2.5">
          {payments.map((pay) => (
            <Card key={pay.id} className="flex items-center justify-between !py-3">
              <div>
                <div className="font-black text-ok">{formatMoney(pay.amount)}</div>
                <div className="text-[11px] text-faint">{prettyDate(pay.date)}</div>
              </div>
              <button onClick={async () => { if (confirm("Delete this payment?")) { await deletePayment(pay.id!); load(); } }}
                className="text-bad text-xs font-semibold">Delete</button>
            </Card>
          ))}
        </div>
      )}

      {assignOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-6 z-50" onClick={() => setAssignOpen(false)}>
          <div className="bg-surface border border-border2 rounded-2xl p-5 w-full max-w-md max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-extrabold text-ink mb-3">Assign a protocol</h3>
            {templates.length === 0 ? (
              <p className="text-faint text-sm">No protocols yet. Create one in the Protocols section.</p>
            ) : templates.map((t) => (
              <button key={t.id} onClick={() => pickProtocol(t.id!)} className="w-full text-left py-3 border-b border-border2 last:border-0">
                <div className="font-semibold text-ink">{t.name}</div>
                {!!t.description && <div className="text-xs text-dim line-clamp-2">{t.description}</div>}
              </button>
            ))}
            <Button kind="secondary" onClick={() => setAssignOpen(false)} className="w-full mt-3">Cancel</Button>
          </div>
        </div>
      )}

      {startPick && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-6 z-50" onClick={() => setStartPick(null)}>
          <div className="bg-surface border border-border2 rounded-2xl p-5 w-full max-w-md max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-extrabold text-ink mb-1">Start stage</h3>
            <p className="text-dim text-sm mb-3">{startPick.name} — where should this patient begin?</p>
            {startPick.stages.map((s) => (
              <button key={s.id} onClick={() => confirmStart(s.id!)} className="w-full text-left py-3 border-b border-border2 last:border-0">
                <div className="font-semibold text-ink">{s.label}</div>
                {!!s.note && <div className="text-xs text-dim line-clamp-2">{s.note}</div>}
              </button>
            ))}
            <Button kind="secondary" onClick={() => setStartPick(null)} className="w-full mt-3">Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function PainChart({ pts }: { pts: { date: string; pain: number }[] }) {
  const W = 560, H = 130, padX = 26, padY = 14;
  const n = pts.length;
  const x = (i: number) => padX + (i * (W - padX * 2)) / Math.max(1, n - 1);
  const y = (v: number) => padY + ((10 - v) * (H - padY * 2)) / 10;
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.pain).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: 150 }}>
      {[0, 5, 10].map((g) => (
        <g key={g}>
          <line x1={padX} y1={y(g)} x2={W - padX} y2={y(g)} stroke="#242E3C" strokeWidth={1} />
          <text x={4} y={y(g) + 3} fontSize={9} fill="#5C6675">{g}</text>
        </g>
      ))}
      <path d={line} fill="none" stroke="#0EA5A4" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.pain)} r={3.5} fill="#0EA5A4" stroke="#0B0E14" strokeWidth={1.5} />
      ))}
    </svg>
  );
}
