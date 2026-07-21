import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, StatusBadge, Avatar } from "../ui/components";
import { dashboardStats, listSessions, collectedInMonth, totalDues } from "../db/database";
import { todayISO, monthKey, prettyDate, prettyTime } from "../lib/date";
import { formatMoney } from "../lib/money";
import type { Session, Stats } from "../types";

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

  useEffect(() => {
    const iso = todayISO();
    dashboardStats(iso).then(setStats);
    listSessions({ date: iso }).then(setToday);
    collectedInMonth(monthKey(iso)).then(setCollected);
    totalDues().then(setDues);
  }, []);

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">{greeting()}</h1>
          <p className="text-dim">{prettyDate(todayISO())}</p>
        </div>
        <Button onClick={() => nav("/patients/new")}>+ New patient</Button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-4 gap-4 mb-4">
        <div className="col-span-2 bg-surface border border-border2 rounded-2xl p-6 flex items-center gap-5">
          <div className="text-[56px] leading-none font-black text-brand">{stats.today}</div>
          <div className="text-dim font-semibold leading-tight">
            {stats.today === 1 ? "session" : "sessions"}<br />scheduled today
          </div>
        </div>
        <Tile n={stats.patients} label="Patients" tint="text-brand" soft="bg-brand/15" />
        <Tile n={stats.upcoming} label="Upcoming" tint="text-warn" soft="bg-warn/15" />
      </div>

      <div className="grid grid-cols-2 gap-4 mb-8">
        <div className="bg-ok/10 border border-ok/20 rounded-2xl p-5">
          <div className="text-xs font-semibold text-dim">Collected this month</div>
          <div className="text-2xl font-black text-ok mt-1">{formatMoney(collected)}</div>
        </div>
        <div className="bg-bad/10 border border-bad/20 rounded-2xl p-5">
          <div className="text-xs font-semibold text-dim">Outstanding dues</div>
          <div className="text-2xl font-black text-bad mt-1">{formatMoney(dues)}</div>
        </div>
      </div>

      <h2 className="text-lg font-bold text-ink mb-3">Today's schedule</h2>
      {today.length === 0 ? (
        <div className="bg-surface border border-border2 rounded-2xl p-5 text-faint text-sm">No sessions scheduled today.</div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {today.map((s) => (
            <div key={s.id} onClick={() => nav(`/session/${s.id}`)}
              className="relative flex items-center gap-3 bg-surface border border-border2 rounded-2xl p-4 pl-5 overflow-hidden cursor-pointer hover:border-brand/40 transition">
              <span className="absolute left-0 top-0 bottom-0 w-1"
                style={{ background: s.status === "done" ? "#22C55E" : s.status === "cancelled" ? "#FB7185" : "#0EA5A4" }} />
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

function Tile({ n, label, tint, soft }: { n: number; label: string; tint: string; soft: string }) {
  return (
    <div className={`${soft} border border-border2 rounded-2xl p-6 flex flex-col justify-center`}>
      <div className={`text-3xl font-black ${tint}`}>{n}</div>
      <div className="text-sm text-dim mt-1 font-semibold">{label}</div>
    </div>
  );
}
