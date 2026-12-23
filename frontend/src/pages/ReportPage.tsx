import { useMemo, useState } from "react";

import { useAllDrugs } from "../hooks/useReference";
import { useSimulation } from "../hooks/useSimulation";
import { useI18n } from "../i18n";
import { bmiOf, toEnginePayload, useProjectStore } from "../store/projectStore";
import type { PatientDb, ProjectFile } from "../types/api";
import { dbToCsv, dbToJson, parseDbFile, patientLabel } from "../utils/emrFile";
import { downloadText, stamp } from "../utils/files";
import { generateIcs } from "../utils/icsFile";
import { buildReportHtml } from "../utils/reportHtmlFile";

function shiftDate(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function ReportPage() {
  const { lang, copy } = useI18n();
  const store = useProjectStore();
  const { drugs } = useAllDrugs();

  const [icsDays, setIcsDays] = useState(90);
  const [patientDb, setPatientDb] = useState<PatientDb>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const request = useMemo(() => {
    if (!store.scheduleA.length) {
      return null;
    }
    return {
      profile: toEnginePayload(store.profile),
      schedule: store.scheduleA,
      schedule_b: store.compareMode ? store.scheduleB : null,
      days: 30,
      resolution: 24,
      overrides: store.overrides,
    };
  }, [store.scheduleA, store.scheduleB, store.compareMode, store.profile, store.overrides]);

  const { data } = useSimulation(request);

  function exportProject() {
    const project = store.toProjectFile();
    downloadText(
      `${store.profile.name}_${stamp()}.json`,
      JSON.stringify(project, null, 4),
      "application/json",
    );
  }

  async function importProject(file: File) {
    try {
      const project = JSON.parse(await file.text()) as ProjectFile;
      if (!project || typeof project !== "object" || !project.profile) {
        throw new Error("profile");
      }
      store.loadProject(project);
      setError(null);
      setMessage(`${copy.report.loaded}: ${file.name}`);
    } catch {
      setMessage(null);
      setError(`${copy.report.failed}: ${file.name}`);
    }
  }

  function exportIcs() {
    const ics = generateIcs({
      schedule: store.scheduleA,
      scheduleB: store.scheduleB,
      compareMode: store.compareMode,
      startDate: store.startDate,
      durationDays: icsDays,
      surgery: store.surgery.enabled
        ? {
            stopDate: shiftDate(store.surgery.date, -store.surgery.stopDays),
            surgeryDate: store.surgery.date,
            resumeDate: shiftDate(store.surgery.date, store.surgery.resumeDays),
          }
        : null,
    });
    downloadText(`${store.profile.name}_${stamp()}.ics`, ics, "text/calendar");
  }

  function exportReport() {
    const html = buildReportHtml({
      lang,
      profile: store.profile,
      bmi: bmiOf(store.profile),
      module: store.module,
      startDate: store.startDate,
      scheduleA: store.scheduleA,
      scheduleB: store.scheduleB,
      compareMode: store.compareMode,
      stats: data?.stats ?? null,
      statsB: data?.stats_b ?? null,
      days: data?.days ?? 30,
      tDays: data?.t_days ?? [],
      concentration: data?.concentration ?? [],
      concentrationB: data?.concentration_b ?? null,
      drugs,
      surgery: {
        enabled: store.surgery.enabled,
        date: store.surgery.date,
        stopDays: store.surgery.stopDays,
        resumeDays: store.surgery.resumeDays,
      },
    });
    downloadText(`${store.profile.name}_${stamp()}_report.html`, html, "text/html");
  }

  function upsertCurrentPatient() {
    const project = store.toProjectFile();
    setPatientDb((previous) => ({ ...previous, [patientLabel(project)]: project }));
    setError(null);
    setMessage(patientLabel(project));
  }

  async function mountDbFiles(files: FileList) {
    const merged: PatientDb = { ...patientDb };
    const failed: string[] = [];

    for (const file of Array.from(files)) {
      try {
        Object.assign(merged, parseDbFile(file.name, await file.text()));
      } catch {
        failed.push(file.name);
      }
    }

    setPatientDb(merged);
    setError(failed.length ? `${copy.report.failed}: ${failed.join(", ")}` : null);
    setMessage(failed.length ? null : `${copy.report.loaded}: ${Object.keys(merged).length}`);
  }

  return (
    <section className="stack">
      {!store.scheduleA.length ? <p className="callout">{copy.report.noSchedule}</p> : null}
      {message ? <p className="status-pill status-pill--ok">{message}</p> : null}
      {error ? <p className="error-text">{error}</p> : null}

      <div className="two-up">
        <article className="panel">
          <h2 className="panel__title">{copy.report.backupTitle}</h2>
          <p className="muted">{copy.report.backupHint}</p>
          <button type="button" className="button" onClick={exportProject}>
            {copy.report.exportJson}
          </button>
        </article>

        <article className="panel">
          <h2 className="panel__title">{copy.report.importTitle}</h2>
          <p className="muted">{copy.report.importHint}</p>
          <input
            type="file"
            aria-label={copy.report.importTitle}
            accept="application/json,.json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void importProject(file);
              }
              event.target.value = "";
            }}
          />
        </article>

        <article className="panel">
          <h2 className="panel__title">{copy.report.icsTitle}</h2>
          <p className="muted">{copy.report.icsHint}</p>
          <label>
            {copy.report.icsDays}
            <input
              type="number"
              min={7}
              max={365}
              value={icsDays}
              onChange={(event) => setIcsDays(Number(event.target.value))}
            />
          </label>
          <button
            type="button"
            className="button"
            onClick={exportIcs}
            disabled={!store.scheduleA.length}
          >
            {copy.report.exportIcs}
          </button>
        </article>

        <article className="panel">
          <h2 className="panel__title">{copy.report.reportTitle}</h2>
          <p className="muted">{copy.report.reportHint}</p>
          <button type="button" className="button" onClick={exportReport}>
            {copy.report.exportReport}
          </button>
        </article>
      </div>

      <article className="panel panel--wide">
        <h2 className="panel__title">🏥 {copy.report.emrTitle}</h2>
        <p className="callout">🔒 {copy.report.emrHint}</p>

        <div className="button-row">
          <button type="button" className="button button--compact" onClick={upsertCurrentPatient}>
            {copy.report.emrAdd}
          </button>
          <label className="button button--ghost button--compact">
            {copy.report.emrMount}
            <input
              type="file"
              accept=".json,.csv"
              multiple
              hidden
              onChange={(event) => {
                if (event.target.files?.length) {
                  void mountDbFiles(event.target.files);
                }
                event.target.value = "";
              }}
            />
          </label>
        </div>

        <p className="section-heading">
          {copy.report.emrMounted}: {Object.keys(patientDb).length}
        </p>
        {Object.keys(patientDb).length === 0 ? (
          <p className="muted">{copy.report.emrEmpty}</p>
        ) : (
          <>
            {Object.entries(patientDb).map(([label, entry]) => (
              <div className="list-row" key={label}>
                <span>{label}</span>
                <span className="button-row">
                  <button
                    type="button"
                    className="button button--ghost button--compact"
                    onClick={() => {
                      store.loadProject({ version: "2.0", ...entry });
                      setMessage(`${copy.report.loaded}: ${label}`);
                    }}
                  >
                    {copy.report.emrLoad}
                  </button>
                  <button
                    type="button"
                    className="button button--ghost button--compact"
                    onClick={() =>
                      setPatientDb((previous) => {
                        const next = { ...previous };
                        delete next[label];
                        return next;
                      })
                    }
                  >
                    {copy.report.emrRemove}
                  </button>
                </span>
              </div>
            ))}

            <div className="button-row section-gap">
              <button
                type="button"
                className="button button--compact"
                onClick={() => downloadText(`Hospital_${stamp()}_DB.csv`, dbToCsv(patientDb), "text/csv")}
              >
                {copy.report.emrDownloadCsv}
              </button>
              <button
                type="button"
                className="button button--compact"
                onClick={() =>
                  downloadText(`Hospital_${stamp()}_DB.json`, dbToJson(patientDb), "application/json")
                }
              >
                {copy.report.emrDownloadJson}
              </button>
              <button
                type="button"
                className="button button--danger button--compact"
                onClick={() => setPatientDb({})}
              >
                {copy.report.emrClear}
              </button>
            </div>
          </>
        )}
      </article>
    </section>
  );
}
