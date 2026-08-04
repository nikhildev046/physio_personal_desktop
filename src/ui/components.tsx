import React from "react";
import type { SessionStatus } from "../types";

export function Card({ children, className = "", onClick }:
  { children: React.ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick}
      className={`bg-surface border border-border2 rounded-2xl p-4 ${onClick ? "cursor-pointer active:opacity-80 transition" : ""} ${className}`}>
      {children}
    </div>
  );
}

type BtnKind = "primary" | "secondary" | "danger" | "ghost";
const kinds: Record<BtnKind, string> = {
  primary: "bg-brand hover:brightness-110 text-white",
  secondary: "bg-surfacealt hover:brightness-125 text-ink border border-border2",
  danger: "bg-bad hover:brightness-110 text-white",
  ghost: "bg-transparent hover:bg-surfacealt text-brand",
};
export function Button({ children, kind = "primary", className = "", ...rest }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: BtnKind }) {
  return (
    <button {...rest}
      className={`px-4 py-3 rounded-xl font-bold text-sm transition disabled:opacity-50 ${kinds[kind]} ${className}`}>
      {children}
    </button>
  );
}

export function Field({ label, textarea, className = "", ...rest }:
  React.InputHTMLAttributes<HTMLInputElement> & { label: string; textarea?: boolean }) {
  const base = "w-full px-3.5 py-3 rounded-xl bg-surfacealt border border-border2 text-ink placeholder-faint focus:border-brand focus:outline-none";
  return (
    <label className={`block mb-4 ${className}`}>
      <span className="block text-sm font-semibold text-dim mb-1.5">{label}</span>
      {textarea
        ? <textarea {...(rest as any)} rows={3} className={base} />
        : <input {...rest} className={base} />}
    </label>
  );
}

const statusStyle: Record<SessionStatus, string> = {
  scheduled: "bg-brand/15 text-brand",
  done: "bg-ok/15 text-ok",
  cancelled: "bg-bad/15 text-bad",
};
export function StatusBadge({ status = "scheduled" }: { status?: SessionStatus }) {
  return (
    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize ${statusStyle[status]}`}>
      {status}
    </span>
  );
}

const AV = ["#0EA5A4","#6366F1","#F59E0B","#EC4899","#22C55E","#38BDF8","#8B5CF6","#F97316"];
export function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AV[h % AV.length];
}
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  return (
    <div className="rounded-xl flex items-center justify-center text-white font-bold shrink-0"
      style={{ background: avatarColor(name), width: size, height: size, fontSize: size * 0.4 }}>
      {(name[0] || "?").toUpperCase()}
    </div>
  );
}

// Simple stroke icons for the bottom tab bar.
const PATHS: Record<string, string> = {
  dashboard: "M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6v-9h-6v9Zm0-16v5h6V4h-6Z",
  patients: "M16 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-8 0a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm0 2c-2.7 0-6 1.3-6 4v2h8v-2c0-1 .4-1.9 1-2.6A9 9 0 0 0 8 13Zm8 0c-2.7 0-6 1.3-6 4v2h12v-2c0-2.7-3.3-4-6-4Z",
  calendar: "M7 2v2M17 2v2M3 8h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
  payments: "M3 6h18a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm14 7a2 2 0 1 1 0-4",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8-3a8 8 0 0 0-.2-1.8l2-1.6-2-3.4-2.4 1a8 8 0 0 0-3-1.8L14 1h-4l-.4 2.6a8 8 0 0 0-3 1.8l-2.4-1-2 3.4 2 1.6A8 8 0 0 0 4 12a8 8 0 0 0 .2 1.8l-2 1.6 2 3.4 2.4-1a8 8 0 0 0 3 1.8L10 23h4l.4-2.6a8 8 0 0 0 3-1.8l2.4 1 2-3.4-2-1.6A8 8 0 0 0 20 12Z",
  exercises: "M6.5 6.5 17.5 17.5M4 7l3-3 3 3-3 3-3-3Zm10 10 3-3 3 3-3 3-3-3Z",
  protocols: "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 4v8m0 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm12-4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 0H10m8 0v0M8 18h4a2 2 0 0 0 2-2v-4",
};
export function Icon({ name, filled = false }: { name: string; filled?: boolean }) {
  const fillIcons = ["dashboard"];
  const useFill = filled && fillIcons.includes(name);
  return (
    <svg width="22" height="22" viewBox="0 0 24 24"
      fill={useFill ? "currentColor" : "none"}
      stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
