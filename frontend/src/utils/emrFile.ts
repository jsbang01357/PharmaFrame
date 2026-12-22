/**
 * Offline EMR database files.
 *
 * Reads and writes the same JSON (`version: "DB_1.0"`) and CSV layouts as
 * `app_io/data_manager.py`, so hospital databases built with the Streamlit app
 * keep working. Everything runs in the browser; no patient data is uploaded.
 */

import type { PatientDb, ProjectFile } from "../types/api";

const CSV_FIELDS = [
  "label",
  "name",
  "patient_id",
  "profile",
  "schedule",
  "schedule_b",
  "compare_mode",
  "calibration_factors",
  "lab_history",
] as const;

export function patientLabel(project: Pick<ProjectFile, "profile">): string {
  const name = project.profile?.name ?? "Unknown";
  const id = project.profile?.patient_id ?? "No ID";
  return `${name} (${id})`;
}

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function dbToCsv(db: PatientDb): string {
  const rows = [CSV_FIELDS.join(",")];
  for (const [label, entry] of Object.entries(db)) {
    rows.push(
      [
        label,
        entry.profile?.name ?? "",
        entry.profile?.patient_id ?? "",
        JSON.stringify(entry.profile ?? {}),
        JSON.stringify(entry.schedule ?? []),
        JSON.stringify(entry.schedule_b ?? []),
        String(Boolean(entry.compare_mode)),
        JSON.stringify(entry.calibration_factors ?? {}),
        JSON.stringify(entry.lab_history ?? {}),
      ]
        .map((value) => csvEscape(String(value)))
        .join(","),
    );
  }
  // BOM so Excel reads Korean text correctly, as the Streamlit export did.
  return `\ufeff${rows.join("\r\n")}\r\n`;
}

export function dbToJson(db: PatientDb): string {
  return JSON.stringify({ version: "DB_1.0", timestamp: new Date().toISOString(), patients: db }, null, 4);
}

/** Minimal RFC 4180 parser: quoted fields may contain commas and newlines. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((entry) => entry.some((value) => value.trim().length));
}

function safeParse<T>(value: string | undefined, fallback: T): T {
  if (!value) {
    return fallback;
  }
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function csvToDb(text: string): PatientDb {
  const rows = parseCsv(text.replace(/^\ufeff/, ""));
  if (!rows.length) {
    return {};
  }
  const header = rows[0];
  const index = (name: string) => header.indexOf(name);
  const db: PatientDb = {};

  for (const row of rows.slice(1)) {
    const label = row[index("label")];
    if (!label) {
      continue;
    }
    db[label] = {
      profile: safeParse(row[index("profile")], {}),
      schedule: safeParse(row[index("schedule")], []),
      schedule_b: safeParse(row[index("schedule_b")], []),
      compare_mode: ["true", "1", "yes"].includes(String(row[index("compare_mode")]).trim().toLowerCase()),
      calibration_factors: safeParse(row[index("calibration_factors")], {}),
      lab_history: safeParse(row[index("lab_history")], {}),
    };
  }
  return db;
}

/** Accepts a database dump or a single exported patient project. */
export function parseDbFile(filename: string, text: string): PatientDb {
  if (filename.toLowerCase().endsWith(".csv")) {
    return csvToDb(text);
  }

  const content = JSON.parse(text) as
    | { version?: string; patients?: PatientDb }
    | ProjectFile;

  if (content && typeof content === "object" && "patients" in content && content.patients) {
    return content.patients;
  }

  const project = content as ProjectFile;
  if (project.profile) {
    return { [patientLabel(project)]: project };
  }
  return {};
}
