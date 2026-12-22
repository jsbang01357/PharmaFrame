import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { DoseOverride, ProfilePayload, ProjectFile, ScheduleItem } from "../types/api";

export type Language = "KO" | "EN";

export type SurgeryState = {
  enabled: boolean;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  stopDays: number;
  resumeDays: number;
};

export type ProjectState = {
  lang: Language;
  disclaimerAgreed: boolean;
  module: string;
  profile: Required<ProfilePayload>;
  startDate: string;
  compareMode: boolean;
  scheduleA: ScheduleItem[];
  scheduleB: ScheduleItem[];
  overrides: Record<string, DoseOverride>;
  surgery: SurgeryState;
  /** Carried through project files untouched so legacy exports round-trip. */
  calibrationFactors: Record<string, number>;
  labHistory: Record<string, unknown>;

  setLang: (lang: Language) => void;
  agreeDisclaimer: () => void;
  setModule: (module: string) => void;
  updateProfile: (patch: Partial<ProfilePayload>) => void;
  setStartDate: (date: string) => void;
  setCompareMode: (value: boolean) => void;
  addItem: (scenario: Scenario, item: ScheduleItem) => void;
  removeItem: (scenario: Scenario, id: string) => void;
  copyAToB: () => void;
  setOverride: (key: string, override: DoseOverride) => void;
  clearOverride: (key: string) => void;
  clearOverrides: () => void;
  setSurgery: (patch: Partial<SurgeryState>) => void;
  loadProject: (project: ProjectFile) => void;
  toProjectFile: () => ProjectFile;
  reset: () => void;
};

export type Scenario = "A" | "B";

export const DEFAULT_PROFILE: Required<ProfilePayload> = {
  name: "사용자",
  patient_id: "0000",
  age: 50,
  weight: 65.0,
  height: 165.0,
  body_fat: 22.0,
  ast: 20.0,
  alt: 20.0,
  egfr: 100.0,
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function defaultSurgery(): SurgeryState {
  const date = new Date();
  date.setDate(date.getDate() + 14);
  return { enabled: false, date: date.toISOString().slice(0, 10), stopDays: 7, resumeDays: 7 };
}

const INITIAL = {
  lang: "KO" as Language,
  disclaimerAgreed: false,
  module: "thyroid",
  profile: { ...DEFAULT_PROFILE },
  startDate: today(),
  compareMode: false,
  scheduleA: [] as ScheduleItem[],
  scheduleB: [] as ScheduleItem[],
  overrides: {} as Record<string, DoseOverride>,
  surgery: defaultSurgery(),
  calibrationFactors: { Injection: 1.0, Oral: 1.0, Transdermal: 1.0, Sublingual: 1.0 },
  labHistory: {} as Record<string, unknown>,
};

function sanitizeSchedule(value: unknown): ScheduleItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is ScheduleItem => Boolean(item) && typeof item === "object")
    .map((item) => ({
      id: String(item.id ?? crypto.randomUUID().slice(0, 8)),
      drug_id: String(item.drug_id ?? ""),
      name: String(item.name ?? item.drug_id ?? ""),
      type: String(item.type ?? "PO"),
      dose: Number(item.dose ?? 0),
      interval: Number(item.interval ?? 1),
    }))
    .filter((item) => item.drug_id.length > 0);
}

export const useProjectStore = create<ProjectState>()(
  persist(
    (set, get) => ({
      ...INITIAL,

      setLang: (lang) => set({ lang }),
      agreeDisclaimer: () => set({ disclaimerAgreed: true }),

      setModule: (module) => {
        if (get().module === module) {
          return;
        }
        // Drugs belong to a module, so switching clears the schedules — the
        // Streamlit sidebar did the same.
        set({ module, scheduleA: [], scheduleB: [], overrides: {} });
      },

      updateProfile: (patch) => set((state) => ({ profile: { ...state.profile, ...patch } })),
      setStartDate: (startDate) => set({ startDate }),
      setCompareMode: (compareMode) => set({ compareMode }),

      addItem: (scenario, item) =>
        set((state) =>
          scenario === "A"
            ? { scheduleA: [...state.scheduleA, item] }
            : { scheduleB: [...state.scheduleB, item] },
        ),

      removeItem: (scenario, id) =>
        set((state) => {
          const overrides = Object.fromEntries(
            Object.entries(state.overrides).filter(([key]) => !key.startsWith(`${id}_`)),
          );
          return scenario === "A"
            ? { scheduleA: state.scheduleA.filter((item) => item.id !== id), overrides }
            : { scheduleB: state.scheduleB.filter((item) => item.id !== id), overrides };
        }),

      copyAToB: () => set((state) => ({ scheduleB: state.scheduleA.map((item) => ({ ...item })) })),

      setOverride: (key, override) =>
        set((state) => ({ overrides: { ...state.overrides, [key]: override } })),

      clearOverride: (key) =>
        set((state) => {
          const overrides = { ...state.overrides };
          delete overrides[key];
          return { overrides };
        }),

      clearOverrides: () => set({ overrides: {} }),

      setSurgery: (patch) => set((state) => ({ surgery: { ...state.surgery, ...patch } })),

      loadProject: (project) => {
        const v2 = project.pharmaframe_v2 ?? {};
        set((state) => ({
          profile: { ...DEFAULT_PROFILE, ...(project.profile ?? {}) },
          scheduleA: sanitizeSchedule(project.schedule),
          scheduleB: sanitizeSchedule(project.schedule_b),
          compareMode: Boolean(project.compare_mode),
          calibrationFactors: project.calibration_factors ?? state.calibrationFactors,
          labHistory: project.lab_history ?? {},
          module: v2.module ?? state.module,
          startDate: v2.start_date ?? state.startDate,
          overrides: v2.overrides ?? {},
          surgery: v2.surgery
            ? {
                enabled: v2.surgery.enabled,
                date: v2.surgery.date,
                stopDays: v2.surgery.stop_days,
                resumeDays: v2.surgery.resume_days,
              }
            : state.surgery,
          disclaimerAgreed: true,
        }));
      },

      toProjectFile: () => {
        const state = get();
        return {
          version: "2.0",
          timestamp: new Date().toISOString(),
          profile: state.profile,
          schedule: state.scheduleA,
          schedule_b: state.scheduleB,
          compare_mode: state.compareMode,
          calibration_factors: state.calibrationFactors,
          lab_history: state.labHistory,
          pharmaframe_v2: {
            module: state.module,
            start_date: state.startDate,
            overrides: state.overrides,
            surgery: {
              enabled: state.surgery.enabled,
              date: state.surgery.date,
              stop_days: state.surgery.stopDays,
              resume_days: state.surgery.resumeDays,
            },
          },
        };
      },

      reset: () => set({ ...INITIAL, surgery: defaultSurgery(), startDate: today() }),
    }),
    {
      name: "pharmaframe-project",
      version: 1,
      // Everything the user types stays in this browser; nothing is sent to the
      // Worker beyond the numbers a simulation needs.
      partialize: (state) => ({
        lang: state.lang,
        disclaimerAgreed: state.disclaimerAgreed,
        module: state.module,
        profile: state.profile,
        startDate: state.startDate,
        compareMode: state.compareMode,
        scheduleA: state.scheduleA,
        scheduleB: state.scheduleB,
        overrides: state.overrides,
        surgery: state.surgery,
        calibrationFactors: state.calibrationFactors,
        labHistory: state.labHistory,
      }),
    },
  ),
);

/** Profile in the shape the Worker's PK engine expects. */
export function toEnginePayload(profile: Required<ProfilePayload>) {
  return {
    name: profile.name,
    age: Number(profile.age),
    weight_kg: Number(profile.weight),
    height_cm: Number(profile.height),
    body_fat_pct: Number(profile.body_fat),
    egfr: Number(profile.egfr),
    ast_u_l: Number(profile.ast),
    alt_u_l: Number(profile.alt),
  };
}

export function bmiOf(profile: Required<ProfilePayload>): number {
  const height = Number(profile.height) / 100;
  if (!height) {
    return 0;
  }
  return Number(profile.weight) / height ** 2;
}
