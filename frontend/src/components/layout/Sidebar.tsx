import { useEffect, useMemo, useState } from "react";

import { useDrugs, useModules } from "../../hooks/useReference";
import { localizedField, useI18n } from "../../i18n";
import { bmiOf, useProjectStore, type Scenario } from "../../store/projectStore";
import type { DrugPK } from "../../types/api";

/** Deary-style estimate used by the legacy sidebar when details are collapsed. */
function estimateBodyFat(bmi: number, age: number): number {
  return Number((1.2 * bmi + 0.23 * age - 5.4).toFixed(1));
}

function newId(): string {
  return crypto.randomUUID().slice(0, 8);
}

export function Sidebar() {
  const { lang, copy } = useI18n();
  const store = useProjectStore();
  const { modules, routeLabels } = useModules();
  const { drugs } = useDrugs(store.module);

  const [showDetails, setShowDetails] = useState(false);
  const [scenario, setScenario] = useState<Scenario>("A");
  const [drugId, setDrugId] = useState<string>("");
  const [route, setRoute] = useState<string>("");
  const [dose, setDose] = useState<number>(10);
  const [interval, setInterval] = useState<number>(1);

  const selectedDrug: DrugPK | undefined = useMemo(
    () => drugs.find((drug) => drug.id === drugId),
    [drugs, drugId],
  );

  useEffect(() => {
    if (!drugs.length) {
      setDrugId("");
      return;
    }
    if (!drugs.some((drug) => drug.id === drugId)) {
      setDrugId(drugs[0].id);
    }
  }, [drugs, drugId]);

  useEffect(() => {
    const routes = selectedDrug ? Object.keys(selectedDrug.routes) : [];
    if (!routes.includes(route)) {
      setRoute(routes[0] ?? "");
    }
  }, [selectedDrug, route]);

  const bmi = bmiOf(store.profile);

  // With details collapsed the legacy app derived body fat rather than asking.
  useEffect(() => {
    if (!showDetails) {
      const estimate = estimateBodyFat(bmi, Number(store.profile.age));
      if (Number.isFinite(estimate) && estimate !== store.profile.body_fat) {
        store.updateProfile({ body_fat: Math.min(Math.max(estimate, 5), 50) });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDetails, bmi, store.profile.age]);

  const targetSchedule = scenario === "A" ? store.scheduleA : store.scheduleB;

  function addToSchedule() {
    if (!selectedDrug || !route) {
      return;
    }
    store.addItem(scenario, {
      id: newId(),
      drug_id: selectedDrug.id,
      name: selectedDrug.name,
      type: route,
      dose: Number(dose),
      interval: Number(interval),
    });
  }

  return (
    <aside className="sidebar">
      <div className="brand-block">
        <div className="brand-title">
          <span className="brand-mark" aria-hidden="true">
            💊
          </span>
          <h2>{copy.layout.brand}</h2>
        </div>
        <p>{copy.layout.brandNote}</p>
        <div className="segmented-control segmented-control--compact" role="group" aria-label={copy.sidebar.language}>
          {(["KO", "EN"] as const).map((option) => (
            <button
              key={option}
              type="button"
              className={lang === option ? "button button--compact" : "button button--ghost button--compact"}
              onClick={() => store.setLang(option)}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <div className="variable-panel">
        <div className="variable-group">
          <p className="variable-group__title">{copy.sidebar.module}</p>
          <select aria-label={copy.sidebar.module} value={store.module} onChange={(event) => store.setModule(event.target.value)}>
            {modules.map((module) => (
              <option key={module.id} value={module.id}>
                {lang === "KO" ? module.label.ko : module.label.en} ({module.drug_count})
              </option>
            ))}
          </select>
          <p className="variable-note">{copy.sidebar.moduleHint}</p>
        </div>

        <div className="variable-group">
          <p className="variable-group__title">{copy.sidebar.patient}</p>
          <div className="sidebar-user">
            <label>
              {copy.sidebar.patientName}
              <input
                value={store.profile.name}
                onChange={(event) => store.updateProfile({ name: event.target.value })}
              />
            </label>
            <label>
              {copy.sidebar.patientId}
              <input
                value={store.profile.patient_id}
                onChange={(event) => store.updateProfile({ patient_id: event.target.value })}
              />
            </label>
          </div>
        </div>

        <div className="variable-group">
          <p className="variable-group__title">{copy.sidebar.profile}</p>
          <div className="compact-grid">
            <label>
              {copy.sidebar.age}
              <input
                type="number"
                min={1}
                max={100}
                value={store.profile.age}
                onChange={(event) => store.updateProfile({ age: Number(event.target.value) })}
              />
            </label>
            <label>
              {copy.sidebar.height}
              <input
                type="number"
                min={100}
                max={250}
                step={0.5}
                value={store.profile.height}
                onChange={(event) => store.updateProfile({ height: Number(event.target.value) })}
              />
            </label>
            <label>
              {copy.sidebar.weight}
              <input
                type="number"
                min={10}
                max={250}
                step={0.5}
                value={store.profile.weight}
                onChange={(event) => store.updateProfile({ weight: Number(event.target.value) })}
              />
            </label>
          </div>
          <p className="variable-note">
            {copy.sidebar.bmi}: <strong>{bmi.toFixed(1)}</strong>
          </p>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={showDetails}
              onChange={(event) => setShowDetails(event.target.checked)}
            />
            {copy.sidebar.details}
          </label>

          {showDetails ? (
            <div className="compact-grid">
              <label>
                {copy.sidebar.ast}
                <input
                  type="number"
                  min={0}
                  value={store.profile.ast}
                  onChange={(event) => store.updateProfile({ ast: Number(event.target.value) })}
                />
              </label>
              <label>
                {copy.sidebar.alt}
                <input
                  type="number"
                  min={0}
                  value={store.profile.alt}
                  onChange={(event) => store.updateProfile({ alt: Number(event.target.value) })}
                />
              </label>
              <label className="compact-grid__wide">
                {copy.sidebar.egfr}
                <input
                  type="number"
                  min={5}
                  max={150}
                  value={store.profile.egfr}
                  onChange={(event) => store.updateProfile({ egfr: Number(event.target.value) })}
                />
              </label>
              <label className="compact-grid__wide">
                {copy.sidebar.bodyFat}
                <input
                  type="number"
                  min={5}
                  max={50}
                  step={0.5}
                  value={store.profile.body_fat}
                  onChange={(event) => store.updateProfile({ body_fat: Number(event.target.value) })}
                />
              </label>
            </div>
          ) : (
            <p className="variable-note">
              {copy.sidebar.bodyFatEstimated}: <strong>{Number(store.profile.body_fat).toFixed(1)}%</strong>
            </p>
          )}

          <label>
            {copy.sidebar.startDate}
            <input
              type="date"
              value={store.startDate}
              onChange={(event) => store.setStartDate(event.target.value)}
            />
          </label>
        </div>

        <div className="variable-group">
          <p className="variable-group__title">{copy.sidebar.schedule}</p>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={store.compareMode}
              onChange={(event) => store.setCompareMode(event.target.checked)}
            />
            {copy.sidebar.compare}
          </label>

          {store.compareMode ? (
            <>
              <div className="segmented-control" role="group" aria-label={copy.sidebar.editScenario}>
                {(["A", "B"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={
                      scenario === option ? "button button--compact" : "button button--ghost button--compact"
                    }
                    onClick={() => setScenario(option)}
                  >
                    {option === "A" ? copy.sidebar.scenarioA : copy.sidebar.scenarioB}
                  </button>
                ))}
              </div>
              <button type="button" className="button button--ghost button--compact" onClick={store.copyAToB}>
                {copy.sidebar.copyAToB}
              </button>
            </>
          ) : null}

          {drugs.length === 0 ? (
            <p className="variable-note">{copy.sidebar.noDrugs}</p>
          ) : (
            <div className="regimen-card">
              <label>
                {copy.sidebar.drug}
                <select value={drugId} onChange={(event) => setDrugId(event.target.value)}>
                  {drugs.map((drug) => (
                    <option key={drug.id} value={drug.id}>
                      {drug.name}
                    </option>
                  ))}
                </select>
              </label>

              {selectedDrug ? (
                <>
                  {localizedField(selectedDrug, "desc", lang) ? (
                    <p className="variable-note">ℹ️ {localizedField(selectedDrug, "desc", lang)}</p>
                  ) : null}
                  {localizedField(selectedDrug, "warning_msg", lang) ? (
                    <p className="alert-card alert-card--medium">
                      ⚠️ {localizedField(selectedDrug, "warning_msg", lang)}
                    </p>
                  ) : null}

                  <label>
                    {copy.sidebar.route}
                    <select value={route} onChange={(event) => setRoute(event.target.value)}>
                      {Object.keys(selectedDrug.routes).map((key) => (
                        <option key={key} value={key}>
                          {routeLabels[key] ? (lang === "KO" ? routeLabels[key].ko : routeLabels[key].en) : key}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="compact-grid">
                    <label>
                      {copy.sidebar.dose}
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={dose}
                        onChange={(event) => setDose(Number(event.target.value))}
                      />
                    </label>
                    <label>
                      {copy.sidebar.interval}
                      <input
                        type="number"
                        min={0.1}
                        step={0.1}
                        value={interval}
                        onChange={(event) => setInterval(Number(event.target.value))}
                      />
                    </label>
                  </div>

                  <button type="button" className="button" onClick={addToSchedule}>
                    ➕ {copy.sidebar.add}
                  </button>
                </>
              ) : null}
            </div>
          )}

          <p className="variable-group__title">{copy.sidebar.current}</p>
          {targetSchedule.length === 0 ? (
            <p className="variable-note">{copy.sidebar.empty}</p>
          ) : (
            targetSchedule.map((item) => (
              <div className="list-row" key={item.id}>
                <div>
                  <strong>{item.name}</strong>
                  <p className="muted">
                    {item.dose} · {copy.sidebar.every} {item.interval}
                    {copy.sidebar.day} ·{" "}
                    {routeLabels[item.type]
                      ? lang === "KO"
                        ? routeLabels[item.type].ko
                        : routeLabels[item.type].en
                      : item.type}
                  </p>
                </div>
                <button
                  type="button"
                  className="button button--ghost button--compact"
                  onClick={() => store.removeItem(scenario, item.id)}
                >
                  🗑️ {copy.sidebar.remove}
                </button>
              </div>
            ))
          )}
        </div>

        <div className="variable-group">
          <button
            type="button"
            className="button button--danger button--compact"
            onClick={() => {
              if (window.confirm(copy.sidebar.resetConfirm)) {
                store.reset();
              }
            }}
          >
            {copy.sidebar.resetAll}
          </button>
          <p className="variable-note">
            {copy.layout.brand} · {copy.layout.version}
          </p>
        </div>
      </div>
    </aside>
  );
}
