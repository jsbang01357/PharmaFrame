import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useI18n } from "../i18n";

export type PkChartProps = {
  tDays: number[];
  concentration: number[];
  concentrationB?: number[] | null;
  /** ISO date the simulation starts from. */
  startDate: string;
  cessation?: { stopDay: number; resumeDay: number; surgeryDay: number } | null;
  /** Hours-level formatting for short windows. */
  compact?: boolean;
};

function addDays(startDate: string, days: number): Date {
  const start = new Date(`${startDate}T00:00:00`);
  return new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
}

export function PkChart({
  tDays,
  concentration,
  concentrationB,
  startDate,
  cessation = null,
  compact = false,
}: PkChartProps) {
  const { lang, copy } = useI18n();
  const locale = lang === "KO" ? "ko-KR" : "en-US";

  const data = tDays.map((day, index) => ({
    day,
    time: addDays(startDate, day).getTime(),
    a: concentration[index],
    b: concentrationB ? concentrationB[index] : undefined,
  }));

  const dateFormat: Intl.DateTimeFormatOptions = compact
    ? { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }
    : { month: "short", day: "numeric" };

  const formatTick = (value: number) => new Date(value).toLocaleDateString(locale, dateFormat);
  const formatFull = (value: number) =>
    new Date(value).toLocaleString(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <div className="chart-card">
      <ResponsiveContainer width="100%" height={380}>
        <LineChart data={data} margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(214,220,235,0.16)" />
          <XAxis
            dataKey="time"
            type="number"
            domain={["dataMin", "dataMax"]}
            scale="time"
            tickFormatter={formatTick}
            stroke="#b8bdcb"
            minTickGap={32}
          />
          <YAxis stroke="#b8bdcb" width={70} tickFormatter={(value: number) => value.toPrecision(3)} />
          <Tooltip
            contentStyle={{ background: "#121c33", border: "1px solid rgba(214,220,235,0.16)", color: "#f6f7fb" }}
            labelFormatter={(value) => formatFull(Number(value))}
            formatter={(value: number, name) => [
              value.toPrecision(4),
              name === "a" ? copy.sidebar.scenarioA : copy.sidebar.scenarioB,
            ]}
          />

          {cessation ? (
            <ReferenceArea
              x1={addDays(startDate, cessation.stopDay).getTime()}
              x2={addDays(startDate, cessation.resumeDay).getTime()}
              fill="rgba(255, 191, 105, 0.18)"
              stroke="none"
              label={{ value: copy.procedure.cessationBand, position: "insideTop", fill: "#ffbf69" }}
            />
          ) : null}
          {cessation ? (
            <ReferenceLine
              x={addDays(startDate, cessation.surgeryDay).getTime()}
              stroke="#ff6b6b"
              strokeWidth={2}
              label={{ value: `💉 ${copy.procedure.surgeryDay}`, position: "top", fill: "#ff6b6b" }}
            />
          ) : null}

          <Line type="monotone" dataKey="a" stroke="#3f7fd6" strokeWidth={2} dot={false} isAnimationActive={false} />
          {concentrationB ? (
            <Line
              type="monotone"
              dataKey="b"
              stroke="#ff69b4"
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={false}
              isAnimationActive={false}
            />
          ) : null}
        </LineChart>
      </ResponsiveContainer>
      <p className="muted">{copy.sim.unitNote}</p>
    </div>
  );
}
