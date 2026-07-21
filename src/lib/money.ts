// Indian-format rupee amounts, e.g. 1,23,456.
export function formatMoney(n?: number | null): string {
  const v = Math.round(Number(n || 0));
  const s = String(Math.abs(v));
  let out = s;
  if (s.length > 3) {
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3);
    out = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3;
  }
  return `${v < 0 ? "-" : ""}₹${out}`;
}
export function parseMoney(s: string): number {
  const n = parseFloat((s || "").replace(/[^\d.]/g, ""));
  return isNaN(n) ? 0 : n;
}
