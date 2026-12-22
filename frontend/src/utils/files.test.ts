/**
 * Export/import tests for the browser-side files that replaced the Streamlit
 * app's ReportLab PDF, ICS and EMR CSV writers. The fixtures were produced by
 * the legacy exporters, so these also pin backwards compatibility.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { csvToDb, dbToCsv, parseDbFile, patientLabel } from "./emrFile";
import { generateIcs } from "./icsFile";
import { buildReportHtml } from "./reportHtmlFile";
import type { DrugPK, PatientDb, ProjectFile, ScheduleItem } from "../types/api";

const legacyProject = JSON.parse(
  readFileSync(new URL("./__fixtures__/legacyProject.json", import.meta.url), "utf-8"),
) as ProjectFile;
const legacyCsv = readFileSync(new URL("./__fixtures__/legacyDb.csv", import.meta.url), "utf-8");

const SCHEDULE: ScheduleItem[] = [
  { id: "ab12cd34", drug_id: "levothyroxine", name: "Levothyroxine", type: "PO", dose: 100, interval: 1 },
  { id: "ef56gh78", drug_id: "morphine_po", name: "Morphine (Oral)", type: "PO", dose: 10, interval: 0.25 },
];

describe("ICS export", () => {
  const ics = generateIcs({
    schedule: SCHEDULE,
    startDate: "2026-12-22",
    durationDays: 30,
    surgery: { stopDate: "2027-01-01", surgeryDate: "2027-01-08", resumeDate: "2027-01-15" },
  });

  it("writes one recurring event per schedule item", () => {
    expect(ics.split("BEGIN:VEVENT").length - 1).toBe(5); // 2 drugs + 3 surgery events
    expect(ics).toContain("DTSTART:20261222T090000");
    expect(ics).toContain("RRULE:FREQ=DAILY;INTERVAL=1;UNTIL=20270121T235959");
  });

  it("uses an hourly rule for sub-daily intervals", () => {
    // 0.25 day = every 6 hours.
    expect(ics).toContain("RRULE:FREQ=HOURLY;INTERVAL=6;UNTIL=20270121T235959");
  });

  it("carries PharmaFrame UIDs and no assumed dose unit", () => {
    expect(ics).toContain("UID:A_ab12cd34@pharmaframe.app");
    expect(ics).not.toContain("estroframe");
    expect(ics).not.toMatch(/\d+mg/);
  });

  it("includes the surgery plan and is CRLF-terminated", () => {
    expect(ics).toContain("SUMMARY:🏥 Procedure / surgery");
    expect(ics).toContain("DTSTART:20270101T090000");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR")).toBe(true);
  });
});

describe("EMR database files", () => {
  it("reads a CSV written by the Streamlit exporter", () => {
    const db = csvToDb(legacyCsv);
    const entry = db["홍길동 (12345)"];
    expect(entry).toBeDefined();
    expect(entry.profile.name).toBe("홍길동");
    expect(entry.schedule[0].drug_id).toBe("levothyroxine");
    expect(entry.compare_mode).toBe(false);
    expect(entry.calibration_factors).toEqual({ Oral: 1.0 });
  });

  it("round-trips a database through CSV", () => {
    const db: PatientDb = {
      "홍길동 (12345)": {
        profile: { name: "홍길동", patient_id: "12345", age: 46 },
        schedule: SCHEDULE,
        schedule_b: [],
        compare_mode: true,
        calibration_factors: { Oral: 1.2 },
        lab_history: {},
      },
    };
    const parsed = csvToDb(dbToCsv(db));
    expect(parsed).toEqual(db);
    // Excel needs the BOM to read Korean labels.
    expect(dbToCsv(db).startsWith("\ufeff")).toBe(true);
  });

  it("accepts a single exported patient as a one-row database", () => {
    const db = parseDbFile("patient.json", JSON.stringify(legacyProject));
    expect(Object.keys(db)).toEqual(["홍길동 (12345)"]);
  });

  it("accepts a DB_1.0 dump", () => {
    const dump = JSON.stringify({ version: "DB_1.0", patients: { "A (1)": { profile: { name: "A" } } } });
    expect(Object.keys(parseDbFile("db.json", dump))).toEqual(["A (1)"]);
  });

  it("labels patients the way the legacy app did", () => {
    expect(patientLabel(legacyProject)).toBe("홍길동 (12345)");
    expect(patientLabel({ profile: {} })).toBe("Unknown (No ID)");
  });
});

describe("print-ready report", () => {
  const drugs: DrugPK[] = [
    {
      id: "levothyroxine",
      name: "Levothyroxine",
      category: "thyroid",
      half_life_h: 168,
      routes: { PO: { bioavailability: 0.75, t_max_h: 2.5, vd_const: 0.14 } },
      ester_factor: 1,
      molecular_weight: null,
      protein_binding: 0,
      renal_elimination_fraction: 0,
      hepatic_elimination_fraction: 1,
      monitoring: ["TSH", "free T4"],
      warning_msg: "심질환이나 부정맥이 있는 경우 신중히 투여해야 합니다.",
      warning_msg_en: "Use with caution in patients with cardiac disease.",
      desc: "갑상선 호르몬 보충제.",
      desc_en: "Thyroid hormone replacement.",
      risk_level: "LOW",
    },
  ];

  const html = buildReportHtml({
    lang: "KO",
    profile: {
      name: "홍길동 <script>",
      patient_id: "12345",
      age: 46,
      weight: 70,
      height: 172,
      body_fat: 27.5,
      ast: 31,
      alt: 28,
      egfr: 88,
    },
    bmi: 23.7,
    module: "thyroid",
    startDate: "2026-12-22",
    scheduleA: SCHEDULE.slice(0, 1),
    scheduleB: [],
    compareMode: false,
    stats: { peak: 8.33, trough: 7.6, avg: 7.98, fluctuation: 9.07, max_slope: 16.7 },
    statsB: null,
    days: 30,
    tDays: [0, 1, 2, 3],
    concentration: [0, 2, 5, 8],
    concentrationB: null,
    drugs,
    surgery: { enabled: true, date: "2027-01-08", stopDays: 7, resumeDays: 7 },
  });

  it("includes profile, schedule, metrics, curve and surgery plan", () => {
    expect(html).toContain("PharmaFrame 리포트");
    expect(html).toContain("Levothyroxine");
    expect(html).toContain("8.330");
    expect(html).toContain("<svg");
    expect(html).toContain("2027-01-08");
    expect(html).toContain("TSH, free T4");
  });

  it("escapes user-entered text", () => {
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("is a standalone document with no network references", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).not.toMatch(/src="https?:/);
    expect(html).not.toContain("<img");
  });
});
