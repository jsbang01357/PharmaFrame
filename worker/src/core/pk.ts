/**
 * Personalized pharmacokinetics.
 *
 * Ported from the Streamlit app's `core/pk_engine.py` (now legacy/streamlit).
 * One-compartment Bateman model with first-order absorption, superposed over
 * every dose, plus renal/hepatic clearance and Vd adjustments derived from the
 * patient's clinical values.
 *
 * The parity suite (worker/tests/parity.test.ts) pins this against the Python
 * engine, so keep the arithmetic — including its ordering — in step.
 */

import { DRUG_DB, type DrugPK } from "./drugDb";

export type PatientProfile = {
  name?: string;
  age?: number;
  weight_kg?: number;
  height_cm?: number;
  body_fat_pct?: number;
  egfr?: number;
  ast_u_l?: number;
  alt_u_l?: number;
};

export type DoseEvent = {
  drug_id: string;
  dose: number;
  time_h: number;
  route: string;
  event_type?: "scheduled" | "missed" | "delayed";
  delay_h?: number;
};

export type SimulationResult = {
  t_days: number[];
  concentration: number[];
};

const DEFAULT_PROFILE: Required<Pick<
  PatientProfile,
  "age" | "weight_kg" | "height_cm" | "body_fat_pct" | "egfr" | "ast_u_l" | "alt_u_l"
>> = {
  age: 25,
  weight_kg: 60.0,
  height_cm: 170.0,
  body_fat_pct: 22.0,
  egfr: 100.0,
  ast_u_l: 20.0,
  alt_u_l: 20.0,
};

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/** numpy.linspace(0, stop, num) with the endpoint included. */
function linspace(stop: number, num: number): Float64Array {
  const out = new Float64Array(num);
  if (num <= 1) {
    out[0] = 0;
    return out;
  }
  const step = stop / (num - 1);
  for (let i = 0; i < num; i += 1) {
    out[i] = i * step;
  }
  // numpy pins the last sample to `stop` exactly.
  out[num - 1] = stop;
  return out;
}

export class PKEngine {
  readonly patient: Required<typeof DEFAULT_PROFILE> & { name: string };

  constructor(profile: PatientProfile = {}) {
    this.patient = {
      name: profile.name ?? "Anonymous",
      age: profile.age ?? DEFAULT_PROFILE.age,
      weight_kg: profile.weight_kg ?? DEFAULT_PROFILE.weight_kg,
      height_cm: profile.height_cm ?? DEFAULT_PROFILE.height_cm,
      body_fat_pct: profile.body_fat_pct ?? DEFAULT_PROFILE.body_fat_pct,
      egfr: profile.egfr ?? DEFAULT_PROFILE.egfr,
      ast_u_l: profile.ast_u_l ?? DEFAULT_PROFILE.ast_u_l,
      alt_u_l: profile.alt_u_l ?? DEFAULT_PROFILE.alt_u_l,
    };
  }

  get bmi(): number {
    return this.patient.weight_kg / (this.patient.height_cm / 100) ** 2;
  }

  /**
   * Newton-Raphson inversion of t_max = (ln ka - ln ke) / (ka - ke).
   *
   * A one-compartment model can only reach a peak time below 1/ke: as ka falls
   * towards ke, t_max rises towards 1/ke, and no ka > ke produces a later peak.
   * When the drug data asks for an unreachable t_max (aspirin: t_max 1 h with a
   * 0.3 h half-life) the Python engine let Newton run past the root and leaned
   * on its `ka <= ke` guard, so whether it returned ke + 0.01 or a ka within an
   * ulp of ke came down to rounding — and a ka that close to ke makes the
   * Bateman coefficient divide by ~1e-12. The port decides it up front instead.
   */
  solveKaNewton(tPeak: number, ke: number): number {
    if (tPeak <= 0) {
      return 100.0;
    }
    if (tPeak * ke >= 1.0) {
      return ke + 0.01;
    }

    let ka = 1.0 / (tPeak / 2.5);
    if (ka <= ke) {
      ka = ke * 2.0;
    }

    for (let i = 0; i < 15; i += 1) {
      if (ka <= 1e-5) {
        ka = 1e-5;
      }
      const fVal = tPeak * (ka - ke) - (Math.log(ka) - Math.log(ke));
      const fPrime = tPeak - 1.0 / ka;
      if (Math.abs(fPrime) < 1e-7) {
        break;
      }
      const delta = fVal / fPrime;
      ka = ka - delta;
      if (Math.abs(delta) < 1e-5) {
        break;
      }
    }

    if (ka <= ke) {
      ka = ke + 0.01;
    }
    return ka;
  }

  /** ke and Vd adjusted for renal function, liver enzymes and body composition. */
  getAdjustedParams(drug: DrugPK, route: string): { ka: number; ke: number; vdConst: number } {
    const keBase = Math.log(2) / drug.half_life_h;
    const routeInfo = drug.routes[route];

    let renalClFactor = 1.0;
    if (drug.renal_elimination_fraction > 0) {
      if (this.patient.egfr < 90) {
        renalClFactor = Math.max(0.1, this.patient.egfr / 90.0);
      }
    }

    let hepaticClFactor = 1.0;
    if (drug.hepatic_elimination_fraction > 0) {
      const limit = 40.0;
      const worstLft = Math.max(this.patient.ast_u_l, this.patient.alt_u_l);
      if (worstLft > limit) {
        const excess = Math.min(worstLft - limit, 200.0);
        hepaticClFactor = 1.0 - (excess / 200.0) * 0.5;
        hepaticClFactor = Math.max(0.2, hepaticClFactor);
      }
    }

    const otherFraction = Math.max(
      0.0,
      1.0 - drug.renal_elimination_fraction - drug.hepatic_elimination_fraction,
    );
    const totalClFactor =
      drug.renal_elimination_fraction * renalClFactor +
      drug.hepatic_elimination_fraction * hepaticClFactor +
      otherFraction;

    const keAdj = keBase * totalClFactor;

    const baselineBmi = 22.0;
    const bmiRatio = this.bmi / baselineBmi;

    let vdAdjFactor: number;
    if (routeInfo.vd_const > 1.0) {
      vdAdjFactor = 1.0 + (this.patient.body_fat_pct - 22.0) * 0.01;
    } else {
      vdAdjFactor = 1.0 + (bmiRatio - 1.0) * 0.5;
    }

    vdAdjFactor = clamp(vdAdjFactor, 0.8, 1.5);
    const adjustedVdConst = routeInfo.vd_const * vdAdjFactor;

    const kaAdj = this.solveKaNewton(routeInfo.t_max_h, keAdj);

    return { ka: kaAdj, ke: keAdj, vdConst: adjustedVdConst };
  }

  /** Bateman function: concentration in dose-unit / L. */
  batemanAt(
    t: number,
    dose: number,
    ka: number,
    ke: number,
    f: number,
    esterFactor: number,
    vdConst: number,
  ): number {
    const totalVolume = this.patient.weight_kg * vdConst;
    const effectiveDose = dose * f * esterFactor;

    const kaSafe = ka === ke ? ke + 1e-5 : ka;
    const coefficient = (effectiveDose * kaSafe) / (totalVolume * (kaSafe - ke));
    const conc = coefficient * (Math.exp(-ke * t) - Math.exp(-kaSafe * t));
    return Math.max(conc, 0);
  }

  /** Superpose every dose event over a `days`-long grid of `resolution` points per day. */
  simulate(events: DoseEvent[], days = 30, resolution = 100): SimulationResult {
    const totalHours = days * 24;
    const numPoints = Math.trunc(days * resolution);
    const tHours = linspace(totalHours, numPoints);
    const totalConc = new Float64Array(numPoints);

    if (!events.length) {
      return {
        t_days: Array.from(tHours, (h) => h / 24),
        concentration: Array.from(totalConc),
      };
    }

    for (const event of events) {
      const drug = DRUG_DB[event.drug_id];
      if (!drug) {
        continue;
      }
      const routeInfo = drug.routes[event.route];
      if (!routeInfo) {
        continue;
      }

      const eventType = event.event_type ?? "scheduled";
      if (eventType === "missed") {
        continue;
      }

      const { ka, ke, vdConst } = this.getAdjustedParams(drug, event.route);

      let actualTime = event.time_h;
      if (eventType === "delayed") {
        actualTime += event.delay_h ?? 0.0;
      }

      for (let i = 0; i < numPoints; i += 1) {
        const shifted = tHours[i] - actualTime;
        if (shifted < 0) {
          continue;
        }
        totalConc[i] += this.batemanAt(
          shifted,
          event.dose,
          ka,
          ke,
          routeInfo.bioavailability,
          drug.ester_factor,
          vdConst,
        );
      }
    }

    return {
      t_days: Array.from(tHours, (h) => h / 24),
      concentration: Array.from(totalConc),
    };
  }
}
