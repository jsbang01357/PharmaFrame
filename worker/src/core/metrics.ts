/**
 * Summary statistics for a concentration curve.
 *
 * Ported from the Streamlit app's `utils/utils.py` (now legacy/streamlit) and
 * pinned by the parity suite.
 */

export type Stats = {
  peak: number;
  trough: number;
  avg: number;
  fluctuation: number;
  max_slope: number;
};

const ZERO_STATS: Stats = { peak: 0, trough: 0, avg: 0, fluctuation: 0, max_slope: 0 };

export function calculateStats(concentration: number[], tDays?: number[] | null): Stats {
  if (!concentration.length) {
    return { ...ZERO_STATS };
  }

  let peak = -Infinity;
  for (const value of concentration) {
    if (value > peak) {
      peak = value;
    }
  }
  if (peak <= 0) {
    return { ...ZERO_STATS };
  }

  let maxSlope = 0;
  if (tDays && tDays.length > 1) {
    for (let i = 1; i < concentration.length; i += 1) {
      let dt = tDays[i] - tDays[i - 1];
      if (dt === 0) {
        dt = 1e-9;
      }
      const slope = Math.abs((concentration[i] - concentration[i - 1]) / dt);
      if (slope > maxSlope) {
        maxSlope = slope;
      }
    }
  }

  // Steady state is approximated by the back half of the window: dosing
  // intervals vary too much across modules to detect the first peak reliably.
  const startIdx = Math.floor(concentration.length / 2);
  let steady = concentration.slice(startIdx);
  if (!steady.length) {
    steady = concentration;
  }

  let trough = Infinity;
  let sum = 0;
  for (const value of steady) {
    if (value < trough) {
      trough = value;
    }
    sum += value;
  }
  const avg = sum / steady.length;
  const fluctuation = avg > 0 ? ((peak - trough) / avg) * 100 : 0;

  return { peak, trough, avg, fluctuation, max_slope: maxSlope };
}

/** RMSE between the predicted curve and measured lab points, matched by nearest day. */
export function calculateRmse(
  tDays: number[],
  concentration: number[],
  labPoints: Array<[number, number]>,
): number | null {
  if (!labPoints.length) {
    return null;
  }

  const squared: number[] = [];
  for (const [day, value] of labPoints) {
    let bestIdx = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < tDays.length; i += 1) {
      const distance = Math.abs(tDays[i] - day);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIdx = i;
      }
    }
    squared.push((concentration[bestIdx] - value) ** 2);
  }

  if (!squared.length) {
    return null;
  }
  const mean = squared.reduce((acc, value) => acc + value, 0) / squared.length;
  return Math.sqrt(mean);
}

export type MissedDoseAdvice = {
  action: "TAKE_NOW" | "SKIP";
  code: "overdue" | "too_close" | "take_now";
  next_scheduled: string;
};

/**
 * 50% rule for a missed dose: if less than half the interval remains before the
 * next scheduled dose, skip this one.
 */
export function missedDoseAdvice(
  lastDoseIso: string,
  intervalDays: number,
  currentIso: string,
): MissedDoseAdvice {
  const lastDose = new Date(lastDoseIso).getTime();
  const current = new Date(currentIso).getTime();
  const intervalMs = intervalDays * 24 * 60 * 60 * 1000;
  const nextScheduled = lastDose + intervalMs;
  const remaining = nextScheduled - current;
  const nextIso = new Date(nextScheduled).toISOString();

  if (remaining < 0) {
    return { action: "TAKE_NOW", code: "overdue", next_scheduled: nextIso };
  }
  if (remaining < intervalMs / 2) {
    return { action: "SKIP", code: "too_close", next_scheduled: nextIso };
  }
  return { action: "TAKE_NOW", code: "take_now", next_scheduled: nextIso };
}
