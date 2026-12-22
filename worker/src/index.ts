/**
 * PharmaFrame Cloudflare Worker.
 *
 * One Worker serves the built React SPA from static assets and answers `/api`,
 * replacing the Streamlit app in legacy/streamlit. The pharmacokinetics,
 * schedule expansion and summary statistics all run here in TypeScript; the
 * parity suite checks them against the Python engine they were ported from.
 *
 * There is no PDF endpoint: reportlab cannot run on Workers, so the client
 * exports a print-ready HTML report instead. No patient data is stored here —
 * every request is stateless and the browser keeps the project file.
 */

import {
  CATEGORIES,
  CATEGORY_LABELS,
  DRUG_DB,
  ROUTE_LABELS,
  listDrugs,
} from "./core/drugDb";
import { calculateRmse, calculateStats, missedDoseAdvice, type Stats } from "./core/metrics";
import { PKEngine, type PatientProfile } from "./core/pk";
import { expandSchedule, type Cessation, type DoseOverride, type ScheduleItem } from "./core/schedule";

export type Env = {
  ASSETS: Fetcher;
};

const APP_NAME = "PharmaFrame";
const APP_VERSION = "2.0.0";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function badRequest(detail: string): Response {
  return json({ detail }, 400);
}

type SimulationRequest = {
  profile?: PatientProfile;
  schedule?: ScheduleItem[];
  schedule_b?: ScheduleItem[] | null;
  days?: number;
  calc_days?: number | null;
  resolution?: number;
  overrides?: Record<string, DoseOverride>;
  cessation?: Cessation | null;
  lab_points?: Array<[number, number]> | null;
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

function clampInt(value: number, low: number, high: number, fallback: number): number {
  const parsed = Math.trunc(Number(value));
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(Math.max(parsed, low), high);
}

function runSimulation(body: SimulationRequest): SimulationResponse {
  const schedule = body.schedule ?? [];
  const scheduleB = body.schedule_b ?? null;
  const days = clampInt(body.days ?? 30, 1, 365, 30);
  const resolution = clampInt(body.resolution ?? 24, 2, 240, 24);

  // The Streamlit app always simulated a longer window than it showed so that
  // steady state is reached before the summary statistics are taken.
  const requestedCalc = body.calc_days ?? Math.max(days, 180);
  const calcDays = clampInt(requestedCalc, days, 730, Math.max(days, 180));

  const engine = new PKEngine(body.profile ?? {});
  const overrides = body.overrides ?? {};
  const cessation = body.cessation ?? null;

  const full = engine.simulate(
    expandSchedule(schedule, calcDays, overrides, cessation),
    calcDays,
    resolution,
  );
  const fullB = scheduleB?.length
    ? engine.simulate(expandSchedule(scheduleB, calcDays, overrides, cessation), calcDays, resolution)
    : null;

  // Summary over the steady-state portion of the calculated window.
  const steadyFrom = Math.min(30, days / 2);
  const steadyIdx: number[] = [];
  for (let i = 0; i < full.t_days.length; i += 1) {
    if (full.t_days[i] >= steadyFrom) {
      steadyIdx.push(i);
    }
  }
  const pick = (values: number[]) =>
    steadyIdx.length ? steadyIdx.map((i) => values[i]) : values;

  const statsT = pick(full.t_days);
  const stats = calculateStats(pick(full.concentration), statsT);
  const statsB = fullB ? calculateStats(pick(fullB.concentration), statsT) : null;

  // View window.
  const viewIdx: number[] = [];
  for (let i = 0; i < full.t_days.length; i += 1) {
    if (full.t_days[i] <= days) {
      viewIdx.push(i);
    }
  }
  const tView = viewIdx.map((i) => full.t_days[i]);
  const cView = viewIdx.map((i) => full.concentration[i]);
  const cViewB = fullB ? viewIdx.map((i) => fullB.concentration[i]) : null;

  const rmse = body.lab_points?.length ? calculateRmse(tView, cView, body.lab_points) : null;

  return {
    t_days: tView,
    concentration: cView,
    concentration_b: cViewB,
    stats,
    stats_b: statsB,
    rmse,
    days,
    calc_days: calcDays,
    resolution,
  };
}

function handleSimulate(body: SimulationRequest): Response {
  const all = [...(body.schedule ?? []), ...(body.schedule_b ?? [])];
  const unknownDrugs = [...new Set(all.filter((item) => !DRUG_DB[item.drug_id]).map((i) => i.drug_id))];
  if (unknownDrugs.length) {
    return badRequest(`Unknown drug ids: ${unknownDrugs.sort().join(", ")}`);
  }
  const unknownRoutes = [
    ...new Set(
      all
        .filter((item) => DRUG_DB[item.drug_id] && !DRUG_DB[item.drug_id].routes[item.type])
        .map((item) => `${item.drug_id}:${item.type}`),
    ),
  ];
  if (unknownRoutes.length) {
    return badRequest(`Unknown routes: ${unknownRoutes.sort().join(", ")}`);
  }
  if (body.cessation && body.cessation.resume_day < body.cessation.stop_day) {
    return badRequest("cessation.resume_day must not precede cessation.stop_day");
  }
  return json(runSimulation(body));
}

type MissedDoseRequest = {
  last_dose?: string;
  interval_days?: number;
  now?: string | null;
};

function handleMissedDose(body: MissedDoseRequest): Response {
  if (!body.last_dose || !body.interval_days) {
    return badRequest("last_dose and interval_days are required");
  }
  const lastDose = new Date(body.last_dose);
  if (Number.isNaN(lastDose.getTime())) {
    return badRequest("last_dose must be an ISO timestamp");
  }
  const now = body.now ?? new Date().toISOString();
  return json(missedDoseAdvice(lastDose.toISOString(), Number(body.interval_days), now));
}

async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

async function handleApi(request: Request, url: URL): Promise<Response> {
  const path = url.pathname;

  if (path === "/health" || path === "/api/health") {
    return json({ status: "ok", app: APP_NAME, version: APP_VERSION });
  }

  if (path === "/api/modules" && request.method === "GET") {
    return json({
      modules: CATEGORIES.map((category) => ({
        id: category,
        label: CATEGORY_LABELS[category] ?? { ko: category, en: category },
        drug_count: listDrugs(category).length,
      })),
      route_labels: ROUTE_LABELS,
    });
  }

  if (path === "/api/drugs" && request.method === "GET") {
    const category = url.searchParams.get("module");
    if (category && !CATEGORIES.includes(category)) {
      return badRequest(`Unknown module: ${category}`);
    }
    return json({ drugs: listDrugs(category) });
  }

  if (path === "/api/simulate" && request.method === "POST") {
    const body = await readJson<SimulationRequest>(request);
    if (!body) {
      return badRequest("Body must be JSON");
    }
    return handleSimulate(body);
  }

  if (path === "/api/missed-dose" && request.method === "POST") {
    const body = await readJson<MissedDoseRequest>(request);
    if (!body) {
      return badRequest("Body must be JSON");
    }
    return handleMissedDose(body);
  }

  return json({ detail: "Not found" }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health" || url.pathname.startsWith("/api/")) {
      return handleApi(request, url);
    }

    return env.ASSETS.fetch(request);
  },
};
