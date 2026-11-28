export const CHRISTMAS_LIGHTS_TIME_ZONE = "America/New_York";

export interface ChristmasLightsTransition {
  hour: number;
  minute: number;
  on: boolean;
}

export const CHRISTMAS_LIGHTS_TRANSITIONS: ChristmasLightsTransition[] = [
  { hour: 6, minute: 45, on: true },
  { hour: 8, minute: 0, on: false },
  { hour: 17, minute: 0, on: true },
  { hour: 22, minute: 30, on: false },
];

export const CHRISTMAS_LIGHTS_WINDOWS = [
  { on: "6:45 AM", off: "8:00 AM" },
  { on: "5:00 PM", off: "10:30 PM" },
];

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

export function getChristmasLightsScheduledState(date: Date): boolean {
  const minuteOfDay = getZonedMinuteOfDay(date);
  const previousTransition = [...CHRISTMAS_LIGHTS_TRANSITIONS]
    .reverse()
    .find((transition) => transition.hour * 60 + transition.minute <= minuteOfDay);
  return previousTransition?.on ?? false;
}

export function getNextChristmasLightsTransition(date: Date): {
  at: Date;
  on: boolean;
} {
  const start = Math.floor(date.getTime() / 60_000) * 60_000;
  // Walking forward in real minutes also handles daylight-saving changes.
  for (let offset = 1; offset <= 26 * 60; offset += 1) {
    const candidate = new Date(start + offset * 60_000);
    const minuteOfDay = getZonedMinuteOfDay(candidate);
    const transition = CHRISTMAS_LIGHTS_TRANSITIONS.find(
      (item) => item.hour * 60 + item.minute === minuteOfDay,
    );
    if (transition) return { at: candidate, on: transition.on };
  }
  // The schedule always has a transition within 24 hours.
  return { at: new Date(start + 24 * 60 * 60_000), on: false };
}

export function formatChristmasLightsTime(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: CHRISTMAS_LIGHTS_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
