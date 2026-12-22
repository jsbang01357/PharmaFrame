/**
 * Schedule -> dose events.
 *
 * Ported from `ui/simulation_tab.py::run_simulation_cached` and
 * `ui/procedure_tab.py` (now legacy/streamlit): each schedule item repeats every
 * `interval` days until the end of the window, and per-dose overrides or a
 * cessation window turn individual doses into missed/delayed events.
 */

import type { DoseEvent } from "./pk";

export type ScheduleItem = {
  id: string;
  drug_id: string;
  name?: string;
  /** Route key as stored by the legacy app: `type` holds the route (PO, IM, ...). */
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

export function expandSchedule(
  schedule: ScheduleItem[],
  days: number,
  overrides: Record<string, DoseOverride> = {},
  cessation: Cessation | null = null,
): DoseEvent[] {
  const events: DoseEvent[] = [];
  const maxTimeH = days * 24.0;

  for (const item of schedule) {
    const interval = Number(item.interval);
    if (!Number.isFinite(interval) || interval <= 0) {
      continue;
    }

    let currentTimeH = 0.0;
    let doseNumber = 1;

    while (currentTimeH <= maxTimeH) {
      let eventType: DoseEvent["event_type"] = "scheduled";
      let delayH = 0.0;

      if (cessation) {
        const stopH = cessation.stop_day * 24.0;
        const resumeH = cessation.resume_day * 24.0;
        if (currentTimeH >= stopH && currentTimeH < resumeH) {
          eventType = "missed";
        }
      }

      const override = overrides[`${item.id}_${doseNumber}`];
      if (override) {
        eventType = override.type;
        delayH = override.delay_h ?? 0.0;
      }

      events.push({
        drug_id: item.drug_id,
        dose: Number(item.dose),
        time_h: currentTimeH,
        route: item.type,
        event_type: eventType,
        delay_h: delayH,
      });

      currentTimeH += interval * 24.0;
      doseNumber += 1;
    }
  }

  return events;
}

/** Dose count a schedule item reaches within `days`, for the override picker. */
export function doseCount(interval: number, days: number): number {
  if (!Number.isFinite(interval) || interval <= 0) {
    return 1;
  }
  return Math.trunc(days / interval) + 1;
}
