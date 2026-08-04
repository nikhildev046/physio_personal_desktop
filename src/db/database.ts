import Database from "@tauri-apps/plugin-sql";
import { toISO, toHM } from "../lib/date";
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

  // ---- Exercise library + protocols (branching plans) ----
  await db.execute(`CREATE TABLE IF NOT EXISTS exercises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL, details TEXT, links TEXT, region TEXT, created_at TEXT NOT NULL);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS protocols (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL, description TEXT, start_stage_id INTEGER,
    owner_patient_id INTEGER, created_at TEXT NOT NULL);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS stages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    protocol_id INTEGER NOT NULL, label TEXT NOT NULL, note TEXT, findings TEXT,
    position INTEGER, created_at TEXT NOT NULL);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS stage_exercises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stage_id INTEGER NOT NULL, exercise_id INTEGER, name TEXT,
    sets TEXT, reps TEXT, weight TEXT, hold TEXT, rest TEXT, note TEXT, position INTEGER);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS branches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stage_id INTEGER NOT NULL, label TEXT NOT NULL,
    cond_type TEXT, cond_value REAL, finding TEXT, target_stage_id INTEGER, position INTEGER);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS patient_protocols (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL, protocol_id INTEGER, name TEXT,
    current_stage_id INTEGER, status TEXT DEFAULT 'active', start_date TEXT, created_at TEXT NOT NULL);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS progression_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_protocol_id INTEGER NOT NULL, session_id INTEGER, date TEXT,
    from_stage_id INTEGER, prev_pain INTEGER, pain INTEGER,
    branch_id INTEGER, to_stage_id INTEGER, note TEXT, created_at TEXT NOT NULL);`);
  await db.execute(`CREATE TABLE IF NOT EXISTS findings (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, created_at TEXT NOT NULL);`);

  // Additive migrations for any pre-existing dev database (ignore if exists).
  for (const stmt of [
    `ALTER TABLE sessions ADD COLUMN plan_id INTEGER;`,
    `ALTER TABLE sessions ADD COLUMN series_id TEXT;`,
    `ALTER TABLE sessions ADD COLUMN soap TEXT;`,
    `ALTER TABLE sessions ADD COLUMN body_map TEXT;`,
    `ALTER TABLE sessions ADD COLUMN findings TEXT;`,
    `ALTER TABLE payments ADD COLUMN plan_id INTEGER;`,
    `ALTER TABLE payments ADD COLUMN type TEXT;`,
    `ALTER TABLE payments ADD COLUMN created_at TEXT;`,
    `ALTER TABLE patients ADD COLUMN email TEXT;`,
    `ALTER TABLE patients ADD COLUMN tags TEXT;`,
    `ALTER TABLE progression_log ADD COLUMN session_id INTEGER;`,
    `ALTER TABLE branches ADD COLUMN finding TEXT;`,
    `ALTER TABLE stages ADD COLUMN findings TEXT;`,
    `ALTER TABLE protocols ADD COLUMN owner_patient_id INTEGER;`,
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
// Same-type template with the same name (case-insensitive), to block duplicates.
export async function findTemplateByName(
  type: "package" | "monthly", name: string, excludeId?: number,
): Promise<import("../types").Template | null> {
  const target = name.trim().toLowerCase();
  if (!target) return null;
  const rows = await sel<import("../types").Template>(
    `SELECT * FROM templates WHERE type = $1;`, [type]);
  return rows.find((t) => t.id !== excludeId && (t.name || "").trim().toLowerCase() === target) ?? null;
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
// Change the default consultation fee WITHOUT re-pricing past sessions. Sessions
// with no stored fee are billed at the current default; before switching, stamp
// those existing sessions with the OLD fee so history stays locked and only new
// sessions use the new amount.
export async function updateConsultFee(newFee: number): Promise<void> {
  const old = Number(await getSetting("default_consult_fee")) || 500;
  await exec(`UPDATE sessions SET fee = $1 WHERE fee IS NULL OR fee <= 0;`, [old]);
  await setSetting("default_consult_fee", String(newFee));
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
      `UPDATE patients SET name=$1, age=$2, phone=$3, email=$4, condition=$5, notes=$6, tags=$7 WHERE id=$8;`,
      [p.name, p.age ?? null, p.phone || "", p.email || "", p.condition || "", p.notes || "", p.tags || "", p.id],
    );
    return p.id;
  }
  const r = await exec(
    `INSERT INTO patients (name, age, phone, email, condition, notes, tags, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8);`,
    [p.name, p.age ?? null, p.phone || "", p.email || "", p.condition || "", p.notes || "", p.tags || "", new Date().toISOString()],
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
         pain_score=$6, notes=$7, duration=$8, status=$9, fee=$10, soap=$11, body_map=$12, findings=$13 WHERE id=$14;`,
      [s.patient_id, s.date, s.time || "", s.type || "", s.exercises || "",
       s.pain_score ?? null, s.notes || "", s.duration ?? null,
       s.status || "scheduled", s.fee ?? null, s.soap ?? null, s.body_map ?? null, s.findings ?? null, s.id],
    );
    return s.id;
  }
  const r = await exec(
    `INSERT INTO sessions (patient_id, date, time, type, exercises, pain_score,
        notes, duration, status, fee, soap, body_map, findings, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14);`,
    [s.patient_id, s.date, s.time || "", s.type || "", s.exercises || "",
     s.pain_score ?? null, s.notes || "", s.duration ?? null,
     s.status || "scheduled", s.fee ?? null, s.soap ?? null, s.body_map ?? null, s.findings ?? null, new Date().toISOString()],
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

// ============================ Exercise library ============================
export async function listExercises(search = ""): Promise<import("../types").Exercise[]> {
  const like = `%${search}%`;
  return sel<import("../types").Exercise>(
    `SELECT * FROM exercises WHERE name LIKE $1 OR region LIKE $2 ORDER BY name COLLATE NOCASE;`, [like, like]);
}
export async function getExercise(id: number): Promise<import("../types").Exercise | null> {
  const r = await sel<import("../types").Exercise>(`SELECT * FROM exercises WHERE id=$1;`, [id]); return r[0] ?? null;
}
export async function saveExercise(e: import("../types").Exercise): Promise<number> {
  if (e.id) {
    await exec(`UPDATE exercises SET name=$1, details=$2, links=$3, region=$4 WHERE id=$5;`,
      [e.name, e.details ?? "", e.links ?? "", e.region ?? "", e.id]); return e.id;
  }
  const r = await exec(`INSERT INTO exercises (name, details, links, region, created_at) VALUES ($1,$2,$3,$4,$5);`,
    [e.name, e.details ?? "", e.links ?? "", e.region ?? "", new Date().toISOString()]);
  return Number(r.lastInsertId ?? 0);
}
export async function deleteExercise(id: number): Promise<void> { await exec(`DELETE FROM exercises WHERE id=$1;`, [id]); }
export async function seedExercisesIfEmpty(): Promise<void> {
  const r = await sel<{ c: number }>(`SELECT COUNT(*) AS c FROM exercises;`);
  if ((r[0]?.c ?? 0) > 0) return;
  const yt = (q: string) => `https://www.youtube.com/results?search_query=${q.replace(/ /g, "+")}`;
  const seeds: [string, string, string][] = [
    ["Pelvic tilt", "Lower back", "Gentle lumbar mobility."],
    ["Cat-cow", "Spine", "Flexion/extension mobility."],
    ["Dead bug", "Core", "Supine anti-extension control."],
    ["Bird dog", "Core/Back", "Quadruped opposite arm/leg."],
    ["Glute bridge", "Hip/Glute", "Supine hip extension."],
    ["Clamshell", "Hip", "Side-lying hip ER."],
    ["Wall sit", "Knee/Quad", "Isometric quad load."],
    ["Hamstring stretch", "Hamstring", "Lengthen hamstrings."],
    ["Side plank", "Core", "Lateral trunk stability."],
    ["Hip hinge", "Hip/Back", "Deadlift pattern grooving."],
    ["Step-up", "Knee/Hip", "Single-leg loading."],
    ["Squat", "Lower limb", "Bilateral loading."],
  ];
  for (const [name, region, details] of seeds)
    await exec(`INSERT INTO exercises (name, region, details, links, created_at) VALUES ($1,$2,$3,$4,$5);`,
      [name, region, details, yt(name + " exercise"), new Date().toISOString()]);
}

// ============================ Findings catalog ============================
export async function listFindings(): Promise<import("../types").Finding[]> {
  return sel<import("../types").Finding>(`SELECT * FROM findings ORDER BY name COLLATE NOCASE;`);
}
export async function saveFinding(name: string): Promise<number> {
  const n = name.trim(); if (!n) return 0;
  const ex = await sel<{ id: number }>(`SELECT id FROM findings WHERE name=$1 COLLATE NOCASE;`, [n]);
  if (ex[0]) return ex[0].id;
  const r = await exec(`INSERT INTO findings (name, created_at) VALUES ($1,$2);`, [n, new Date().toISOString()]);
  return Number(r.lastInsertId ?? 0);
}
export async function deleteFinding(id: number): Promise<void> { await exec(`DELETE FROM findings WHERE id=$1;`, [id]); }
export async function seedFindingsIfEmpty(): Promise<void> {
  const r = await sel<{ c: number }>(`SELECT COUNT(*) AS c FROM findings;`);
  if ((r[0]?.c ?? 0) > 0) return;
  for (const s of ["Hamstring tight", "Glute weak", "Hip flexor tight", "Calf tight", "Core weak",
    "ROM limited", "Swelling present", "Quad weak", "Balance poor"])
    await exec(`INSERT INTO findings (name, created_at) VALUES ($1,$2);`, [s, new Date().toISOString()]);
}

// ============================ Protocols ============================
export async function listProtocols(): Promise<import("../types").Protocol[]> {
  return sel<import("../types").Protocol>(`SELECT * FROM protocols WHERE owner_patient_id IS NULL ORDER BY name COLLATE NOCASE;`);
}
export async function getProtocol(id: number): Promise<import("../types").Protocol | null> {
  const r = await sel<import("../types").Protocol>(`SELECT * FROM protocols WHERE id=$1;`, [id]); return r[0] ?? null;
}
export async function saveProtocol(p: import("../types").Protocol): Promise<number> {
  if (p.id) {
    await exec(`UPDATE protocols SET name=$1, description=$2, start_stage_id=$3 WHERE id=$4;`,
      [p.name, p.description ?? "", p.start_stage_id ?? null, p.id]); return p.id;
  }
  const r = await exec(`INSERT INTO protocols (name, description, start_stage_id, created_at) VALUES ($1,$2,$3,$4);`,
    [p.name, p.description ?? "", p.start_stage_id ?? null, new Date().toISOString()]);
  return Number(r.lastInsertId ?? 0);
}
export async function deleteProtocol(id: number): Promise<void> {
  const stages = await sel<{ id: number }>(`SELECT id FROM stages WHERE protocol_id=$1;`, [id]);
  for (const st of stages) {
    await exec(`DELETE FROM stage_exercises WHERE stage_id=$1;`, [st.id]);
    await exec(`DELETE FROM branches WHERE stage_id=$1;`, [st.id]);
  }
  await exec(`DELETE FROM stages WHERE protocol_id=$1;`, [id]);
  await exec(`DELETE FROM protocols WHERE id=$1;`, [id]);
}

// ============================ Stages ============================
export async function listStages(protocolId: number): Promise<import("../types").Stage[]> {
  return sel<import("../types").Stage>(`SELECT * FROM stages WHERE protocol_id=$1 ORDER BY position, id;`, [protocolId]);
}
export async function getStage(id: number): Promise<import("../types").Stage | null> {
  const r = await sel<import("../types").Stage>(`SELECT * FROM stages WHERE id=$1;`, [id]); return r[0] ?? null;
}
export async function saveStage(st: import("../types").Stage): Promise<number> {
  if (st.id) {
    await exec(`UPDATE stages SET label=$1, note=$2, findings=$3, position=$4 WHERE id=$5;`,
      [st.label, st.note ?? "", st.findings ?? "", st.position ?? 0, st.id]); return st.id;
  }
  const r = await exec(`INSERT INTO stages (protocol_id, label, note, findings, position, created_at) VALUES ($1,$2,$3,$4,$5,$6);`,
    [st.protocol_id, st.label, st.note ?? "", st.findings ?? "", st.position ?? 0, new Date().toISOString()]);
  return Number(r.lastInsertId ?? 0);
}
export async function deleteStage(id: number): Promise<void> {
  await exec(`DELETE FROM stage_exercises WHERE stage_id=$1;`, [id]);
  await exec(`DELETE FROM branches WHERE stage_id=$1;`, [id]);
  await exec(`UPDATE branches SET target_stage_id=NULL WHERE target_stage_id=$1;`, [id]);
  await exec(`UPDATE protocols SET start_stage_id=NULL WHERE start_stage_id=$1;`, [id]);
  await exec(`DELETE FROM stages WHERE id=$1;`, [id]);
}

// ============================ Stage exercises ============================
export async function listStageExercises(stageId: number): Promise<import("../types").StageExercise[]> {
  return sel<import("../types").StageExercise>(`SELECT * FROM stage_exercises WHERE stage_id=$1 ORDER BY position, id;`, [stageId]);
}
export async function saveStageExercise(se: import("../types").StageExercise): Promise<number> {
  if (se.id) {
    await exec(`UPDATE stage_exercises SET exercise_id=$1, name=$2, sets=$3, reps=$4, weight=$5, hold=$6, rest=$7, note=$8, position=$9 WHERE id=$10;`,
      [se.exercise_id ?? null, se.name ?? "", se.sets ?? "", se.reps ?? "", se.weight ?? "", se.hold ?? "", se.rest ?? "", se.note ?? "", se.position ?? 0, se.id]); return se.id;
  }
  const r = await exec(`INSERT INTO stage_exercises (stage_id, exercise_id, name, sets, reps, weight, hold, rest, note, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10);`,
    [se.stage_id, se.exercise_id ?? null, se.name ?? "", se.sets ?? "", se.reps ?? "", se.weight ?? "", se.hold ?? "", se.rest ?? "", se.note ?? "", se.position ?? 0]);
  return Number(r.lastInsertId ?? 0);
}
export async function deleteStageExercise(id: number): Promise<void> { await exec(`DELETE FROM stage_exercises WHERE id=$1;`, [id]); }

// ============================ Branches ============================
export async function listBranches(stageId: number): Promise<import("../types").Branch[]> {
  return sel<import("../types").Branch>(`SELECT * FROM branches WHERE stage_id=$1 ORDER BY position, id;`, [stageId]);
}
export async function saveBranch(b: import("../types").Branch): Promise<number> {
  if (b.id) {
    await exec(`UPDATE branches SET label=$1, cond_type=$2, cond_value=$3, finding=$4, target_stage_id=$5, position=$6 WHERE id=$7;`,
      [b.label, b.cond_type ?? null, b.cond_value ?? null, b.finding ?? null, b.target_stage_id ?? null, b.position ?? 0, b.id]); return b.id;
  }
  const r = await exec(`INSERT INTO branches (stage_id, label, cond_type, cond_value, finding, target_stage_id, position) VALUES ($1,$2,$3,$4,$5,$6,$7);`,
    [b.stage_id, b.label, b.cond_type ?? null, b.cond_value ?? null, b.finding ?? null, b.target_stage_id ?? null, b.position ?? 0]);
  return Number(r.lastInsertId ?? 0);
}
export async function deleteBranch(id: number): Promise<void> { await exec(`DELETE FROM branches WHERE id=$1;`, [id]); }

// ============================ Patient protocols ============================
export async function listPatientProtocols(patientId: number): Promise<import("../types").PatientProtocol[]> {
  return sel<import("../types").PatientProtocol>(`SELECT * FROM patient_protocols WHERE patient_id=$1 ORDER BY id DESC;`, [patientId]);
}
export async function getPatientProtocol(id: number): Promise<import("../types").PatientProtocol | null> {
  const r = await sel<import("../types").PatientProtocol>(`SELECT * FROM patient_protocols WHERE id=$1;`, [id]); return r[0] ?? null;
}
export async function assignProtocol(patientId: number, protocolId: number, startStageId?: number | null): Promise<number> {
  const p = await getProtocol(protocolId);
  const start = startStageId !== undefined ? startStageId : (p?.start_stage_id ?? null);
  const r = await exec(`INSERT INTO patient_protocols (patient_id, protocol_id, name, current_stage_id, status, start_date, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7);`,
    [patientId, protocolId, p?.name ?? "Protocol", start, "active", toISO(new Date()), new Date().toISOString()]);
  return Number(r.lastInsertId ?? 0);
}
export async function setCurrentStage(ppId: number, stageId: number | null): Promise<void> {
  await exec(`UPDATE patient_protocols SET current_stage_id=$1 WHERE id=$2;`, [stageId, ppId]);
}
export async function setPatientProtocolStatus(id: number, status: string): Promise<void> {
  await exec(`UPDATE patient_protocols SET status=$1 WHERE id=$2;`, [status, id]);
}
export async function deletePatientProtocol(id: number): Promise<void> {
  const pp = await getPatientProtocol(id);
  await exec(`DELETE FROM progression_log WHERE patient_protocol_id=$1;`, [id]);
  await exec(`DELETE FROM patient_protocols WHERE id=$1;`, [id]);
  if (pp?.protocol_id != null) {
    const proto = await getProtocol(pp.protocol_id);
    if (proto?.owner_patient_id != null) {
      const others = await sel<{ c: number }>(`SELECT COUNT(*) AS c FROM patient_protocols WHERE protocol_id=$1;`, [pp.protocol_id]);
      if ((others[0]?.c ?? 0) === 0) await deleteProtocol(pp.protocol_id);
    }
  }
}

// ============================ Progression log ============================
export async function listProgression(ppId: number): Promise<import("../types").ProgressionLog[]> {
  return sel<import("../types").ProgressionLog>(`SELECT * FROM progression_log WHERE patient_protocol_id=$1 ORDER BY id DESC;`, [ppId]);
}
export async function addProgression(l: import("../types").ProgressionLog): Promise<number> {
  const r = await exec(`INSERT INTO progression_log (patient_protocol_id, session_id, date, from_stage_id, prev_pain, pain, branch_id, to_stage_id, note, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10);`,
    [l.patient_protocol_id, l.session_id ?? null, l.date ?? toISO(new Date()), l.from_stage_id ?? null, l.prev_pain ?? null, l.pain ?? null, l.branch_id ?? null, l.to_stage_id ?? null, l.note ?? "", new Date().toISOString()]);
  return Number(r.lastInsertId ?? 0);
}
export async function deleteProgressionForSession(sessionId: number): Promise<void> {
  await exec(`DELETE FROM progression_log WHERE session_id=$1;`, [sessionId]);
}
export async function lastProgressionPain(ppId: number): Promise<number | null> {
  const r = await sel<{ pain: number }>(`SELECT pain FROM progression_log WHERE patient_protocol_id=$1 AND pain IS NOT NULL ORDER BY id DESC LIMIT 1;`, [ppId]);
  return r[0]?.pain ?? null;
}

// Deep-copy a protocol (stages + exercises + branches, remapping targets).
export async function deepCopyProtocol(sourceId: number, name: string, ownerPatientId: number | null): Promise<{ protocolId: number; stageMap: Record<number, number> }> {
  const src = await getProtocol(sourceId);
  const r = await exec(`INSERT INTO protocols (name, description, start_stage_id, owner_patient_id, created_at) VALUES ($1,$2,$3,$4,$5);`,
    [name, src?.description ?? "", null, ownerPatientId, new Date().toISOString()]);
  const newPid = Number(r.lastInsertId ?? 0);
  const stageMap: Record<number, number> = {};
  const stages = await listStages(sourceId);
  for (const st of stages) {
    const rr = await exec(`INSERT INTO stages (protocol_id, label, note, findings, position, created_at) VALUES ($1,$2,$3,$4,$5,$6);`,
      [newPid, st.label, st.note ?? "", st.findings ?? "", st.position ?? 0, new Date().toISOString()]);
    stageMap[st.id!] = Number(rr.lastInsertId ?? 0);
  }
  for (const st of stages) {
    const nsid = stageMap[st.id!];
    for (const se of await listStageExercises(st.id!))
      await exec(`INSERT INTO stage_exercises (stage_id, exercise_id, name, sets, reps, weight, hold, rest, note, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10);`,
        [nsid, se.exercise_id ?? null, se.name ?? "", se.sets ?? "", se.reps ?? "", se.weight ?? "", se.hold ?? "", se.rest ?? "", se.note ?? "", se.position ?? 0]);
    for (const b of await listBranches(st.id!)) {
      const tgt = b.target_stage_id == null ? null : (stageMap[b.target_stage_id] ?? null);
      await exec(`INSERT INTO branches (stage_id, label, cond_type, cond_value, finding, target_stage_id, position) VALUES ($1,$2,$3,$4,$5,$6,$7);`,
        [nsid, b.label, b.cond_type ?? null, b.cond_value ?? null, b.finding ?? null, tgt, b.position ?? 0]);
    }
  }
  await exec(`UPDATE protocols SET start_stage_id=$1 WHERE id=$2;`,
    [src?.start_stage_id != null ? (stageMap[src.start_stage_id] ?? null) : null, newPid]);
  return { protocolId: newPid, stageMap };
}
export async function forkProtocolForPatient(ppId: number): Promise<number> {
  const pp = await getPatientProtocol(ppId);
  if (!pp || pp.protocol_id == null) return pp?.protocol_id ?? 0;
  const src = await getProtocol(pp.protocol_id);
  if (src?.owner_patient_id === pp.patient_id) return pp.protocol_id;
  const patient = await getPatient(pp.patient_id);
  const name = `${src?.name ?? "Protocol"} · ${patient?.name ?? "patient"}`;
  const { protocolId, stageMap } = await deepCopyProtocol(pp.protocol_id, name, pp.patient_id);
  const newCur = pp.current_stage_id != null ? (stageMap[pp.current_stage_id] ?? null) : null;
  await exec(`UPDATE patient_protocols SET protocol_id=$1, name=$2, current_stage_id=$3 WHERE id=$4;`, [protocolId, name, newCur, ppId]);
  const logs = await sel<{ id: number; from_stage_id: number | null; to_stage_id: number | null }>(
    `SELECT id, from_stage_id, to_stage_id FROM progression_log WHERE patient_protocol_id=$1;`, [ppId]);
  for (const l of logs)
    await exec(`UPDATE progression_log SET from_stage_id=$1, to_stage_id=$2 WHERE id=$3;`,
      [l.from_stage_id != null ? (stageMap[l.from_stage_id] ?? null) : null,
       l.to_stage_id != null ? (stageMap[l.to_stage_id] ?? null) : null, l.id]);
  return protocolId;
}
export async function saveProtocolToLibrary(protocolId: number, name: string): Promise<number> {
  const { protocolId: newId } = await deepCopyProtocol(protocolId, name, null);
  return newId;
}

// ============================ Dashboard analytics ============================
// Revenue collected per month for the last `n` months (oldest first).
export async function monthlyRevenue(n = 6): Promise<{ month: string; label: string; amount: number }[]> {
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const out: { month: string; label: string; amount: number }[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const r = await sel<{ s: number }>(`SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE substr(date,1,7)=$1;`, [key]);
    out.push({ month: key, label: MON[d.getMonth()], amount: r[0]?.s ?? 0 });
  }
  return out;
}
// Session counts per day for the last `days` days (oldest first).
export async function sessionsPerDay(days = 14): Promise<{ date: string; label: string; count: number }[]> {
  const out: { date: string; label: string; count: number }[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const iso = toISO(d);
    const r = await sel<{ n: number }>(`SELECT COUNT(*) AS n FROM sessions WHERE date=$1 AND status!='cancelled';`, [iso]);
    out.push({ date: iso, label: String(d.getDate()), count: r[0]?.n ?? 0 });
  }
  return out;
}
// Overall session status breakdown.
export async function statusBreakdown(): Promise<{ done: number; scheduled: number; cancelled: number }> {
  const r = await sel<{ status: string; n: number }>(`SELECT status, COUNT(*) AS n FROM sessions GROUP BY status;`);
  const m: any = { done: 0, scheduled: 0, cancelled: 0 };
  for (const row of r) if (row.status in m) m[row.status] = row.n;
  return m;
}
// New patients per month for the last `n` months.
export async function patientsPerMonth(n = 6): Promise<{ label: string; count: number }[]> {
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const out: { label: string; count: number }[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const r = await sel<{ n: number }>(`SELECT COUNT(*) AS n FROM patients WHERE substr(created_at,1,7)=$1;`, [key]);
    out.push({ label: MON[d.getMonth()], count: r[0]?.n ?? 0 });
  }
  return out;
}
export async function activeProtocolCount(): Promise<number> {
  const r = await sel<{ n: number }>(`SELECT COUNT(*) AS n FROM patient_protocols WHERE status='active';`);
  return r[0]?.n ?? 0;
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
    exercises: await sel<import("../types").Exercise>(`SELECT * FROM exercises ORDER BY id;`),
    protocols: await sel<import("../types").Protocol>(`SELECT * FROM protocols ORDER BY id;`),
    stages: await sel<import("../types").Stage>(`SELECT * FROM stages ORDER BY id;`),
    stage_exercises: await sel<import("../types").StageExercise>(`SELECT * FROM stage_exercises ORDER BY id;`),
    branches: await sel<import("../types").Branch>(`SELECT * FROM branches ORDER BY id;`),
    patient_protocols: await sel<import("../types").PatientProtocol>(`SELECT * FROM patient_protocols ORDER BY id;`),
    progression_log: await sel<import("../types").ProgressionLog>(`SELECT * FROM progression_log ORDER BY id;`),
    findings: await sel<import("../types").Finding>(`SELECT * FROM findings ORDER BY id;`),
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
  for (const t of ["payments", "plans", "sessions", "patients", "templates",
    "progression_log", "patient_protocols", "branches", "stage_exercises", "stages", "protocols",
    "exercises", "findings"]) {
    await db.execute(`DELETE FROM ${t};`);
  }
  for (const p of data.patients) {
    await db.execute(
      `INSERT INTO patients (id, name, age, phone, email, condition, notes, tags, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9);`,
      [p.id ?? null, p.name, p.age ?? null, p.phone ?? "", p.email ?? "", p.condition ?? "", p.notes ?? "", p.tags ?? "", p.created_at ?? now]);
  }
  for (const s of data.sessions || []) {
    await db.execute(
      `INSERT INTO sessions (id, patient_id, date, time, type, exercises, pain_score,
         notes, duration, status, plan_id, series_id, fee, soap, body_map, findings, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17);`,
      [s.id ?? null, s.patient_id, s.date, s.time ?? "", s.type ?? "", s.exercises ?? "",
       s.pain_score ?? null, s.notes ?? "", s.duration ?? null, s.status ?? "scheduled",
       s.plan_id ?? null, s.series_id ?? null, s.fee ?? null, s.soap ?? null, s.body_map ?? null, s.findings ?? null, s.created_at ?? now]);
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
  for (const f of data.findings || [])
    await db.execute(`INSERT INTO findings (id, name, created_at) VALUES ($1,$2,$3);`,
      [f.id ?? null, f.name, f.created_at ?? now]);
  for (const e of data.exercises || [])
    await db.execute(`INSERT INTO exercises (id, name, details, links, region, created_at) VALUES ($1,$2,$3,$4,$5,$6);`,
      [e.id ?? null, e.name, e.details ?? "", e.links ?? "", e.region ?? "", e.created_at ?? now]);
  for (const p of data.protocols || [])
    await db.execute(`INSERT INTO protocols (id, name, description, start_stage_id, owner_patient_id, created_at) VALUES ($1,$2,$3,$4,$5,$6);`,
      [p.id ?? null, p.name, p.description ?? "", p.start_stage_id ?? null, p.owner_patient_id ?? null, p.created_at ?? now]);
  for (const st of data.stages || [])
    await db.execute(`INSERT INTO stages (id, protocol_id, label, note, findings, position, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7);`,
      [st.id ?? null, st.protocol_id, st.label, st.note ?? "", st.findings ?? "", st.position ?? 0, st.created_at ?? now]);
  for (const se of data.stage_exercises || [])
    await db.execute(`INSERT INTO stage_exercises (id, stage_id, exercise_id, name, sets, reps, weight, hold, rest, note, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11);`,
      [se.id ?? null, se.stage_id, se.exercise_id ?? null, se.name ?? "", se.sets ?? "", se.reps ?? "", se.weight ?? "", se.hold ?? "", se.rest ?? "", se.note ?? "", se.position ?? 0]);
  for (const b of data.branches || [])
    await db.execute(`INSERT INTO branches (id, stage_id, label, cond_type, cond_value, finding, target_stage_id, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8);`,
      [b.id ?? null, b.stage_id, b.label, b.cond_type ?? null, b.cond_value ?? null, b.finding ?? null, b.target_stage_id ?? null, b.position ?? 0]);
  for (const pp of data.patient_protocols || [])
    await db.execute(`INSERT INTO patient_protocols (id, patient_id, protocol_id, name, current_stage_id, status, start_date, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8);`,
      [pp.id ?? null, pp.patient_id, pp.protocol_id ?? null, pp.name ?? "", pp.current_stage_id ?? null, pp.status ?? "active", pp.start_date ?? null, pp.created_at ?? now]);
  for (const pl of data.progression_log || [])
    await db.execute(`INSERT INTO progression_log (id, patient_protocol_id, session_id, date, from_stage_id, prev_pain, pain, branch_id, to_stage_id, note, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11);`,
      [pl.id ?? null, pl.patient_protocol_id, pl.session_id ?? null, pl.date ?? null, pl.from_stage_id ?? null, pl.prev_pain ?? null, pl.pain ?? null, pl.branch_id ?? null, pl.to_stage_id ?? null, pl.note ?? "", pl.created_at ?? now]);
  return { patients: data.patients.length, sessions: (data.sessions || []).length };
}
