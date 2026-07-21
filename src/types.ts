export type SessionStatus = "scheduled" | "done" | "cancelled";

export interface Patient {
  id?: number;
  name: string;
  age?: number | null;
  phone?: string;
  condition?: string;
  notes?: string;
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
  created_at?: string;
}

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
