export const CHRISTMAS_LIGHTS_TIME_ZONE = "America/New_York";

export interface ChristmasLightsWindow {
  /** Minutes after midnight in the configured time zone. */
  on: number;
  /** Minutes after midnight in the configured time zone. */
  off: number;
}

export interface ChristmasLightsTransition {
  hour: number;
  minute: number;
  on: boolean;
}

export const DEFAULT_CHRISTMAS_LIGHTS_WINDOWS: ChristmasLightsWindow[] = [
  { on: 5 * 60 + 45, off: 8 * 60 },
  { on: 16 * 60 + 30, off: 22 * 60 + 45 },
];

export function isValidChristmasLightsWindows(
  value: unknown,
): value is ChristmasLightsWindow[] {
  if (!Array.isArray(value) || value.length !== 2) return false;

  const windows = value as unknown[];
  if (
    !windows.every((window) => {
      if (typeof window !== "object" || window === null) return false;
      const candidate = window as Record<string, unknown>;
      return (
        Number.isInteger(candidate.on) &&
        Number.isInteger(candidate.off) &&
        (candidate.on as number) >= 0 &&
        (candidate.off as number) <= 24 * 60 - 1 &&
        (candidate.on as number) < (candidate.off as number)
      );
    })
  ) {
    return false;
  }

  const [morning, evening] = windows as ChristmasLightsWindow[];
  return morning.on < evening.on && morning.off <= evening.on;
}

export function formatScheduleTime(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function getChristmasLightsTransitions(
  windows: ChristmasLightsWindow[],
): ChristmasLightsTransition[] {
  return windows
    .flatMap(({ on, off }) => [
      { hour: Math.floor(on / 60), minute: on % 60, on: true },
      { hour: Math.floor(off / 60), minute: off % 60, on: false },
    ])
    .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
}

const ZONED_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: CHRISTMAS_LIGHTS_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function getZonedMinuteOfDay(date: Date): number {
  const parts = ZONED_TIME_FORMATTER.formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

export function getChristmasLightsScheduledState(
  date: Date,
  windows: ChristmasLightsWindow[] = DEFAULT_CHRISTMAS_LIGHTS_WINDOWS,
): boolean {
  const minuteOfDay = getZonedMinuteOfDay(date);
  const transitions = getChristmasLightsTransitions(windows);
  const previousTransition = [...transitions]
    .reverse()
    .find((transition) => transition.hour * 60 + transition.minute <= minuteOfDay);
  return previousTransition?.on ?? false;
}

export function getNextChristmasLightsTransition(
  date: Date,
  windows: ChristmasLightsWindow[] = DEFAULT_CHRISTMAS_LIGHTS_WINDOWS,
): {
  at: Date;
  on: boolean;
} {
  const transitions = getChristmasLightsTransitions(windows);
  const start = Math.floor(date.getTime() / 60_000) * 60_000;
  // Walking forward in real minutes also handles daylight-saving changes.
  for (let offset = 1; offset <= 26 * 60; offset += 1) {
    const candidate = new Date(start + offset * 60_000);
    const minuteOfDay = getZonedMinuteOfDay(candidate);
    const transition = transitions.find(
      (item) => item.hour * 60 + item.minute === minuteOfDay,
    );
    if (transition) return { at: candidate, on: transition.on };
  }
  // A valid daily schedule always has a transition within 24 hours.
  return { at: new Date(start + 24 * 60 * 60_000), on: false };
}

export function formatChristmasLightsTime(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: CHRISTMAS_LIGHTS_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
