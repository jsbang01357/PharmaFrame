export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type RoutePK = {
  bioavailability: number;
  t_max_h: number;
  vd_const: number;
};

export type DrugPK = {
  id: string;
  name: string;
  category: string;
  half_life_h: number;
  routes: Record<string, RoutePK>;
  ester_factor: number;
  molecular_weight: number | null;
  protein_binding: number;
  renal_elimination_fraction: number;
  hepatic_elimination_fraction: number;
  monitoring: string[];
  warning_msg: string;
  warning_msg_en: string;
  desc: string;
  desc_en: string;
  risk_level: RiskLevel;
};

export type LocalizedLabel = { ko: string; en: string };

export type ModuleInfo = {
  id: string;
  label: LocalizedLabel;
  drug_count: number;
};

export type ModulesResponse = {
  modules: ModuleInfo[];
  route_labels: Record<string, LocalizedLabel>;
};

/** Legacy field names are kept so project files round-trip with the Streamlit app. */
export type ProfilePayload = {
  name?: string;
  patient_id?: string;
  age?: number;
  weight?: number;
  height?: number;
  body_fat?: number;
  ast?: number;
  alt?: number;
  egfr?: number;
};

export type ScheduleItem = {
  id: string;
  drug_id: string;
  name: string;
  /** Route key (PO, SL, IM, SC, Patch, ...), named `type` by the legacy app. */
  type: string;
  dose: number;
  interval: number;
};

export type DoseOverride = {
  type: "missed" | "delayed";
  delay_h?: number;
};

export type Cessation = {
  stop_day: number;
  resume_day: number;
};

export type Stats = {
  peak: number;
  trough: number;
  avg: number;
  fluctuation: number;
  max_slope: number;
};

export type SimulationRequest = {
  profile?: {
    name?: string;
    age?: number;
    weight_kg?: number;
    height_cm?: number;
    body_fat_pct?: number;
    egfr?: number;
    ast_u_l?: number;
    alt_u_l?: number;
  };
  schedule: ScheduleItem[];
  schedule_b?: ScheduleItem[] | null;
  days: number;
  calc_days?: number | null;
  resolution?: number;
  overrides?: Record<string, DoseOverride>;
  cessation?: Cessation | null;
};

export type SimulationResponse = {
  t_days: number[];
  concentration: number[];
  concentration_b: number[] | null;
  stats: Stats;
  stats_b: Stats | null;
  rmse: number | null;
  days: number;
  calc_days: number;
  resolution: number;
};

export type MissedDoseResponse = {
  action: "TAKE_NOW" | "SKIP";
  code: "overdue" | "too_close" | "take_now";
  next_scheduled: string;
};

/** Project file, byte-compatible with the Streamlit app's JSON export. */
export type ProjectFile = {
  version: string;
  timestamp?: string;
  profile: ProfilePayload;
  schedule: ScheduleItem[];
  schedule_b?: ScheduleItem[];
  compare_mode?: boolean;
  calibration_factors?: Record<string, number>;
  lab_history?: Record<string, unknown>;
  /** PharmaFrame v2 additions; the Streamlit app ignores unknown keys. */
  pharmaframe_v2?: {
    module?: string;
    start_date?: string;
    overrides?: Record<string, DoseOverride>;
    surgery?: { enabled: boolean; date: string; stop_days: number; resume_days: number };
  };
};

export type PatientDb = Record<string, Omit<ProjectFile, "version" | "timestamp">>;
