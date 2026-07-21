import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Card, Button, StatusBadge } from "../ui/components";
import {
  getPatient, listSessions, listPayments, computeBilling, savePayment,
  deletePayment, deletePatient,
} from "../db/database";
import { prettyDate, prettyTime, todayISO } from "../lib/date";
import { formatMoney, parseMoney } from "../lib/money";
import type { Patient, Session, Payment, PaidState } from "../types";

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

  const load = useCallback(async () => {
    setP(await getPatient(pid));
    setSessions(await listSessions({ patientId: pid }));
    setPayments(await listPayments(pid));
    const b = await computeBilling(pid);
    setPaid(b.paid); setOutstanding(b.outstanding); setPaidMap(b.paidMap);
  }, [pid]);

  useEffect(() => { load(); }, [load]);

  async function recordPayment() {
    const amt = parseMoney(payAmt);
    if (amt <= 0) return;
    await savePayment({ patient_id: pid, amount: amt, date: todayISO() });
    setPayAmt(""); load();
  }
  async function onDeletePatient() {
    if (!confirm("Delete this patient and all their sessions and payments?")) return;
    await deletePatient(pid); nav("/patients");
  }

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
          <Button kind="danger" className="flex-1" onClick={onDeletePatient}>Delete</Button>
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
    </div>
  );
}
