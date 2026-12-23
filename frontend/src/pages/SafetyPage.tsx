import { useMemo, useState } from "react";

import { missedDoseAdvice } from "../api/client";
import { useAllDrugs } from "../hooks/useReference";
import { localizedField, useI18n } from "../i18n";
import { useProjectStore } from "../store/projectStore";
import type { MissedDoseResponse, RiskLevel } from "../types/api";

const RISK_CLASS: Record<RiskLevel, string> = {
  LOW: "risk-badge risk-badge--low",
  MEDIUM: "risk-badge risk-badge--medium",
  HIGH: "risk-badge risk-badge--high",
  CRITICAL: "risk-badge risk-badge--very-high",
};

export function SafetyPage() {
  const { lang, copy } = useI18n();
  const schedule = useProjectStore((state) => state.scheduleA);
  const { drugs } = useAllDrugs();

  const [itemId, setItemId] = useState("");
  const [lastDose, setLastDose] = useState(() => new Date().toISOString().slice(0, 16));
  const [advice, setAdvice] = useState<MissedDoseResponse | null>(null);
  const [adviceError, setAdviceError] = useState<string | null>(null);

  const scheduled = useMemo(() => {
    const seen = new Map<string, { drugId: string; routes: Set<string> }>();
    for (const item of schedule) {
      const entry = seen.get(item.drug_id) ?? { drugId: item.drug_id, routes: new Set<string>() };
      entry.routes.add(item.type);
      seen.set(item.drug_id, entry);
    }
    return [...seen.values()];
  }, [schedule]);

  if (!schedule.length) {
    return <p className="callout">{copy.safety.noSchedule}</p>;
  }

  const selected = schedule.find((item) => item.id === itemId) ?? schedule[0];

  async function checkMissedDose() {
    if (!selected) {
      return;
    }
    try {
      setAdviceError(null);
      setAdvice(await missedDoseAdvice(new Date(lastDose).toISOString(), selected.interval));
    } catch (cause) {
      setAdvice(null);
      setAdviceError((cause as Error).message);
    }
  }

  const adviceText = advice
    ? advice.code === "overdue"
      ? copy.safety.overdue
      : advice.code === "too_close"
        ? copy.safety.skip
        : copy.safety.takeNow
    : null;

  return (
    <section className="stack">
      <p className="muted">{copy.safety.intro}</p>

      {scheduled.map((entry) => {
        const drug = drugs.find((candidate) => candidate.id === entry.drugId);
        if (!drug) {
          return null;
        }
        return (
          <article className="panel panel--wide" key={drug.id}>
            <div className="panel__row">
              <h2 className="panel__title">💊 {drug.name}</h2>
              <span className={RISK_CLASS[drug.risk_level]}>{drug.risk_level}</span>
            </div>
            <div className="metric-grid metric-grid--compact">
              <div className="metric-card">
                <p className="eyebrow">{copy.safety.category}</p>
                <strong>{drug.category}</strong>
              </div>
              <div className="metric-card">
                <p className="eyebrow">{copy.safety.halfLife}</p>
                <strong>
                  {drug.half_life_h} {copy.common.hours}
                </strong>
              </div>
              <div className="metric-card">
                <p className="eyebrow">{copy.safety.routes}</p>
                <strong>{[...entry.routes].join(", ")}</strong>
              </div>
            </div>

            {localizedField(drug, "desc", lang) ? (
              <p>
                <strong>{copy.safety.description}:</strong> {localizedField(drug, "desc", lang)}
              </p>
            ) : null}

            {localizedField(drug, "warning_msg", lang) ? (
              <p className="alert-card alert-card--medium">
                ⚠️ <strong>{copy.safety.warning}:</strong> {localizedField(drug, "warning_msg", lang)}
              </p>
            ) : null}

            {drug.monitoring.length ? (
              <>
                <p className="section-heading">{copy.safety.monitoring}</p>
                <ul className="plain-list">
                  {drug.monitoring.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </article>
        );
      })}

      <article className="panel panel--wide">
        <h2 className="panel__title">🕑 {copy.safety.missedTitle}</h2>
        <p className="muted">{copy.safety.missedHint}</p>
        <div className="form-grid">
          <label>
            {copy.sim.targetDrug}
            <select value={selected?.id ?? ""} onChange={(event) => setItemId(event.target.value)}>
              {schedule.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({copy.sidebar.every} {item.interval}
                  {copy.sidebar.day})
                </option>
              ))}
            </select>
          </label>
          <label>
            {copy.safety.lastDose}
            <input
              type="datetime-local"
              value={lastDose}
              onChange={(event) => setLastDose(event.target.value)}
            />
          </label>
        </div>
        <button type="button" className="button button--compact" onClick={checkMissedDose}>
          {copy.safety.check}
        </button>

        {adviceError ? <p className="error-text">{adviceError}</p> : null}
        {advice && adviceText ? (
          <div className={advice.action === "SKIP" ? "alert-card alert-card--medium" : "alert-card alert-card--info"}>
            <p>{adviceText}</p>
            <p className="muted">
              {copy.safety.nextDose}: {new Date(advice.next_scheduled).toLocaleString()}
            </p>
          </div>
        ) : null}
      </article>

      <article className="alert-card alert-card--high">
        <h2 className="panel__title">⚠️ {copy.safety.emergencyTitle}</h2>
        <p>{copy.safety.emergencyIntro}</p>
        <ul className="plain-list">
          {copy.safety.emergency.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </article>
    </section>
  );
}
