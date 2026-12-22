/**
 * Print-ready HTML report.
 *
 * Replaces the ReportLab PDF of the Streamlit app: reportlab cannot run on
 * Workers, and building the report in the browser means no profile, schedule or
 * lab value is ever sent anywhere. The user prints it to PDF (⌘P / Ctrl+P).
 */

import type { DrugPK, ProfilePayload, ScheduleItem, Stats } from "../types/api";

export type ReportInput = {
  lang: "KO" | "EN";
  profile: Required<ProfilePayload>;
  bmi: number;
  module: string;
  startDate: string;
  scheduleA: ScheduleItem[];
  scheduleB: ScheduleItem[];
  compareMode: boolean;
  stats: Stats | null;
  statsB: Stats | null;
  days: number;
  tDays: number[];
  concentration: number[];
  concentrationB: number[] | null;
  drugs: DrugPK[];
  surgery: { enabled: boolean; date: string; stopDays: number; resumeDays: number };
};

const TEXT = {
  KO: {
    title: "PharmaFrame 리포트",
    generated: "생성일",
    profile: "환자 프로필",
    name: "이름",
    patientId: "ID",
    age: "연령",
    height: "신장",
    weight: "체중",
    bmi: "BMI",
    bodyFat: "체지방률",
    ast: "AST",
    alt: "ALT",
    egfr: "eGFR",
    module: "임상 모듈",
    startDate: "시작일",
    schedule: "약물 스케줄",
    scenarioA: "시나리오 A",
    scenarioB: "시나리오 B",
    drug: "약물",
    route: "경로",
    dose: "용량",
    interval: "간격(일)",
    metrics: "예상 약동학 지표",
    peak: "최고",
    trough: "최저",
    avg: "평균",
    fluctuation: "변동폭",
    chart: `농도 추이`,
    surgery: "처치/수술 계획",
    surgeryDate: "수술 예정일",
    stop: "수술 전 중단",
    resume: "수술 후 재개",
    days: "일",
    safety: "약물별 경고 및 모니터링",
    monitoring: "모니터링",
    disclaimer: "면책 조항",
    disclaimerBody:
      "이 리포트는 수학적 시뮬레이션 결과이며 의료기기가 아닙니다. 실제 복약 일정이나 용량 변경은 반드시 전문의 또는 약사와 상의하십시오.",
    print: "이 페이지를 인쇄(⌘P / Ctrl+P)하면 PDF로 저장할 수 있습니다.",
  },
  EN: {
    title: "PharmaFrame report",
    generated: "Generated",
    profile: "Patient profile",
    name: "Name",
    patientId: "ID",
    age: "Age",
    height: "Height",
    weight: "Weight",
    bmi: "BMI",
    bodyFat: "Body fat",
    ast: "AST",
    alt: "ALT",
    egfr: "eGFR",
    module: "Clinical module",
    startDate: "Start date",
    schedule: "Medication schedule",
    scenarioA: "Scenario A",
    scenarioB: "Scenario B",
    drug: "Drug",
    route: "Route",
    dose: "Dose",
    interval: "Interval (days)",
    metrics: "Predicted PK metrics",
    peak: "Peak",
    trough: "Trough",
    avg: "Average",
    fluctuation: "Fluctuation",
    chart: "Concentration over time",
    surgery: "Procedure / surgery plan",
    surgeryDate: "Procedure date",
    stop: "Stop before",
    resume: "Resume after",
    days: "days",
    safety: "Warnings and monitoring",
    monitoring: "Monitoring",
    disclaimer: "Disclaimer",
    disclaimerBody:
      "This report is a mathematical simulation, not a medical device. Always consult a physician or pharmacist before changing a dose or schedule.",
    print: "Print this page (⌘P / Ctrl+P) to save it as a PDF.",
  },
};

function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Inline SVG so the report is a single self-contained file. */
function curveSvg(tDays: number[], values: number[], valuesB: number[] | null): string {
  if (!tDays.length) {
    return "";
  }
  const width = 720;
  const height = 260;
  const padding = 36;
  const maxT = tDays[tDays.length - 1] || 1;
  const maxY = Math.max(...values, ...(valuesB ?? [0]), 1e-12) * 1.1;

  const toPath = (series: number[]) =>
    series
      .map((value, index) => {
        const x = padding + (tDays[index] / maxT) * (width - padding * 2);
        const y = height - padding - (value / maxY) * (height - padding * 2);
        return `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(" ");

  return `
<svg viewBox="0 0 ${width} ${height}" width="100%" role="img">
  <rect x="${padding}" y="${padding}" width="${width - padding * 2}" height="${height - padding * 2}" fill="#fafbff" stroke="#d6dceb"/>
  <path d="${toPath(values)}" fill="none" stroke="#2c63b4" stroke-width="2"/>
  ${valuesB ? `<path d="${toPath(valuesB)}" fill="none" stroke="#c2185b" stroke-width="2" stroke-dasharray="6 4"/>` : ""}
  <text x="${padding}" y="${padding - 12}" font-size="11" fill="#555">${maxY.toPrecision(3)}</text>
  <text x="${padding}" y="${height - 12}" font-size="11" fill="#555">0 d</text>
  <text x="${width - padding - 30}" y="${height - 12}" font-size="11" fill="#555">${maxT.toFixed(0)} d</text>
</svg>`;
}

function scheduleTable(items: ScheduleItem[], text: (typeof TEXT)["KO"]): string {
  if (!items.length) {
    return "<p>—</p>";
  }
  return `<table>
  <thead><tr><th>${text.drug}</th><th>${text.route}</th><th>${text.dose}</th><th>${text.interval}</th></tr></thead>
  <tbody>
    ${items
      .map(
        (item) =>
          `<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.type)}</td><td>${escapeHtml(
            item.dose,
          )}</td><td>${escapeHtml(item.interval)}</td></tr>`,
      )
      .join("")}
  </tbody>
</table>`;
}

function statsTable(stats: Stats | null, text: (typeof TEXT)["KO"]): string {
  if (!stats) {
    return "<p>—</p>";
  }
  return `<table>
  <thead><tr><th>${text.peak}</th><th>${text.trough}</th><th>${text.avg}</th><th>${text.fluctuation}</th></tr></thead>
  <tbody><tr>
    <td>${stats.peak.toPrecision(4)}</td>
    <td>${stats.trough.toPrecision(4)}</td>
    <td>${stats.avg.toPrecision(4)}</td>
    <td>${stats.fluctuation.toFixed(1)}%</td>
  </tr></tbody>
</table>`;
}

export function buildReportHtml(input: ReportInput): string {
  const text = TEXT[input.lang];
  const usedDrugs = [...new Set([...input.scheduleA, ...input.scheduleB].map((item) => item.drug_id))]
    .map((id) => input.drugs.find((drug) => drug.id === id))
    .filter((drug): drug is DrugPK => Boolean(drug));

  const warningField = input.lang === "EN" ? "warning_msg_en" : "warning_msg";

  return `<!doctype html>
<html lang="${input.lang === "KO" ? "ko" : "en"}">
<head>
<meta charset="utf-8"/>
<title>${text.title} — ${escapeHtml(input.profile.name)}</title>
<style>
  body { font-family: "Apple SD Gothic Neo", "Pretendard", system-ui, sans-serif; color: #1a1f2b; margin: 32px; line-height: 1.55; }
  h1 { font-size: 1.6rem; margin-bottom: 4px; }
  h2 { font-size: 1.1rem; margin-top: 28px; border-bottom: 1px solid #d6dceb; padding-bottom: 6px; }
  table { border-collapse: collapse; width: 100%; margin: 8px 0 16px; font-size: 0.92rem; }
  th, td { border: 1px solid #d6dceb; padding: 6px 8px; text-align: left; }
  th { background: #f2f5fb; }
  .meta { color: #5b6478; font-size: 0.88rem; }
  .warn { background: #fff6e8; border-left: 4px solid #e8a33d; padding: 8px 12px; margin: 8px 0; }
  .disclaimer { background: #f7f8fc; border: 1px solid #d6dceb; padding: 12px; font-size: 0.88rem; }
  .print-hint { color: #5b6478; font-size: 0.85rem; }
  @media print { .print-hint { display: none; } body { margin: 12mm; } }
</style>
</head>
<body>
  <h1>💊 ${text.title}</h1>
  <p class="meta">${text.generated}: ${new Date().toLocaleString()} · ${text.module}: ${escapeHtml(
    input.module,
  )} · ${text.startDate}: ${escapeHtml(input.startDate)}</p>
  <p class="print-hint">${text.print}</p>

  <h2>${text.profile}</h2>
  <table>
    <tbody>
      <tr><th>${text.name}</th><td>${escapeHtml(input.profile.name)}</td><th>${text.patientId}</th><td>${escapeHtml(
        input.profile.patient_id,
      )}</td></tr>
      <tr><th>${text.age}</th><td>${escapeHtml(input.profile.age)}</td><th>${text.bmi}</th><td>${input.bmi.toFixed(
        1,
      )}</td></tr>
      <tr><th>${text.height}</th><td>${escapeHtml(input.profile.height)} cm</td><th>${text.weight}</th><td>${escapeHtml(
        input.profile.weight,
      )} kg</td></tr>
      <tr><th>${text.bodyFat}</th><td>${escapeHtml(input.profile.body_fat)} %</td><th>${text.egfr}</th><td>${escapeHtml(
        input.profile.egfr,
      )}</td></tr>
      <tr><th>${text.ast}</th><td>${escapeHtml(input.profile.ast)} U/L</td><th>${text.alt}</th><td>${escapeHtml(
        input.profile.alt,
      )} U/L</td></tr>
    </tbody>
  </table>

  <h2>${text.schedule} — ${text.scenarioA}</h2>
  ${scheduleTable(input.scheduleA, text)}
  ${
    input.compareMode
      ? `<h2>${text.schedule} — ${text.scenarioB}</h2>${scheduleTable(input.scheduleB, text)}`
      : ""
  }

  <h2>${text.metrics} (${input.days} ${text.days})</h2>
  ${statsTable(input.stats, text)}
  ${input.compareMode && input.statsB ? `<p>${text.scenarioB}</p>${statsTable(input.statsB, text)}` : ""}

  <h2>${text.chart}</h2>
  ${curveSvg(input.tDays, input.concentration, input.compareMode ? input.concentrationB : null)}

  ${
    input.surgery.enabled
      ? `<h2>${text.surgery}</h2>
  <table><tbody>
    <tr><th>${text.surgeryDate}</th><td>${escapeHtml(input.surgery.date)}</td></tr>
    <tr><th>${text.stop}</th><td>${escapeHtml(input.surgery.stopDays)} ${text.days}</td></tr>
    <tr><th>${text.resume}</th><td>${escapeHtml(input.surgery.resumeDays)} ${text.days}</td></tr>
  </tbody></table>`
      : ""
  }

  <h2>${text.safety}</h2>
  ${usedDrugs
    .map((drug) => {
      const warning = (drug[warningField as keyof DrugPK] as string) || drug.warning_msg;
      return `<div>
      <p><strong>${escapeHtml(drug.name)}</strong> · ${escapeHtml(drug.risk_level)} · t½ ${escapeHtml(
        drug.half_life_h,
      )} h</p>
      ${warning ? `<p class="warn">⚠️ ${escapeHtml(warning)}</p>` : ""}
      ${
        drug.monitoring.length
          ? `<p>${text.monitoring}: ${drug.monitoring.map((item) => escapeHtml(item)).join(", ")}</p>`
          : ""
      }
    </div>`;
    })
    .join("")}

  <h2>${text.disclaimer}</h2>
  <p class="disclaimer">${text.disclaimerBody}</p>
</body>
</html>`;
}
