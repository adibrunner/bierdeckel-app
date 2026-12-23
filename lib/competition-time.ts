export function toLocalDateTimeInput(instant: Date): string {
  return new Date(instant.getTime() - instant.getTimezoneOffset() * 60_000)
    .toISOString().slice(0, 16);
}

export function normalizeLocalDateTime(data: FormData, field: string) {
  const value = data.get(field);
  if (typeof value !== "string") return;

  const instant = new Date(value);
  if (Number.isFinite(instant.getTime()) && toLocalDateTimeInput(instant) === value) {
    data.set(field, instant.toISOString());
  }
}
