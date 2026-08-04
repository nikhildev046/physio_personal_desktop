import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, Button } from "../ui/components";
import { listExercises } from "../db/database";
import type { Exercise } from "../types";

export default function ExerciseLibrary() {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Exercise[]>([]);

  useEffect(() => { listExercises(q).then(setItems); }, [q]);

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-2xl font-extrabold text-ink">Exercise library</h1>
        <Button onClick={() => nav("/exercises/new")}>+ New exercise</Button>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search exercises…"
        className="w-full px-4 py-3 rounded-xl bg-surfacealt border border-border2 text-ink placeholder-faint focus:border-brand focus:outline-none mb-5" />
      {items.length === 0 ? (
        <Card><p className="text-faint text-sm">No exercises yet. Add your first one.</p></Card>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {items.map((e) => {
            const nLinks = (e.links || "").split(/\n|,/).map((s) => s.trim()).filter(Boolean).length;
            return (
              <Card key={e.id} onClick={() => nav(`/exercises/${e.id}`)}>
                <div className="font-bold text-ink truncate">{e.name}</div>
                {!!e.region && <div className="text-sm text-dim truncate">{e.region}</div>}
                {!!e.details && <div className="text-xs text-faint mt-1 line-clamp-2">{e.details}</div>}
                {nLinks > 0 && <div className="text-xs text-brand font-semibold mt-2">🔗 {nLinks} link{nLinks === 1 ? "" : "s"}</div>}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
