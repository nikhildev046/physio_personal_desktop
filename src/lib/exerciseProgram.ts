// Builds the branded Exercise Program / Session Summary as HTML and prints it
// through the OS print dialog (which offers "Save as PDF"). Fully offline.
import { listExercises, getSetting } from "../db/database";
import { prettyDate } from "./date";
import type { Session } from "../types";

interface Item { name: string; chips: string[]; cue?: string; link?: string }
const esc = (s: string) => (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function sessionItems(text: string): Promise<Item[]> {
  const lib = await listExercises("");
  const linkByName: Record<string, string> = {};
  for (const e of lib) {
    const first = (e.links || "").split(/\n|,/).map((s) => s.trim()).filter(Boolean)[0];
    if (first) linkByName[e.name.trim().toLowerCase()] = first;
  }
  const items: Item[] = [];
  for (const raw of (text || "").split("\n")) {
    const line = raw.trim(); if (!line) continue;
    let s = line.replace(/^[•\-*\d.)\s]+/, "").trim();
    let name = s, rest = "";
    const dash = s.indexOf(" — ") >= 0 ? s.indexOf(" — ") : s.indexOf(" - ");
    if (dash >= 0) { name = s.slice(0, dash).trim(); rest = s.slice(dash + 3).trim(); }
    let cue = ""; const m = rest.match(/\(([^)]*)\)\s*$/);
    if (m) { cue = m[1].trim(); rest = rest.replace(/\(([^)]*)\)\s*$/, "").trim(); }
    const chips = rest ? rest.split(/[,·]/).map((x) => x.trim()).filter(Boolean) : [];
    items.push({ name, chips, cue, link: linkByName[name.toLowerCase()] });
  }
  return items;
}

const CSS = `
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{font-family:-apple-system,Roboto,Helvetica,Arial,sans-serif;color:#111827;margin:0;padding:22px}
  .hdr{background:#0EA5A4;border-radius:10px;padding:16px 18px;display:flex;align-items:center;justify-content:space-between}
  .title{color:#fff;font-size:22px;font-weight:800}.clinic{color:#bfeeed;font-size:12px;text-align:right}
  .meta{background:#e8f7f6;border-radius:10px;padding:12px 14px;margin-top:12px;display:flex;gap:24px;flex-wrap:wrap}
  .lab{color:#6b7280;font-size:9px;letter-spacing:.04em}.val{color:#111827;font-size:12px;font-weight:700;margin-top:2px}
  .sec{font-size:13px;font-weight:800;color:#0EA5A4;margin:16px 0 6px}
  .drow{border-bottom:1px solid #eef2f1;padding:7px 0}.drow .l{color:#6b7280;font-size:10px;font-weight:700}.drow .v{color:#111827;font-size:12.5px;margin-top:2px;white-space:pre-wrap}
  .card{border:1px solid #e5e7eb;border-radius:11px;padding:11px;margin-top:10px;display:flex;gap:11px;page-break-inside:avoid}
  .badge{background:#0EA5A4;color:#fff;font-weight:800;font-size:13px;width:24px;height:24px;border-radius:7px;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
  .name{font-size:14px;font-weight:800}.chips{margin:5px 0}
  .chip{display:inline-block;background:#e8f7f6;color:#0b5b5a;font-size:10px;font-weight:700;padding:3px 9px;border-radius:7px;margin:0 5px 4px 0}
  .cue{color:#6b7280;font-size:11px;font-style:italic;margin-bottom:6px}
  .watch{display:inline-block;color:#0EA5A4;font-size:11px;font-weight:800;text-decoration:underline;border:1px solid #0EA5A4;border-radius:8px;padding:4px 11px}
  .foot{color:#6b7280;font-size:10px;margin-top:16px;border-top:1px solid #e5e7eb;padding-top:9px}
`;

function itemsHtml(items: Item[]): string {
  return items.map((it, i) => {
    const cs = it.chips.map((c) => `<span class="chip">${esc(c)}</span>`).join("");
    const watch = it.link ? `<a class="watch" href="${esc(it.link)}">Watch the video &#187;</a>` : "";
    return `<div class="card"><div class="badge">${i + 1}</div><div><div class="name">${esc(it.name)}</div>${cs ? `<div class="chips">${cs}</div>` : ""}${it.cue ? `<div class="cue">${esc(it.cue)}</div>` : ""}${watch}</div></div>`;
  }).join("");
}

function printHtml(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed"; iframe.style.right = "0"; iframe.style.bottom = "0";
  iframe.style.width = "0"; iframe.style.height = "0"; iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow!.document;
  doc.open(); doc.write(html); doc.close();
  iframe.onload = () => {
    iframe.contentWindow!.focus();
    iframe.contentWindow!.print();
    setTimeout(() => document.body.removeChild(iframe), 1000);
  };
}

async function meta() {
  return {
    clinic: (await getSetting("clinic_name")) || "Your Clinic",
    therapist: (await getSetting("therapist_name")) || "",
  };
}

export async function printExerciseProgram(s: Session): Promise<"ok" | "no-exercises"> {
  const items = await sessionItems(s.exercises || "");
  if (items.length === 0) return "no-exercises";
  const { clinic, therapist } = await meta();
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Exercise Program</title><style>${CSS}</style></head><body>
    <div class="hdr"><div class="title">Exercise Program</div><div class="clinic">${esc(clinic)}</div></div>
    <div class="meta">
      <div><div class="lab">PATIENT</div><div class="val">${esc(s.patient_name || "Patient")}</div></div>
      <div><div class="lab">DATE</div><div class="val">${esc(prettyDate(s.date))}</div></div>
      ${therapist ? `<div><div class="lab">THERAPIST</div><div class="val">${esc(therapist)}</div></div>` : ""}
    </div>
    ${itemsHtml(items)}
    <div class="foot">Tap <b>Watch the video &#187;</b> on each exercise to see how it&#39;s done. Questions? Contact the clinic.<br>${esc(clinic)} · generated by PhysioApp</div>
  </body></html>`;
  printHtml(html);
  return "ok";
}

export async function printSessionSummary(s: Session): Promise<"ok"> {
  const items = await sessionItems(s.exercises || "");
  const { clinic, therapist } = await meta();
  const row = (l: string, v: string) => (v ? `<div class="drow"><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div></div>` : "");
  let clinical = "";
  if (s.soap) { try { const so = JSON.parse(s.soap); clinical = [["Subjective", so.s], ["Objective", so.o], ["Assessment", so.a], ["Plan", so.p]].filter(([, v]) => v).map(([l, v]) => row(l as string, v as string)).join(""); } catch { /* ignore */ } }
  if (!clinical && s.notes) clinical = row("Notes", s.notes);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Session Summary</title><style>${CSS}</style></head><body>
    <div class="hdr"><div class="title">Session Summary</div><div class="clinic">${esc(clinic)}</div></div>
    <div class="meta">
      <div><div class="lab">PATIENT</div><div class="val">${esc(s.patient_name || "Patient")}</div></div>
      <div><div class="lab">DATE</div><div class="val">${esc(prettyDate(s.date))}${s.time ? " · " + esc(s.time) : ""}</div></div>
      ${therapist ? `<div><div class="lab">THERAPIST</div><div class="val">${esc(therapist)}</div></div>` : ""}
    </div>
    <div class="sec">Visit</div>
    ${row("Type", s.type || "")}
    ${s.duration != null ? row("Duration", `${s.duration} min`) : ""}
    ${s.pain_score != null ? row("Pain score", `${s.pain_score}/10`) : ""}
    ${s.findings ? row("Assessment findings", s.findings) : ""}
    ${clinical ? `<div class="sec">Clinical notes</div>${clinical}` : ""}
    ${items.length ? `<div class="sec">Exercises</div>${itemsHtml(items)}` : ""}
    <div class="foot">${esc(clinic)} · generated by PhysioApp</div>
  </body></html>`;
  printHtml(html);
  return "ok";
}
