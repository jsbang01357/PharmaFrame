/**
 * iCalendar export, ported from `app_io/data_manager.py::generate_ics`.
 *
 * Two things were fixed on the way over: the legacy file wrote EstroFrame UIDs
 * and descriptions, and it assumed every dose was in milligrams. Doses here
 * carry whatever unit the user entered, so none is printed.
 */

import type { ScheduleItem } from "../types/api";

type SurgeryPlan = {
  stopDate: string;
  surgeryDate: string;
  resumeDate: string;
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Local floating time, as the legacy export used (no timezone suffix). */
function formatLocal(date: Date, hours = 9, minutes = 0, seconds = 0): string {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `T${pad(hours)}${pad(minutes)}${pad(seconds)}`
  );
}

function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function atNine(isoDate: string): Date {
  return new Date(`${isoDate}T09:00:00`);
}

export function generateIcs(options: {
  schedule: ScheduleItem[];
  scheduleB?: ScheduleItem[];
  compareMode?: boolean;
  startDate: string;
  durationDays: number;
  surgery?: SurgeryPlan | null;
}): string {
  const { schedule, scheduleB = [], compareMode = false, startDate, durationDays, surgery = null } = options;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PharmaFrame//Medication Schedule//EN",
    "CALSCALE:GREGORIAN",
  ];

  const start = atNine(startDate);
  const until = new Date(start.getTime() + durationDays * 24 * 60 * 60 * 1000);
  const untilStr = formatLocal(until, 23, 59, 59);

  const entries: Array<[string, ScheduleItem]> = [
    ...schedule.map((item) => ["A", item] as [string, ScheduleItem]),
    ...(compareMode ? scheduleB.map((item) => ["B", item] as [string, ScheduleItem]) : []),
  ];

  entries.forEach(([scenario, item]) => {
    const interval = Number(item.interval) || 1;
    const rrule =
      interval < 1
        ? `RRULE:FREQ=HOURLY;INTERVAL=${Math.round(interval * 24)};UNTIL=${untilStr}`
        : `RRULE:FREQ=DAILY;INTERVAL=${Math.round(interval)};UNTIL=${untilStr}`;

    lines.push(
      "BEGIN:VEVENT",
      `DTSTART:${formatLocal(start)}`,
      `SUMMARY:${escapeText(`💉 [${scenario}] ${item.name} (${item.dose})`)}`,
      `DESCRIPTION:${escapeText(
        `PharmaFrame reminder — scenario ${scenario}, route ${item.type}, dose ${item.dose}, every ${interval} day(s)`,
      )}`,
      rrule,
      `UID:${scenario}_${item.id}@pharmaframe.app`,
      "END:VEVENT",
    );
  });

  if (surgery) {
    const events: Array<[string, string, string]> = [
      ["🛑 Medication stop", surgery.stopDate, "Planned cessation date"],
      ["🏥 Procedure / surgery", surgery.surgeryDate, "Planned procedure date"],
      ["🔄 Medication resume", surgery.resumeDate, "Planned resumption date"],
    ];

    events.forEach(([summary, isoDate, description], index) => {
      const date = atNine(isoDate);
      lines.push(
        "BEGIN:VEVENT",
        `DTSTART:${formatLocal(date)}`,
        `DTEND:${formatLocal(date, 9, 30)}`,
        `SUMMARY:${escapeText(summary)}`,
        `DESCRIPTION:${escapeText(description)}`,
        `UID:surgery_${index}@pharmaframe.app`,
        "END:VEVENT",
      );
    });
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
