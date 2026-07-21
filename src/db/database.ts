import Database from "@tauri-apps/plugin-sql";
import { toISO, toHM, todayISO } from "../lib/date";
import type { Patient, Session, Payment, Plan, Template, Backup, Stats, Billing, PaidState } from "../types";

type Param = string | number | null;

let dbPromise: Promise<Database> | null = null;

function conn(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load("sqlite:physio.db").then(async (db) => {
      await migrate(db);
      return db;
    });
  }
  return dbPromise;
}

async function exec(sql: string, params: Param[] = []) {
  return (await conn()).execute(sql, params as unknown[]);
}
async function sel<T>(sql: string, params: Param[] = []): Promise<T[]> {
  return (await conn()).select<T[]>(sql, params as unknown[]);
}

async function migrate(db: Database): Promise<void> {
  await db.execute(`CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL, age INTEGER, phone TEXT, condition TEXT, notes TEXT,
    created_at TEXT NOT NULL);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL, date TEXT NOT NULL, time TEXT, type TEXT,
    exercises TEXT, pain_score INTEGER, duration INTEGER, notes TEXT,
    status TEXT DEFAULT 'scheduled', plan_id INTEGER, series_id TEXT,
    fee REAL, created_at TEXT NOT NULL);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL, plan_id INTEGER, session_id INTEGER,
    type TEXT, amount REAL NOT NULL, date TEXT NOT NULL, note TEXT, created_at TEXT);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL, type TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0,
    sessions_total INTEGER, sessions_used INTEGER DEFAULT 0, weekdays TEXT,
    every_n_days INTEGER, start_date TEXT, end_date TEXT, next_due_date TEXT,
    status TEXT DEFAULT 'active', note TEXT, created_at TEXT NOT NULL);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY, value TEXT);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL, name TEXT NOT NULL,
    sessions_total INTEGER, amount REAL NOT NULL, created_at TEXT NOT NULL);`);

  // Additive migrations for any pre-existing dev database (ignore if exists).
  for (const stmt of [
    `ALTER TABLE sessions ADD COLUMN plan_id INTEGER;`,
    `ALTER TABLE sessions ADD COLUMN series_id TEXT;`,
    `ALTER TABLE payments ADD COLUMN plan_id INTEGER;`,
    `ALTER TABLE payments ADD COLUMN type TEXT;`,
    `ALTER TABLE payments ADD COLUMN created_at TEXT;`,
  ]) { try { await db.execute(stmt); } catch { /* column already exists */ } }
}

// ---- Plan templates (package / monthly) ----
export async function listTemplates(type: "package" | "monthly") {
  return sel<import("../types").Template>(
    `SELECT * FROM templates WHERE type = $1 ORDER BY amount ASC;`, [type]);
}
export async function saveTemplate(t: import("../types").Template): Promise<number> {
  if (t.id) {
    await exec(`UPDATE templates SET name=$1, sessions_total=$2, amount=$3 WHERE id=$4;`,
      [t.name, t.sessions_total ?? null, t.amount, t.id]);
    return t.id;
  }
  const r = await exec(
    `INSERT INTO templates (type, name, sessions_total, amount, created_at)
     VALUES ($1, $2, $3, $4, $5);`,
    [t.type, t.name, t.sessions_total ?? null, t.amount, new Date().toISOString()]);
  return Number(r.lastInsertId ?? 0);
}
export async function deleteTemplate(id: number): Promise<void> {
  await exec(`DELETE FROM templates WHERE id = $1;`, [id]);
}

// ---- Settings ----
export async function getSetting(key: string): Promise<string | null> {
  const r = await sel<{ value: string }>(`SELECT value FROM settings WHERE key = $1;`, [key]);
  return r[0]?.value ?? null;
}
export async function setSetting(key: string, value: string): Promise<void> {
  await exec(`INSERT OR REPLACE INTO settings (key, value) VALUES ($1, $2);`, [key, value]);
}
export async function defaultConsultFee(): Promise<number> {
  return Number(await getSetting("default_consult_fee")) || 500;
}

// ---- Auto-complete past scheduled sessions -> done ----
export async function autoCompletePastSessions(): Promise<void> {
  const now = new Date();
  const stamp = `${toISO(now)} ${toHM(now)}`;
  await exec(
    `UPDATE sessions SET status='done'
       WHERE status='scheduled'
         AND (date || ' ' || COALESCE(NULLIF(time, ''), '23:59')) <= $1;`,
    [stamp],
  );
}

// ---- Patients ----
export async function listPatients(search = ""): Promise<Patient[]> {
  await autoCompletePastSessions();
  const like = `%${search}%`;
  return sel<Patient>(
    `SELECT p.*,
       (SELECT COUNT(*) FROM sessions s WHERE s.patient_id = p.id AND s.status='done') AS session_count
     FROM patients p
     WHERE p.name LIKE $1 OR p.condition LIKE $2
     ORDER BY p.name COLLATE NOCASE ASC;`,
    [like, like],
  );
}
export async function getPatient(id: number): Promise<Patient | null> {
  const r = await sel<Patient>(`SELECT * FROM patients WHERE id = $1;`, [id]);
  return r[0] ?? null;
}
export async function findPatientByPhone(phone: string, excludeId?: number): Promise<Patient | null> {
  const norm = (s: string) => {
    const d = (s || "").replace(/\D/g, "");
    return d.length > 10 ? d.slice(-10) : d;
  };
  const target = norm(phone);
  if (!target) return null;
  const rows = await sel<Patient>(`SELECT * FROM patients;`);
  return rows.find((p) => p.id !== excludeId && norm(p.phone || "") === target) ?? null;
}
export async function savePatient(p: Patient): Promise<number> {
  if (p.id) {
    await exec(
      `UPDATE patients SET name=$1, age=$2, phone=$3, condition=$4, notes=$5 WHERE id=$6;`,
      [p.name, p.age ?? null, p.phone || "", p.condition || "", p.notes || "", p.id],
    );
    return p.id;
  }
  const r = await exec(
    `INSERT INTO patients (name, age, phone, condition, notes, created_at)
     VALUES ($1, $2, $3, $4, $5, $6);`,
    [p.name, p.age ?? null, p.phone || "", p.condition || "", p.notes || "", new Date().toISOString()],
  );
  return Number(r.lastInsertId ?? 0);
}
export async function deletePatient(id: number): Promise<void> {
  await exec(`DELETE FROM sessions WHERE patient_id = $1;`, [id]);
  await exec(`DELETE FROM payments WHERE patient_id = $1;`, [id]);
  await exec(`DELETE FROM patients WHERE id = $1;`, [id]);
}

// ---- Sessions ----
export async function listSessions(filter: { patientId?: number; date?: string } = {}): Promise<Session[]> {
  await autoCompletePastSessions();
  const where: string[] = [];
  const args: Param[] = [];
  if (filter.patientId) { args.push(filter.patientId); where.push(`s.patient_id = $${args.length}`); }
  if (filter.date) { args.push(filter.date); where.push(`s.date = $${args.length}`); }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  return sel<Session>(
    `SELECT s.*, p.name AS patient_name FROM sessions s
     JOIN patients p ON p.id = s.patient_id
     ${clause} ORDER BY s.date DESC, s.time DESC;`,
    args,
  );
}
export async function getSession(id: number): Promise<Session | null> {
  await autoCompletePastSessions();
  const r = await sel<Session>(
    `SELECT s.*, p.name AS patient_name FROM sessions s
     JOIN patients p ON p.id = s.patient_id WHERE s.id = $1;`,
    [id],
  );
  return r[0] ?? null;
}
export async function saveSession(s: Session): Promise<number> {
  if (s.id) {
    await exec(
      `UPDATE sessions SET patient_id=$1, date=$2, time=$3, type=$4, exercises=$5,
         pain_score=$6, notes=$7, duration=$8, status=$9, fee=$10 WHERE id=$11;`,
      [s.patient_id, s.date, s.time || "", s.type || "", s.exercises || "",
       s.pain_score ?? null, s.notes || "", s.duration ?? null,
       s.status || "scheduled", s.fee ?? null, s.id],
    );
    return s.id;
  }
  const r = await exec(
    `INSERT INTO sessions (patient_id, date, time, type, exercises, pain_score,
        notes, duration, status, fee, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11);`,
    [s.patient_id, s.date, s.time || "", s.type || "", s.exercises || "",
     s.pain_score ?? null, s.notes || "", s.duration ?? null,
     s.status || "scheduled", s.fee ?? null, new Date().toISOString()],
  );
  return Number(r.lastInsertId ?? 0);
}
export async function deleteSession(id: number): Promise<void> {
  await exec(`DELETE FROM sessions WHERE id = $1;`, [id]);
}

// ---- Payments ----
export async function listPayments(patientId: number): Promise<Payment[]> {
  return sel<Payment>(
    `SELECT * FROM payments WHERE patient_id = $1 ORDER BY date DESC, id DESC;`,
    [patientId],
  );
}
export async function savePayment(p: Payment): Promise<number> {
  const r = await exec(
    `INSERT INTO payments (patient_id, session_id, amount, date, note)
     VALUES ($1, $2, $3, $4, $5);`,
    [p.patient_id, p.session_id ?? null, p.amount, p.date, p.note || ""],
  );
  return Number(r.lastInsertId ?? 0);
}
export async function deletePayment(id: number): Promise<void> {
  await exec(`DELETE FROM payments WHERE id = $1;`, [id]);
}

// ---- Simplified billing (consultation model) ----
// Each non-cancelled session owes its fee (or the default consult fee). Payments
// are allocated oldest-session-first; the rest is outstanding.
export async function computeBilling(patientId: number): Promise<Billing> {
  const fee = await defaultConsultFee();
  const sessions = await listSessions({ patientId });
  const payments = await listPayments(patientId);
  const paidTotal = payments.reduce((a, b) => a + (b.amount || 0), 0);

  const billable = sessions
    .filter((s) => s.status !== "cancelled")
    .sort((a, b) => (a.date + (a.time || "") < b.date + (b.time || "") ? -1 : 1));

  let remaining = paidTotal;
  const paidMap: Record<number, PaidState> = {};
  let owed = 0;
  for (const s of sessions) if (s.status === "cancelled" && s.id != null) paidMap[s.id] = "na";
  for (const s of billable) {
    const cost = s.fee ?? fee;
    owed += cost;
    if (remaining >= cost) { remaining -= cost; if (s.id != null) paidMap[s.id] = "paid"; }
    else if (s.id != null) paidMap[s.id] = "unpaid";
  }
  return { paid: paidTotal, outstanding: Math.max(0, owed - paidTotal), paidMap };
}

// ---- Dashboard ----
export async function dashboardStats(today: string): Promise<Stats> {
  await autoCompletePastSessions();
  const p = await sel<{ n: number }>(`SELECT COUNT(*) AS n FROM patients;`);
  const t = await sel<{ n: number }>(`SELECT COUNT(*) AS n FROM sessions WHERE date = $1;`, [today]);
  const u = await sel<{ n: number }>(
    `SELECT COUNT(*) AS n FROM sessions WHERE date > $1 AND status='scheduled';`, [today]);
  return { patients: p[0]?.n ?? 0, today: t[0]?.n ?? 0, upcoming: u[0]?.n ?? 0 };
}
export async function collectedInMonth(month: string): Promise<number> {
  const r = await sel<{ s: number }>(
    `SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE substr(date,1,7) = $1;`, [month]);
  return r[0]?.s ?? 0;
}
export async function totalDues(): Promise<number> {
  const patients = await sel<{ id: number }>(`SELECT id FROM patients;`);
  let sum = 0;
  for (const p of patients) sum += (await computeBilling(p.id)).outstanding;
  return sum;
}

// ---- Calendar ----
export async function sessionDatesInMonth(year: number, month: number): Promise<Record<string, number>> {
  const mm = String(month).padStart(2, "0");
  const rows = await sel<{ date: string; n: number }>(
    `SELECT date, COUNT(*) AS n FROM sessions WHERE date LIKE $1 GROUP BY date;`,
    [`${year}-${mm}-%`],
  );
  const map: Record<string, number> = {};
  rows.forEach((r) => { map[r.date] = r.n; });
  return map;
}

// ---- Payments overview ----
export async function totalCollected(): Promise<number> {
  const r = await sel<{ s: number }>(`SELECT COALESCE(SUM(amount),0) AS s FROM payments;`);
  return r[0]?.s ?? 0;
}
export interface PaymentRow {
  id: number; patient_id: number; amount: number; date: string; note?: string; patient_name: string;
}
export async function recentPayments(limit = 100): Promise<PaymentRow[]> {
  return sel<PaymentRow>(
    `SELECT pm.id, pm.patient_id, pm.amount, pm.date, pm.note, p.name AS patient_name
     FROM payments pm JOIN patients p ON p.id = pm.patient_id
     ORDER BY pm.date DESC, pm.id DESC LIMIT $1;`,
    [limit],
  );
}
export async function duesList(): Promise<{ patient_id: number; name: string; outstanding: number }[]> {
  const patients = await sel<{ id: number; name: string }>(`SELECT id, name FROM patients;`);
  const out: { patient_id: number; name: string; outstanding: number }[] = [];
  for (const p of patients) {
    const b = await computeBilling(p.id);
    if (b.outstanding > 0) out.push({ patient_id: p.id, name: p.name, outstanding: b.outstanding });
  }
  out.sort((a, b) => b.outstanding - a.outstanding);
  return out;
}

// ---- Backup: export / import (mobile-compatible, version 2) ----
export async function exportAll(): Promise<Backup> {
  return {
    app: "PhysioApp",
    version: 2,
    exported_at: new Date().toISOString(),
    patients: await sel<Patient>(`SELECT * FROM patients ORDER BY id;`),
    sessions: await sel<Session>(`SELECT * FROM sessions ORDER BY id;`),
    plans: await sel<Plan>(`SELECT * FROM plans ORDER BY id;`),
    payments: await sel<Payment>(`SELECT * FROM payments ORDER BY id;`),
    templates: await sel<Template>(`SELECT * FROM templates ORDER BY id;`),
  };
}

export async function importAll(data: Backup): Promise<{ patients: number; sessions: number }> {
  if (!data || data.app !== "PhysioApp" || !Array.isArray(data.patients)) {
    throw new Error("This file is not a valid PhysioApp backup.");
  }
  const db = await conn();
  const now = new Date().toISOString();
  // No manual BEGIN/COMMIT: the SQL plugin pools connections, so a transaction
  // spanning multiple execute() calls deadlocks ("database is locked").
  // Statements are awaited one at a time instead.
  for (const t of ["payments", "plans", "sessions", "patients", "templates"]) {
    await db.execute(`DELETE FROM ${t};`);
  }
  for (const p of data.patients) {
    await db.execute(
      `INSERT INTO patients (id, name, age, phone, condition, notes, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7);`,
      [p.id ?? null, p.name, p.age ?? null, p.phone ?? "", p.condition ?? "", p.notes ?? "", p.created_at ?? now]);
  }
  for (const s of data.sessions || []) {
    await db.execute(
      `INSERT INTO sessions (id, patient_id, date, time, type, exercises, pain_score,
         notes, duration, status, plan_id, series_id, fee, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14);`,
      [s.id ?? null, s.patient_id, s.date, s.time ?? "", s.type ?? "", s.exercises ?? "",
       s.pain_score ?? null, s.notes ?? "", s.duration ?? null, s.status ?? "scheduled",
       s.plan_id ?? null, s.series_id ?? null, s.fee ?? null, s.created_at ?? now]);
  }
  for (const pl of data.plans || []) {
    await db.execute(
      `INSERT INTO plans (id, patient_id, type, amount, sessions_total, sessions_used,
         weekdays, every_n_days, start_date, end_date, next_due_date, status, note, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14);`,
      [pl.id ?? null, pl.patient_id, pl.type, pl.amount, pl.sessions_total ?? null,
       pl.sessions_used ?? 0, pl.weekdays ?? null, pl.every_n_days ?? null, pl.start_date ?? null,
       pl.end_date ?? null, pl.next_due_date ?? null, pl.status ?? "active", pl.note ?? "", pl.created_at ?? now]);
  }
  for (const pm of data.payments || []) {
    await db.execute(
      `INSERT INTO payments (id, patient_id, plan_id, session_id, type, amount, date, note, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9);`,
      [pm.id ?? null, pm.patient_id, pm.plan_id ?? null, pm.session_id ?? null, pm.type ?? null,
       pm.amount, pm.date, pm.note ?? "", pm.created_at ?? now]);
  }
  for (const t of data.templates || []) {
    await db.execute(
      `INSERT INTO templates (id, type, name, amount, sessions_total, created_at)
       VALUES ($1,$2,$3,$4,$5,$6);`,
      [t.id ?? null, t.type, t.name, t.amount, t.sessions_total ?? null, t.created_at ?? now]);
  }
  return { patients: data.patients.length, sessions: (data.sessions || []).length };
}
