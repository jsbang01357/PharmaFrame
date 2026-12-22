import { useMemo, useState } from "react";

import { PkChart } from "../components/PkChart";
import { useSimulation } from "../hooks/useSimulation";
import { useI18n } from "../i18n";
import { toEnginePayload, useProjectStore } from "../store/projectStore";
import type { Stats } from "../types/api";

function Metric({ label, value, suffix = "", delta }: { label: string; value: number; suffix?: string; delta?: number }) {
  return (
    <div className="metric-card">
      <p className="eyebrow">{label}</p>
      <strong>
        {value.toPrecision(4)}
        {suffix}
      </strong>
      {delta !== undefined ? (
        <p className={delta >= 0 ? "status-pill status-pill--ok" : "status-pill status-pill--warn"}>
          {delta >= 0 ? "+" : ""}
          {delta.toPrecision(3)}
          {suffix}
        </p>
      ) : null}
    </div>
  );
}

function MetricRow({ stats, copy, compare }: { stats: Stats; copy: ReturnType<typeof useI18n>["copy"]; compare?: Stats }) {
  return (
    <div className="metric-grid">
      <Metric label={copy.sim.peak} value={stats.peak} delta={compare ? stats.peak - compare.peak : undefined} />
      <Metric label={copy.sim.trough} value={stats.trough} delta={compare ? stats.trough - compare.trough : undefined} />
      <Metric label={copy.sim.avg} value={stats.avg} delta={compare ? stats.avg - compare.avg : undefined} />
      <Metric
        label={copy.sim.fluctuation}
        value={stats.fluctuation}
        suffix="%"
        delta={compare ? stats.fluctuation - compare.fluctuation : undefined}
      />
    </div>
  );
}

export function SimulatorPage() {
  const { copy } = useI18n();
  const store = useProjectStore();
  const [days, setDays] = useState(30);
  const [intensive, setIntensive] = useState(false);

  // Override editor state.
  const [targetId, setTargetId] = useState<string>("");
  const [doseNumber, setDoseNumber] = useState(1);
  const [overrideType, setOverrideType] = useState<"delayed" | "missed">("delayed");
  const [delayHours, setDelayHours] = useState(12);

  const schedule = store.scheduleA;
  const target = schedule.find((item) => item.id === targetId) ?? schedule[0];
  const maxDoses = target ? Math.trunc(days / target.interval) + 1 : 1;

  const request = useMemo(() => {
    if (!schedule.length) {
      return null;
    }
    return {
      profile: toEnginePayload(store.profile),
      schedule,
      schedule_b: store.compareMode ? store.scheduleB : null,
      days,
      resolution: 24,
      overrides: store.overrides,
    };
  }, [schedule, store.compareMode, store.scheduleB, store.profile, store.overrides, days]);

  const { data, error, loading } = useSimulation(request);

  if (!schedule.length) {
    return <p className="callout">{copy.sim.noSchedule}</p>;
  }

  // "Focus on the last 48 hours" trims the view to the final two days.
  let tDays = data?.t_days ?? [];
  let concentration = data?.concentration ?? [];
  let concentrationB = data?.concentration_b ?? null;
  if (intensive && tDays.length) {
    const from = days - 2;
    const firstIdx = tDays.findIndex((day) => day >= from);
    if (firstIdx > 0) {
      tDays = tDays.slice(firstIdx);
      concentration = concentration.slice(firstIdx);
      concentrationB = concentrationB ? concentrationB.slice(firstIdx) : null;
    }
  }

  return (
    <section className="stack">
      <div className="panel panel--wide">
        <div className="form-grid">
          <label>
            {copy.sim.duration}
            <input
              type="range"
              min={7}
              max={365}
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
            />
            <span className="muted">{days}</span>
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={intensive} onChange={(event) => setIntensive(event.target.checked)} />
            {copy.sim.intensive}
          </label>
        </div>
      </div>

      <details className="panel panel--wide">
        <summary>⏱️ {copy.sim.overrideTitle}</summary>
        <p className="muted">{copy.sim.overrideHint}</p>
        <div className="form-grid">
          <label>
            {copy.sim.targetDrug}
            <select value={target?.id ?? ""} onChange={(event) => setTargetId(event.target.value)}>
              {schedule.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.dose})
                </option>
              ))}
            </select>
          </label>
          <label>
            {copy.sim.doseNumber}
            <input
              type="number"
              min={1}
              max={maxDoses}
              value={doseNumber}
              onChange={(event) => setDoseNumber(Number(event.target.value))}
            />
          </label>
          <label>
            {copy.sim.state}
            <select
              value={overrideType}
              onChange={(event) => setOverrideType(event.target.value as "delayed" | "missed")}
            >
              <option value="delayed">{copy.sim.delayed}</option>
              <option value="missed">{copy.sim.missed}</option>
            </select>
          </label>
          {overrideType === "delayed" ? (
            <label>
              {copy.sim.delayHours}
              <input
                type="number"
                min={0.5}
                step={1}
                value={delayHours}
                onChange={(event) => setDelayHours(Number(event.target.value))}
              />
            </label>
          ) : null}
        </div>
        <button
          type="button"
          className="button button--compact"
          onClick={() => {
            if (!target) {
              return;
            }
            store.setOverride(`${target.id}_${doseNumber}`, {
              type: overrideType,
              delay_h: overrideType === "delayed" ? delayHours : 0,
            });
          }}
        >
          {copy.sim.apply}
        </button>

        {Object.keys(store.overrides).length > 0 ? (
          <div className="section-gap">
            <p className="section-heading">{copy.sim.applied}</p>
            {Object.entries(store.overrides).map(([key, override]) => {
              const [itemId, number] = [key.slice(0, key.lastIndexOf("_")), key.slice(key.lastIndexOf("_") + 1)];
              const item = schedule.find((entry) => entry.id === itemId);
              return (
                <div className="list-row" key={key}>
                  <span>
                    <strong>{item?.name ?? itemId}</strong> · {number}
                    {" · "}
                    {override.type === "missed"
                      ? copy.sim.missedLabel
                      : `${override.delay_h ?? 0}${copy.sim.delayLabel}`}
                  </span>
                  <button
                    type="button"
                    className="button button--ghost button--compact"
                    onClick={() => store.clearOverride(key)}
                  >
                    {copy.sidebar.remove}
                  </button>
                </div>
              );
            })}
            <button type="button" className="button button--ghost button--compact" onClick={store.clearOverrides}>
              {copy.sim.clearAll}
            </button>
          </div>
        ) : null}
      </details>

      {error ? <p className="error-text">{error}</p> : null}

      {data ? (
        <>
          <PkChart
            tDays={tDays}
            concentration={concentration}
            concentrationB={store.compareMode ? concentrationB : null}
            startDate={store.startDate}
            compact={intensive}
          />

          <div className="panel panel--wide">
            <p className="section-heading">{copy.sim.metrics}</p>
            <p className="muted">{copy.sim.metricsHint}</p>
            <MetricRow stats={data.stats} copy={copy} />

            {store.compareMode && data.stats_b ? (
              <>
                <p className="section-heading section-gap">{copy.sim.scenarioBMetrics}</p>
                <MetricRow stats={data.stats_b} copy={copy} compare={data.stats} />
              </>
            ) : null}
          </div>
        </>
      ) : (
        <p className="muted">{loading ? "…" : ""}</p>
      )}
    </section>
  );
}
