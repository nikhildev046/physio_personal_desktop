import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, Button } from "../ui/components";
import { listProtocols, listStages } from "../db/database";
import type { Protocol } from "../types";

export default function ProtocolList() {
  const nav = useNavigate();
  const [items, setItems] = useState<Protocol[]>([]);
  const [counts, setCounts] = useState<Record<number, number>>({});

  useEffect(() => {
    listProtocols().then(async (ps) => {
      setItems(ps);
      const c: Record<number, number> = {};
      for (const p of ps) if (p.id != null) c[p.id] = (await listStages(p.id)).length;
      setCounts(c);
    });
  }, []);

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-2xl font-extrabold text-ink">Protocols</h1>
        <Button onClick={() => nav("/protocols/new")}>+ New protocol</Button>
      </div>
      {items.length === 0 ? (
        <Card><p className="text-faint text-sm">No protocols yet. Build a branching plan with stages and findings.</p></Card>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {items.map((p) => (
            <Card key={p.id} onClick={() => nav(`/protocols/${p.id}`)}>
              <div className="font-bold text-ink truncate">{p.name}</div>
              {!!p.description && <div className="text-sm text-dim mt-1 line-clamp-2">{p.description}</div>}
              <div className="text-xs text-brand font-semibold mt-2">{counts[p.id!] ?? 0} stage{counts[p.id!] === 1 ? "" : "s"}</div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
