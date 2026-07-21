import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  collectedInMonth, totalDues, totalCollected, recentPayments, duesList,
} from "../db/database";
import type { PaymentRow } from "../db/database";
import { todayISO, monthKey, prettyDate } from "../lib/date";
import { formatMoney } from "../lib/money";

export default function Payments() {
  const nav = useNavigate();
  const [collected, setCollected] = useState(0);
  const [dues, setDues] = useState(0);
  const [total, setTotal] = useState(0);
  const [tab, setTab] = useState<"received" | "dues">("received");
  const [received, setReceived] = useState<PaymentRow[]>([]);
  const [owing, setOwing] = useState<{ patient_id: number; name: string; outstanding: number }[]>([]);

  useEffect(() => {
    const iso = todayISO();
    collectedInMonth(monthKey(iso)).then(setCollected);
    totalDues().then(setDues);
    totalCollected().then(setTotal);
    recentPayments().then(setReceived);
    duesList().then(setOwing);
  }, []);

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <h1 className="text-2xl font-extrabold text-ink mb-5">Payments</h1>

      <div className="grid grid-cols-3 gap-4 mb-6">
        <Metric label="Collected this month" value={collected} tint="text-ok" soft="bg-ok/10" border="border-ok/20" />
        <Metric label="Outstanding dues" value={dues} tint="text-bad" soft="bg-bad/10" border="border-bad/20" />
        <Metric label="Total collected" value={total} tint="text-brand" soft="bg-brand/10" border="border-brand/20" />
      </div>

      <div className="flex gap-2 mb-4">
        <Tab active={tab === "received"} onClick={() => setTab("received")} label={`Received (${received.length})`} />
        <Tab active={tab === "dues"} onClick={() => setTab("dues")} label={`Dues (${owing.length})`} />
      </div>

      {tab === "received" ? (
        received.length === 0 ? <Empty text="No payments recorded yet." /> : (
          <div className="flex flex-col gap-2.5">
            {received.map((p) => (
              <div key={p.id} onClick={() => nav(`/patients/${p.patient_id}`)}
                className="flex items-center justify-between bg-surface border border-border2 rounded-2xl p-4 cursor-pointer hover:border-brand/40 transition">
                <div>
                  <div className="font-bold text-ink">{p.patient_name}</div>
                  <div className="text-xs text-faint">{prettyDate(p.date)}{p.note ? ` · ${p.note}` : ""}</div>
                </div>
                <div className="font-black text-ok">{formatMoney(p.amount)}</div>
              </div>
            ))}
          </div>
        )
      ) : (
        owing.length === 0 ? <Empty text="No outstanding dues. All clear!" /> : (
          <div className="flex flex-col gap-2.5">
            {owing.map((o) => (
              <div key={o.patient_id} onClick={() => nav(`/patients/${o.patient_id}`)}
                className="flex items-center justify-between bg-surface border border-border2 rounded-2xl p-4 cursor-pointer hover:border-brand/40 transition">
                <div className="font-bold text-ink">{o.name}</div>
                <div className="font-black text-bad">{formatMoney(o.outstanding)}</div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

function Metric({ label, value, tint, soft, border }:
  { label: string; value: number; tint: string; soft: string; border: string }) {
  return (
    <div className={`${soft} border ${border} rounded-2xl p-5`}>
      <div className="text-xs font-semibold text-dim">{label}</div>
      <div className={`text-2xl font-black ${tint} mt-1`}>{formatMoney(value)}</div>
    </div>
  );
}
function Tab({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button onClick={onClick}
      className={`px-4 py-2 rounded-xl text-sm font-bold transition ${active ? "bg-brand text-white" : "bg-surfacealt text-dim hover:text-ink"}`}>
      {label}
    </button>
  );
}
function Empty({ text }: { text: string }) {
  return <div className="bg-surface border border-border2 rounded-2xl p-5 text-faint text-sm">{text}</div>;
}
