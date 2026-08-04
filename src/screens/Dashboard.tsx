import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, StatusBadge, Avatar } from "../ui/components";
import {
  dashboardStats, listSessions, collectedInMonth, totalDues,
  monthlyRevenue, sessionsPerDay, statusBreakdown, activeProtocolCount, duesList,
} from "../db/database";
import { todayISO, monthKey, prettyDate, prettyTime } from "../lib/date";
import { formatMoney } from "../lib/money";
import type { Session, Stats } from "../types";

const C = { brand: "#0EA5A4", ok: "#22C55E", warn: "#FBBF24", bad: "#FB7185", violet: "#8B5CF6", dim: "#94A0B2", faint: "#5C6675", grid: "#242E3C" };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function Dashboard() {
  const nav = useNavigate();
  const [stats, setStats] = useState<Stats>({ patients: 0, today: 0, upcoming: 0 });
  const [today, setToday] = useState<Session[]>([]);
  const [collected, setCollected] = useState(0);
  const [dues, setDues] = useState(0);
  const [revenue, setRevenue] = useState<{ label: string; amount: number }[]>([]);
  const [perDay, setPerDay] = useState<{ label: string; count: number }[]>([]);
  const [status, setStatus] = useState({ done: 0, scheduled: 0, cancelled: 0 });
  const [activeProto, setActiveProto] = useState(0);
  const [topDues, setTopDues] = useState<{ patient_id: number; name: string; outstanding: number }[]>([]);

  useEffect(() => {
    const iso = todayISO();
    dashboardStats(iso).then(setStats);
    listSessions({ date: iso }).then(setToday);
    collectedInMonth(monthKey(iso)).then(setCollected);
    totalDues().then(setDues);
    monthlyRevenue(6).then(setRevenue);
    sessionsPerDay(14).then(setPerDay);
    statusBreakdown().then(setStatus);
    activeProtocolCount().then(setActiveProto);
    duesList().then((d) => setTopDues(d.slice(0, 5)));
  }, []);

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">{greeting()}</h1>
          <p className="text-dim">{prettyDate(todayISO())}</p>
        </div>
        <Button onClick={() => nav("/patients/new")}>+ New patient</Button>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-4 gap-4 mb-4">
        <Kpi value={stats.today} label="Sessions today" color={C.brand} icon={ICON.calendar} />
        <Kpi value={stats.patients} label="Patients" color={C.violet} icon={ICON.users} onClick={() => nav("/patients")} />
        <Kpi value={stats.upcoming} label="Upcoming" color={C.warn} icon={ICON.clock} />
        <Kpi value={activeProto} label="Active protocols" color={C.ok} icon={ICON.activity} />
      </div>

      <div className="grid grid-cols-2 gap-4 mb-6">
        <MoneyCard label="Collected this month" value={formatMoney(collected)} color={C.ok} icon={ICON.wallet} />
        <MoneyCard label="Outstanding dues" value={formatMoney(dues)} color={C.bad} icon={ICON.alert} />
      </div>

      {/* Charts row 1 */}
      <div className="grid grid-cols-3 gap-4 mb-4">
        <Panel title="Revenue · last 6 months" className="col-span-2">
          <BarChart data={revenue.map((r) => ({ label: r.label, value: r.amount }))} color={C.brand} money />
        </Panel>
        <Panel title="Session status">
          <Donut segments={[
            { label: "Done", value: status.done, color: C.ok },
            { label: "Scheduled", value: status.scheduled, color: C.brand },
            { label: "Cancelled", value: status.cancelled, color: C.bad },
          ]} />
        </Panel>
      </div>

      {/* Charts row 2 */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        <Panel title="Sessions · last 14 days" className="col-span-2">
          <AreaChart data={perDay.map((d) => ({ label: d.label, value: d.count }))} color={C.brand} />
        </Panel>
        <Panel title="Top outstanding">
          {topDues.length === 0 ? <p className="text-faint text-sm">Nothing outstanding 🎉</p> : (
            <div className="flex flex-col gap-2.5">
              {topDues.map((d) => {
                const max = Math.max(...topDues.map((x) => x.outstanding));
                return (
                  <button key={d.patient_id} onClick={() => nav(`/patients/${d.patient_id}`)} className="text-left">
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-ink font-semibold truncate">{d.name}</span>
                      <span className="text-bad font-bold">{formatMoney(d.outstanding)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-surfacealt overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${(d.outstanding / max) * 100}%`, background: C.bad }} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <h2 className="text-lg font-bold text-ink mb-3">Today's schedule</h2>
      {today.length === 0 ? (
        <div className="bg-surface border border-border2 rounded-2xl p-5 text-faint text-sm">No sessions scheduled today.</div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {today.map((s) => (
            <div key={s.id} onClick={() => nav(`/session/${s.id}`)}
              className="relative flex items-center gap-3 bg-surface border border-border2 rounded-2xl p-4 pl-5 overflow-hidden cursor-pointer hover:border-brand/40 transition">
              <span className="absolute left-0 top-0 bottom-0 w-1" style={{ background: s.status === "done" ? C.ok : s.status === "cancelled" ? C.bad : C.brand }} />
              <Avatar name={s.patient_name || "?"} />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-ink truncate">{s.patient_name}</div>
                <div className="text-sm text-dim truncate">{prettyTime(s.time) || "No time"}{s.type ? ` · ${s.type}` : ""}</div>
              </div>
              <StatusBadge status={s.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- building blocks ----------
const ICON = {
  calendar: "M7 2v3M17 2v3M3 8h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z",
  users: "M16 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM8 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0 2c-2.7 0-5 1.3-5 3.5V19h7M16 13c-2.9 0-6 1.4-6 3.8V19h12v-2.2c0-2.4-3.1-3.8-6-3.8Z",
  clock: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z",
  activity: "M3 12h4l2.5 7 5-14 2.5 7H21",
  wallet: "M3 7a2 2 0 0 1 2-2h12v3M3 7v11a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1H4a1 1 0 0 1-1-1Zm14 5h.01",
  alert: "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
};
function Ic({ d, color, size = 20 }: { d: string; color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
function Kpi({ value, label, color, icon, onClick }: { value: number; label: string; color: string; icon: string; onClick?: () => void }) {
  return (
    <div onClick={onClick}
      className={`bg-surface border border-border2 rounded-xl p-5 ${onClick ? "cursor-pointer hover:border-brand/40 transition" : ""}`}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-dim uppercase tracking-wide">{label}</span>
        <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: color + "1a" }}>
          <Ic d={icon} color={color} size={16} />
        </div>
      </div>
      <div className="text-[32px] font-extrabold text-ink leading-none mt-3">{value}</div>
    </div>
  );
}
function MoneyCard({ label, value, color, icon }: { label: string; value: string; color: string; icon: string }) {
  return (
    <div className="bg-surface border border-border2 rounded-xl p-5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-dim uppercase tracking-wide">{label}</span>
        <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: color + "1a" }}>
          <Ic d={icon} color={color} size={16} />
        </div>
      </div>
      <div className="text-[28px] font-extrabold leading-none mt-3" style={{ color }}>{value}</div>
    </div>
  );
}
function Panel({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-surface border border-border2 rounded-2xl p-5 ${className}`}>
      <div className="text-[11px] font-bold text-dim uppercase tracking-wide mb-4">{title}</div>
      {children}
    </div>
  );
}

function BarChart({ data, color, money }: { data: { label: string; value: number }[]; color: string; money?: boolean }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-3 h-44">
      {data.map((d, i) => (
        <div key={i} className="flex-1 flex flex-col items-center justify-end h-full group">
          <div className="text-[10px] font-bold text-dim mb-1 opacity-0 group-hover:opacity-100 transition">
            {money ? formatMoney(d.value) : d.value}
          </div>
          <div className="w-full rounded-t-md transition-all group-hover:brightness-110"
            style={{ height: `${Math.max(2, (d.value / max) * 100)}%`, minHeight: 4, background: color }} />
          <div className="text-[11px] text-faint mt-2">{d.label}</div>
        </div>
      ))}
    </div>
  );
}

function AreaChart({ data, color }: { data: { label: string; value: number }[]; color: string }) {
  const W = 560, H = 150, padX = 8, padTop = 12, padBot = 22;
  const n = data.length;
  const max = Math.max(1, ...data.map((d) => d.value));
  const x = (i: number) => padX + (i * (W - padX * 2)) / Math.max(1, n - 1);
  const y = (v: number) => padTop + ((max - v) * (H - padTop - padBot)) / max;
  const line = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(n - 1).toFixed(1)},${H - padBot} L${x(0).toFixed(1)},${H - padBot} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: 170 }}>
      <line x1={padX} y1={H - padBot} x2={W - padX} y2={H - padBot} stroke={C.grid} strokeWidth={1} />
      <path d={area} fill={color} fillOpacity={0.1} />
      <path d={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(d.value)} r={3} fill={color} />
          {(i % 2 === 0 || n <= 8) && <text x={x(i)} y={H - 6} fontSize={9} fill={C.faint} textAnchor="middle">{d.label}</text>}
        </g>
      ))}
    </svg>
  );
}

function Donut({ segments }: { segments: { label: string; value: number; color: string }[] }) {
  const total = segments.reduce((a, s) => a + s.value, 0) || 1;
  const r = 52, circ = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 130 130" width="130" height="130" className="shrink-0">
        <circle cx="65" cy="65" r={r} fill="none" stroke={C.grid} strokeWidth="14" />
        <g transform="rotate(-90 65 65)">
          {segments.map((s, i) => {
            const len = (s.value / total) * circ;
            const el = <circle key={i} cx="65" cy="65" r={r} fill="none" stroke={s.color} strokeWidth="14"
              strokeDasharray={`${len} ${circ - len}`} strokeDashoffset={-offset} strokeLinecap="butt" />;
            offset += len;
            return el;
          })}
        </g>
        <text x="65" y="61" textAnchor="middle" fontSize="22" fontWeight="800" fill="#EAF0F7">{total}</text>
        <text x="65" y="78" textAnchor="middle" fontSize="10" fill={C.faint}>sessions</text>
      </svg>
      <div className="flex flex-col gap-2">
        {segments.map((s, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} />
            <span className="text-dim">{s.label}</span>
            <span className="text-ink font-bold ml-auto">{s.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
