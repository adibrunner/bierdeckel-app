"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import type { PointsProgressionStep } from "@/lib/competition-standings";

const colors = ["#2563eb", "#c2410c", "#168267", "#9333ea", "#be185d", "#887006", "#087e95"];
const shortDate = { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" } as const;

interface Props {
  data: PointsProgressionStep[];
  players: { userId: string; name: string; isViewer: boolean }[];
}

export function PointsProgressionChart({ data, players }: Props) {
  const [hidden, setHidden] = useState(() => new Set<string>());
  const series = players.map((player, i) => ({
    ...player,
    label: player.isViewer ? `${player.name} (Du)` : player.name,
    color: player.isViewer ? "var(--foreground)" : colors[i % colors.length],
    dash: !player.isViewer && i >= colors.length ? "5 3" : undefined,
  }));

  function toggle(userId: string) {
    setHidden((previous) => {
      const next = new Set(previous);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  function formatDate(index: string | number | undefined, full = false) {
    const date = data[Number(index)]?.date;
    if (date === null) return "Start";
    if (date === undefined) return "";
    return new Date(date).toLocaleString("de-DE", full ? { ...shortDate, year: "numeric" } : shortDate);
  }

  return (
    <div className="min-w-0 space-y-2">
      <ResponsiveContainer width="100%" height={260} minWidth={0}>
        <LineChart
          data={data}
          title="Kumulierter Punkteverlauf der Tippenden"
          desc="Mit den Pfeiltasten durch die ausgewerteten Termine navigieren."
          margin={{ top: 8, right: 8, bottom: 4 }}
        >
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="index"
            tickFormatter={(value) => formatDate(value)}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            minTickGap={20}
          />
          <YAxis
            allowDecimals={false}
            width={38}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            labelFormatter={(value) => formatDate(value, true)}
            formatter={(value, name) => [`${value} Pkt.`, name]}
            contentStyle={{
              fontSize: 12,
              borderRadius: 6,
              backgroundColor: "var(--popover)",
              color: "var(--popover-foreground)",
              borderColor: "var(--border)",
            }}
          />
          {series.map(({ userId, label, color, isViewer, dash }) => (
            <Line
              key={userId}
              dataKey={(step: PointsProgressionStep) => step.points[userId]}
              name={label}
              type="stepAfter"
              stroke={color}
              strokeWidth={isViewer ? 3 : 2}
              strokeDasharray={dash}
              dot={data.length <= 2}
              activeDot={{ r: 4 }}
              hide={hidden.has(userId)}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Angezeigte Punkteverläufe">
        {series.map(({ userId, label, color, dash }) => (
          <Button
            key={userId}
            type="button"
            variant="outline"
            size="xs"
            aria-pressed={!hidden.has(userId)}
            className={hidden.has(userId) ? "opacity-60" : undefined}
            onClick={() => toggle(userId)}
          >
            <span aria-hidden className="w-4 border-t-2" style={{ borderColor: color, borderTopStyle: dash ? "dashed" : "solid" }} />
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}
