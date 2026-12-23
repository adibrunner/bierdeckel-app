"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const getBrowserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const getServerTimeZone = () => "Europe/Zurich";

export function CompetitionTime({ instant }: { instant: Date }) {
  const timeZone = useSyncExternalStore(subscribe, getBrowserTimeZone, getServerTimeZone);
  const formatted = instant.toLocaleString("de-DE", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  return <time dateTime={instant.toISOString()} title={timeZone}>{formatted}</time>;
}
