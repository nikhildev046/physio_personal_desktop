import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { StatusBadge, Avatar } from "../ui/components";
import { sessionDatesInMonth, listSessions } from "../db/database";
import { todayISO, prettyDate, prettyTime } from "../lib/date";
import type { Session } from "../types";

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DOW = ["Su","Mo","Tu","We","Th","Fr","Sa"];

export default function Calendar() {
  const nav = useNavigate();
  const today = todayISO();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1); // 1-12
  const [dots, setDots] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState(today);
  const [daySessions, setDaySessions] = useState<Session[]>([]);

  useEffect(() => { sessionDatesInMonth(year, month).then(setDots); }, [year, month]);
  useEffect(() => { listSessions({ date: selected }).then(setDaySessions); }, [selected, dots]);

  const cells = useMemo(() => {
    const startDow = new Date(year, month - 1, 1).getDay();
    const days = new Date(year, month, 0).getDate();
    const arr: (number | null)[] = Array(startDow).fill(null);
    for (let d = 1; d <= days; d++) arr.push(d);
    while (arr.length % 7 !== 0) arr.push(null);
    return arr;
  }, [year, month]);

  const go = (delta: number) => {
    let m = month + delta, y = year;
    if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
    setMonth(m); setYear(y);
  };
  const iso = (d: number) => `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-extrabold text-ink mb-5">Calendar</h1>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Calendar card */}
        <div className="bg-surface border border-border2 rounded-2xl p-4 w-full shrink-0" style={{ maxWidth: 360 }}>
          <div className="flex items-center justify-between mb-3">
            <button onClick={() => go(-1)}
              className="w-8 h-8 rounded-lg bg-surfacealt text-dim hover:text-brand flex items-center justify-center">‹</button>
            <div className="font-bold text-ink text-sm">{MONTHS[month - 1]} {year}</div>
            <button onClick={() => go(1)}
              className="w-8 h-8 rounded-lg bg-surfacealt text-dim hover:text-brand flex items-center justify-center">›</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }} className="mb-1">
            {DOW.map((d) => <div key={d} className="text-center text-[11px] text-faint font-semibold py-1">{d}</div>)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", rowGap: 4 }}>
            {cells.map((d, i) => {
              if (d === null) return <div key={i} className="h-10" />;
              const dISO = iso(d);
              const isSel = dISO === selected;
              const isToday = dISO === today && !isSel;
              const has = dots[dISO];
              return (
                <div key={i} className="flex justify-center">
                  <button onClick={() => setSelected(dISO)}
                    className={`relative w-10 h-10 rounded-full flex items-center justify-center text-sm transition
                      ${isSel ? "bg-brand text-white font-bold"
                        : isToday ? "text-brand font-bold ring-1 ring-brand/40"
                        : "text-ink hover:bg-surfacealt"}`}>
                    {d}
                    {has && <span className={`absolute bottom-1.5 w-1 h-1 rounded-full ${isSel ? "bg-white" : "bg-brand"}`} />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected day sessions */}
        <div className="flex-1 w-full min-w-0">
          <h2 className="text-lg font-bold text-ink mb-3">{prettyDate(selected)}</h2>
          {daySessions.length === 0 ? (
            <div className="bg-surface border border-border2 rounded-2xl p-5 text-faint text-sm">No sessions on this day.</div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {daySessions.map((s) => (
                <div key={s.id} onClick={() => nav(`/session/${s.id}`)}
                  className="flex items-center gap-3 bg-surface border border-border2 rounded-2xl p-4 cursor-pointer hover:border-brand/40 transition">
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
      </div>
    </div>
  );
}
