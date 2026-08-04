import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import cytoscape from "cytoscape";
import {
  getProtocol, listStages, listBranches, listStageExercises, listProgression, getPatientProtocol,
} from "../db/database";
import type { Stage, Branch, StageExercise } from "../types";

const ZOOM_BOOST = 1.4;
const FIT_PADDING = 40;
const dose = (se: StageExercise) => (se.sets || se.reps) ? `${se.sets || "?"}×${se.reps || "?"}` : "";
const shortStage = (label?: string) => (label || "").split(/[·:]/)[0].trim() || (label || "").slice(0, 6) || "St";

export default function ProtocolMap() {
  const nav = useNavigate();
  const { pid, ppid } = useParams();
  const boxRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState("Flow");
  const [pathSeq, setPathSeq] = useState<string[] | null>(null);

  useEffect(() => {
    let cy: cytoscape.Core | null = null;
    (async () => {
      // Resolve protocol id + optional patient path.
      let protocolId: number | null = null;
      let highlightStageId: number | null = null;
      let order: Record<number, number> = {};
      let taken = new Set<number>();
      if (ppid) {
        const pp = await getPatientProtocol(Number(ppid));
        if (!pp?.protocol_id) return;
        protocolId = pp.protocol_id;
        highlightStageId = pp.current_stage_id ?? null;
        const prog = (await listProgression(Number(ppid))).slice().sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
        const seqIds: (number | null)[] = [];
        if (prog.length) { seqIds.push(prog[0].from_stage_id ?? null); for (const pr of prog) { seqIds.push(pr.to_stage_id ?? null); if (pr.branch_id != null) taken.add(pr.branch_id); } }
        let step = 0;
        for (const s of seqIds) if (s != null && order[s] === undefined) order[s] = ++step;
      } else if (pid) {
        protocolId = Number(pid);
      }
      if (protocolId == null || !boxRef.current) return;

      const proto = await getProtocol(protocolId);
      setTitle(proto ? `${proto.name} · Flow` : "Flow");
      const stages = await listStages(protocolId);
      const branchesBy: Record<number, Branch[]> = {};
      const exsBy: Record<number, StageExercise[]> = {};
      for (const s of stages) { if (s.id == null) continue; branchesBy[s.id] = await listBranches(s.id); exsBy[s.id] = await listStageExercises(s.id); }

      const nameById: Record<number, string> = {};
      for (const s of stages) if (s.id != null) nameById[s.id] = shortStage(s.label);
      if (ppid) {
        const prog = (await listProgression(Number(ppid))).slice().sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
        const seqIds: (number | null)[] = [];
        if (prog.length) { seqIds.push(prog[0].from_stage_id ?? null); for (const pr of prog) seqIds.push(pr.to_stage_id ?? null); }
        setPathSeq(seqIds.map((s) => (s == null ? "End" : nameById[s] || "?")));
      }

      // BFS levels for forward/back classification.
      const startId = proto?.start_stage_id ?? stages[0]?.id ?? null;
      const level: Record<number, number> = {};
      if (startId != null) { level[startId] = 0; const q = [startId]; while (q.length) { const cur = q.shift()!; for (const b of branchesBy[cur] || []) { const t = b.target_stage_id; if (t != null && level[t] === undefined) { level[t] = level[cur] + 1; q.push(t); } } } }

      const nodes: any[] = []; const edges: any[] = [];
      let needEnd = false;
      for (const s of stages) {
        const sid = s.id!; if (sid == null) continue;
        const exs = exsBy[sid] || [];
        const exLines = exs.length ? exs.map((se) => `• ${se.name}${dose(se) ? "  " + dose(se) : ""}`).join("\n") : "(no exercises)";
        const step = order[sid];
        const label = `${step != null ? `⟨${step}⟩ ` : ""}${s.label || "Stage"}\n${exLines}`;
        const classes: string[] = [];
        if (proto?.start_stage_id === sid) classes.push("start");
        if (step != null) classes.push("visited");
        if (highlightStageId === sid) classes.push("now");
        nodes.push({ data: { id: String(sid), label }, classes: classes.join(" ") });
      }
      for (const s of stages) {
        const sid = s.id!;
        for (const b of branchesBy[sid] || []) {
          const tid = b.target_stage_id ?? null;
          const icons = b.finding ? "🔎" : "✋";
          let cls = "fwd";
          if (tid === sid) cls = "repeat";
          else if (tid != null && (level[tid] ?? 0) < (level[sid] ?? 0)) cls = "back";
          if (taken.has(b.id!)) cls += " taken";
          const target = tid == null ? "END" : String(tid);
          if (tid == null) needEnd = true;
          edges.push({ data: { id: `e${b.id}`, source: String(sid), target, label: `${icons} ${b.label}` }, classes: cls });
        }
      }
      if (needEnd) nodes.push({ data: { id: "END", label: "✓ End" }, classes: "end" });

      cy = cytoscape({
        container: boxRef.current,
        elements: { nodes, edges },
        style: [
          { selector: "node", style: { shape: "round-rectangle", "background-color": "#141A24", "border-color": "#242E3C", "border-width": 1.5, label: "data(label)", color: "#EAF0F7", "text-wrap": "wrap", "text-max-width": "210px", "text-valign": "center", "text-halign": "center", "font-size": "12px", "font-weight": 600, padding: "12px", width: "label", height: "label", "text-justification": "left", "line-height": 1.35 } as any },
          { selector: "node.start", style: { "border-color": "#0EA5A4", "border-width": 2.5, "background-color": "#0c2b2a" } },
          { selector: "node.visited", style: { "border-color": "#ffd54a", "border-width": 2.5 } },
          { selector: "node.now", style: { "border-color": "#22C55E", "border-width": 3.5 } },
          { selector: "node.end", style: { "background-color": "#0f2016", "border-color": "#22C55E", color: "#22C55E", "font-weight": 800 } },
          { selector: "edge", style: { width: 2.5, "curve-style": "bezier", "target-arrow-shape": "triangle", "line-color": "#0EA5A4", "target-arrow-color": "#0EA5A4", "arrow-scale": 1.1, label: "data(label)", "font-size": "10px", color: "#c7d4e0", "text-background-color": "#0B0E14", "text-background-opacity": 0.95, "text-background-padding": "2px", "text-background-shape": "roundrectangle" } as any },
          { selector: "edge.back", style: { "line-color": "#FB7185", "target-arrow-color": "#FB7185", "line-style": "dashed", color: "#fca5b5" } },
          { selector: "edge.repeat", style: { "line-color": "#FBBF24", "target-arrow-color": "#FBBF24", color: "#FBBF24" } },
          { selector: "edge.taken", style: { "line-color": "#ffd54a", "target-arrow-color": "#ffd54a", width: 5, "z-index": 99, color: "#ffd54a", "line-style": "solid" } },
        ],
        layout: { name: "breadthfirst", directed: true, roots: startId != null ? `#${startId}` : undefined, padding: 30, spacingFactor: 1.35, avoidOverlap: true } as any,
        minZoom: 0.2, maxZoom: 4, wheelSensitivity: 0.25,
      });
      cy.fit(undefined, FIT_PADDING);
      cy.zoom(cy.zoom() * ZOOM_BOOST);
      const root = startId != null ? cy.$(`#${startId}`) : null;
      if (root && root.length) { cy.center(root); const rb = root.renderedBoundingBox(); cy.panBy({ x: 0, y: 70 - rb.y1 }); }
      cy.on("tap", "node", (e) => { const id = e.target.id(); if (id && id !== "END") nav(`/protocols/${protocolId}/stages/${id}`); });
    })();
    return () => { if (cy) cy.destroy(); };
  }, [pid, ppid, nav]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-4 px-6 py-3 border-b border-border2">
        <button onClick={() => nav(-1)} className="text-brand text-sm font-semibold">‹ Back</button>
        <h1 className="font-extrabold text-ink">{title}</h1>
        <div className="ml-auto flex items-center gap-3 text-xs text-dim">
          <span><span className="text-brand font-bold">↓</span> forward</span>
          <span><span className="text-bad font-bold">↑</span> regress</span>
          <span><span className="text-warn font-bold">↻</span> repeat</span>
          {pathSeq && <span><span className="font-bold" style={{ color: "#ffd54a" }}>—</span> route</span>}
          <span className="text-faint">drag · scroll to zoom</span>
        </div>
      </div>
      {pathSeq && (
        <div className="px-6 py-2 text-xs border-b border-border2" style={{ background: "#2a2410" }}>
          <span className="font-bold" style={{ color: "#ffd54a" }}>Patient path: </span>
          <span className="text-ink">{pathSeq.length ? pathSeq.join("  →  ") : "not started"}</span>
        </div>
      )}
      <div ref={boxRef} className="flex-1" style={{ background: "#0B0E14" }} />
    </div>
  );
}
