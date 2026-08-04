export type SessionStatus = "scheduled" | "done" | "cancelled";

export interface Patient {
  id?: number;
  name: string;
  age?: number | null;
  phone?: string;
  email?: string;
  condition?: string;
  notes?: string;
  tags?: string;
  created_at?: string;
  session_count?: number; // completed (done) sessions — populated by list query
}

export interface Session {
  id?: number;
  patient_id: number;
  patient_name?: string;
  date: string;            // YYYY-MM-DD
  time?: string;           // HH:MM (24h)
  type?: string;
  exercises?: string;
  pain_score?: number | null;
  duration?: number | null;
  notes?: string;
  status?: SessionStatus;
  plan_id?: number | null;
  series_id?: string | null;
  fee?: number | null;
  soap?: string | null;      // JSON { s,o,a,p }
  body_map?: string | null;  // JSON array of pain points
  findings?: string | null;  // comma-separated assessment findings
  created_at?: string;
}

// ---- Exercise library + protocols (branching plans) ----
export interface Exercise { id?: number; name: string; details?: string; links?: string; region?: string; created_at?: string; }
export interface Protocol { id?: number; name: string; description?: string; start_stage_id?: number | null; owner_patient_id?: number | null; created_at?: string; }
export interface Stage { id?: number; protocol_id: number; label: string; note?: string; findings?: string; position?: number; created_at?: string; }
export interface StageExercise { id?: number; stage_id: number; exercise_id?: number | null; name?: string; sets?: string; reps?: string; weight?: string; hold?: string; rest?: string; note?: string; position?: number; }
export interface Branch { id?: number; stage_id: number; label: string; cond_type?: string | null; cond_value?: number | null; finding?: string | null; target_stage_id?: number | null; position?: number; }
export interface PatientProtocol { id?: number; patient_id: number; protocol_id?: number | null; name?: string; current_stage_id?: number | null; status?: string; start_date?: string; created_at?: string; }
export interface ProgressionLog { id?: number; patient_protocol_id: number; session_id?: number | null; date?: string; from_stage_id?: number | null; prev_pain?: number | null; pain?: number | null; branch_id?: number | null; to_stage_id?: number | null; note?: string; created_at?: string; }
export interface Finding { id?: number; name: string; created_at?: string; }

export interface Payment {
  id?: number;
  patient_id: number;
  plan_id?: number | null;
  session_id?: number | null;
  type?: string | null;
  amount: number;
  date: string;
  note?: string;
  created_at?: string;
}

export interface Plan {
  id?: number;
  patient_id: number;
  type: string; // 'consultation' | 'monthly' | 'package'
  amount: number;
  sessions_total?: number | null;
  sessions_used?: number;
  weekdays?: string | null;
  every_n_days?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  next_due_date?: string | null;
  status?: string;
  note?: string;
  created_at?: string;
}

export interface Backup {
  app: string;
  version: number;
  exported_at: string;
  patients: Patient[];
  sessions: Session[];
  plans?: Plan[];
  payments?: Payment[];
  templates?: Template[];
  exercises?: Exercise[];
  protocols?: Protocol[];
  stages?: Stage[];
  stage_exercises?: StageExercise[];
  branches?: Branch[];
  patient_protocols?: PatientProtocol[];
  progression_log?: ProgressionLog[];
  findings?: Finding[];
}

export interface Template {
  id?: number;
  type: "package" | "monthly";
  name: string;
  sessions_total?: number | null;
  amount: number;
  created_at?: string;
}

export type PaidState = "paid" | "unpaid" | "na";

export interface Billing {
  paid: number;
  outstanding: number;
  paidMap: Record<number, PaidState>;
}

export interface Stats {
  patients: number;
  today: number;
  upcoming: number;
}
