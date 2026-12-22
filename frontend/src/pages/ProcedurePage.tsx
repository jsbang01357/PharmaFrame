import { useMemo, useState } from "react";

import { PkChart } from "../components/PkChart";
import { useSimulation } from "../hooks/useSimulation";
import { useI18n } from "../i18n";
import { toEnginePayload, useProjectStore } from "../store/projectStore";

function daysBetween(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00`).getTime();
  const to = new Date(`${toIso}T00:00:00`).getTime();
  return Math.round((to - from) / (24 * 60 * 60 * 1000));
}

function valueAtDay(tDays: number[], values: number[], day: number): number | null {
  if (!tDays.length) {
    return null;
  }
  let bestIdx = -1;
  let bestDistance = Infinity;
  tDays.forEach((value, index) => {
    const distance = Math.abs(value - day);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIdx = index;
    }
  });
  return bestIdx >= 0 ? values[bestIdx] : null;
}

export function ProcedurePage() {
  const { copy } = useI18n();
  const store = useProjectStore();
  const [viewDays, setViewDays] = useState(60);

  const schedule = store.scheduleA;
  const surgery = store.surgery;

  const surgeryDay = daysBetween(store.startDate, surgery.date);
  const stopDay = surgeryDay - surgery.stopDays;
  const resumeDay = surgeryDay + surgery.resumeDays;
  const stopDayClamped = Math.max(0, stopDay);

  const request = useMemo(() => {
    if (!schedule.length || !surgery.enabled) {
      return null;
    }
    return {
      profile: toEnginePayload(store.profile),
      schedule,
      days: viewDays,
      calc_days: Math.max(viewDays, resumeDay + 30),
      resolution: 24,
      cessation: { stop_day: stopDayClamped, resume_day: Math.max(stopDayClamped, resumeDay) },
    };
  }, [schedule, surgery.enabled, store.profile, viewDays, resumeDay, stopDayClamped]);

  const { data, error } = useSimulation(request);

  if (!schedule.length) {
    return <p className="callout">{copy.sim.noSchedule}</p>;
  }

  const stopDate = new Date(`${surgery.date}T00:00:00`);
  stopDate.setDate(stopDate.getDate() - surgery.stopDays);
  const resumeDate = new Date(`${surgery.date}T00:00:00`);
  resumeDate.setDate(resumeDate.getDate() + surgery.resumeDays);

  const residual = data ? valueAtDay(data.t_days, data.concentration, surgeryDay) : null;
  const afterResume = data ? valueAtDay(data.t_days, data.concentration, resumeDay + 7) : null;

  return (
    <section className="stack">
      <p className="muted">{copy.procedure.intro}</p>

      <div className="panel panel--wide">
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={surgery.enabled}
            onChange={(event) => store.setSurgery({ enabled: event.target.checked })}
          />
          {copy.procedure.enable}
        </label>

        {!surgery.enabled ? (
          <p className="muted">{copy.procedure.disabled}</p>
        ) : (
          <>
            <p className="section-heading">{copy.procedure.scheduleTitle}</p>
            <div className="form-grid">
              <label>
                {copy.procedure.surgeryDate}
                <input
                  type="date"
                  value={surgery.date}
                  onChange={(event) => store.setSurgery({ date: event.target.value })}
                />
              </label>
              <label>
                {copy.procedure.stopDays}
                <input
                  type="number"
                  min={0}
                  value={surgery.stopDays}
                  onChange={(event) => store.setSurgery({ stopDays: Number(event.target.value) })}
                />
              </label>
              <label>
                {copy.procedure.resumeDays}
                <input
                  type="number"
                  min={0}
                  value={surgery.resumeDays}
                  onChange={(event) => store.setSurgery({ resumeDays: Number(event.target.value) })}
                />
              </label>
              <label>
                {copy.procedure.viewDuration}
                <input
                  type="number"
                  min={14}
                  max={365}
                  value={viewDays}
                  onChange={(event) => setViewDays(Number(event.target.value))}
                />
              </label>
            </div>

            <p className="muted">
              {copy.procedure.window}: {stopDate.toISOString().slice(0, 10)} ~{" "}
              {resumeDate.toISOString().slice(0, 10)}
            </p>
            {stopDay < 0 ? <p className="alert-card alert-card--medium">{copy.procedure.pastWarning}</p> : null}
          </>
        )}
      </div>

      {error ? <p className="error-text">{error}</p> : null}

      {surgery.enabled && data ? (
        <>
          <PkChart
            tDays={data.t_days}
            concentration={data.concentration}
            startDate={store.startDate}
            cessation={{
              stopDay: stopDayClamped,
              resumeDay: Math.max(stopDayClamped, resumeDay),
              surgeryDay,
            }}
          />

          <div className="metric-grid metric-grid--compact">
            <div className="metric-card">
              <p className="eyebrow">{copy.procedure.residual}</p>
              <strong>{residual !== null ? residual.toPrecision(4) : "—"}</strong>
            </div>
            <div className="metric-card">
              <p className="eyebrow">{copy.procedure.resumeLevel}</p>
              <strong>{afterResume !== null ? afterResume.toPrecision(4) : "—"}</strong>
            </div>
          </div>

          <p className="callout">{copy.procedure.note}</p>
        </>
      ) : null}
    </section>
  );
}
