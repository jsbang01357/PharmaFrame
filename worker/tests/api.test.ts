/**
 * Worker API tests. `env.ASSETS` is stubbed, so only the `/api` surface runs.
 */

import { describe, expect, it } from "vitest";

import worker, { type Env } from "../src/index";
import { missedDoseAdvice } from "../src/core/metrics";

const env = {
  ASSETS: {
    fetch: async () => new Response("<!doctype html><title>spa</title>", {
      headers: { "Content-Type": "text/html" },
    }),
  },
} as unknown as Env;

function get(path: string) {
  return worker.fetch(new Request(`https://pharmaframe.test${path}`), env);
}

function post(path: string, body: unknown) {
  return worker.fetch(
    new Request(`https://pharmaframe.test${path}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
    env,
  );
}

const SCHEDULE = [
  { id: "s1", drug_id: "levothyroxine", type: "PO", dose: 100, interval: 1 },
];

describe("worker API", () => {
  it("reports health", async () => {
    const response = await get("/api/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ok", app: "PharmaFrame" });
  });

  it("lists clinical modules with drug counts", async () => {
    const payload = (await (await get("/api/modules")).json()) as {
      modules: Array<{ id: string; drug_count: number; label: { ko: string } }>;
    };
    const thyroid = payload.modules.find((module) => module.id === "thyroid");
    expect(thyroid?.drug_count).toBe(2);
    expect(thyroid?.label.ko).toBe("갑상선 질환");
  });

  it("filters drugs by module", async () => {
    const payload = (await (await get("/api/drugs?module=opioids")).json()) as {
      drugs: Array<{ id: string }>;
    };
    expect(payload.drugs.map((drug) => drug.id).sort()).toEqual(["morphine_po", "oxycodone_po"]);
  });

  it("rejects an unknown module", async () => {
    expect((await get("/api/drugs?module=nope")).status).toBe(400);
  });

  it("simulates a schedule and summarises it", async () => {
    const response = await post("/api/simulate", { schedule: SCHEDULE, days: 30 });
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      t_days: number[];
      concentration: number[];
      stats: { peak: number; trough: number };
      calc_days: number;
      concentration_b: number[] | null;
    };
    expect(payload.calc_days).toBe(180);
    expect(payload.t_days[0]).toBe(0);
    expect(payload.t_days[payload.t_days.length - 1]).toBeLessThanOrEqual(30);
    expect(payload.stats.peak).toBeGreaterThan(0);
    expect(payload.stats.trough).toBeGreaterThan(0);
    expect(payload.concentration_b).toBeNull();
  });

  it("returns a second curve in compare mode", async () => {
    const payload = (await (
      await post("/api/simulate", {
        schedule: SCHEDULE,
        schedule_b: [{ id: "s2", drug_id: "levothyroxine", type: "PO", dose: 150, interval: 1 }],
        days: 30,
      })
    ).json()) as { concentration: number[]; concentration_b: number[]; stats_b: { peak: number } };

    expect(payload.concentration_b.length).toBe(payload.concentration.length);
    // Same drug at 1.5x the dose scales linearly in a one-compartment model.
    expect(payload.stats_b.peak).toBeGreaterThan(0);
    expect(payload.concentration_b[100] / payload.concentration[100]).toBeCloseTo(1.5, 9);
  });

  it("drops doses inside a cessation window", async () => {
    const base = (await (await post("/api/simulate", { schedule: SCHEDULE, days: 45 })).json()) as {
      concentration: number[];
      t_days: number[];
    };
    const stopped = (await (
      await post("/api/simulate", {
        schedule: SCHEDULE,
        days: 45,
        cessation: { stop_day: 10, resume_day: 17 },
      })
    ).json()) as { concentration: number[]; t_days: number[] };

    const atDay16 = stopped.t_days.findIndex((day) => day >= 16);
    expect(stopped.concentration[atDay16]).toBeLessThan(base.concentration[atDay16]);
    // Before the stop day the two runs are identical.
    const atDay5 = stopped.t_days.findIndex((day) => day >= 5);
    expect(stopped.concentration[atDay5]).toBeCloseTo(base.concentration[atDay5], 9);
  });

  it("honours per-dose overrides", async () => {
    const missed = (await (
      await post("/api/simulate", {
        schedule: SCHEDULE,
        days: 10,
        overrides: { s1_3: { type: "missed" } },
      })
    ).json()) as { concentration: number[] };
    const scheduled = (await (await post("/api/simulate", { schedule: SCHEDULE, days: 10 })).json()) as {
      concentration: number[];
    };
    expect(missed.concentration[100]).toBeLessThan(scheduled.concentration[100]);
  });

  it("rejects unknown drugs and routes", async () => {
    const unknownDrug = await post("/api/simulate", {
      schedule: [{ id: "x", drug_id: "nope", type: "PO", dose: 1, interval: 1 }],
    });
    expect(unknownDrug.status).toBe(400);
    expect(await unknownDrug.text()).toContain("Unknown drug ids");

    const unknownRoute = await post("/api/simulate", {
      schedule: [{ id: "x", drug_id: "levothyroxine", type: "IM", dose: 1, interval: 1 }],
    });
    expect(unknownRoute.status).toBe(400);
    expect(await unknownRoute.text()).toContain("Unknown routes");
  });

  it("rejects a cessation window that ends before it starts", async () => {
    const response = await post("/api/simulate", {
      schedule: SCHEDULE,
      cessation: { stop_day: 20, resume_day: 10 },
    });
    expect(response.status).toBe(400);
  });

  it("applies the 50% rule to a missed dose", async () => {
    const soon = (await (
      await post("/api/missed-dose", {
        last_dose: "2026-01-01T08:00:00Z",
        interval_days: 1,
        now: "2026-01-01T22:00:00Z",
      })
    ).json()) as { action: string; code: string };
    expect(soon).toMatchObject({ action: "SKIP", code: "too_close" });

    const early = missedDoseAdvice("2026-01-01T08:00:00Z", 1, "2026-01-01T12:00:00Z");
    expect(early).toMatchObject({ action: "TAKE_NOW", code: "take_now" });

    const overdue = missedDoseAdvice("2026-01-01T08:00:00Z", 1, "2026-01-03T12:00:00Z");
    expect(overdue).toMatchObject({ action: "TAKE_NOW", code: "overdue" });
  });

  it("falls through to the SPA for non-API paths", async () => {
    const response = await get("/procedure");
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("spa");
  });
});
