import { homedir } from "node:os";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import client from "@/api-modules/tplink/tplink-client";
import { CHRISTMAS_LIGHT_DEVICE } from "@/constants/smartHome";
import {
  DEFAULT_CHRISTMAS_LIGHTS_WINDOWS,
  getChristmasLightsScheduledState,
  getNextChristmasLightsTransition,
  isValidChristmasLightsWindows,
  type ChristmasLightsWindow,
} from "@/utilities/christmasLightsSchedule";

interface PowerDevice {
  getPowerState(): Promise<boolean>;
  setPowerState(powerState: boolean): Promise<unknown> | unknown;
}

interface ManualOverride {
  powerState: boolean;
  expiresAt: number;
}

const INTERVAL_MS = 15_000;
const STATE_DIRECTORY = join(
  process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state"),
  "htpc-remote",
);
const OVERRIDE_FILE = join(STATE_DIRECTORY, "christmas-lights-override.json");
const SCHEDULE_FILE = join(STATE_DIRECTORY, "christmas-lights-schedule.json");

let interval: ReturnType<typeof setInterval> | null = null;
let startPromise: Promise<void> | null = null;
let manualOverride: ManualOverride | null = null;
let scheduleWindows: ChristmasLightsWindow[] = DEFAULT_CHRISTMAS_LIGHTS_WINDOWS.map(
  (window) => ({ ...window }),
);
let scheduleLoadPromise: Promise<void> | null = null;
let reconciliationInProgress = false;
let lastErrorAt = 0;

async function persistJson(file: string, value: unknown): Promise<void> {
  await mkdir(STATE_DIRECTORY, { recursive: true });
  const temporaryFile = `${file}.tmp`;
  await writeFile(temporaryFile, JSON.stringify(value), "utf8");
  await rename(temporaryFile, file);
}

async function clearPersistedOverride(): Promise<void> {
  try {
    await unlink(OVERRIDE_FILE);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code !== "ENOENT") {
      console.error("[Christmas lights] Could not clear saved manual override:", error);
    }
  }
}

async function ensureScheduleLoaded(): Promise<void> {
  if (!scheduleLoadPromise) {
    scheduleLoadPromise = (async () => {
      try {
        const parsed: unknown = JSON.parse(await readFile(SCHEDULE_FILE, "utf8"));
        if (isValidChristmasLightsWindows(parsed)) {
          scheduleWindows = parsed.map((window) => ({ ...window }));
        }
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
          console.warn("[Christmas lights] Could not read saved schedule; using defaults:", error);
        }
      }
    })();
  }
  await scheduleLoadPromise;
}

export async function getChristmasLightsSchedule(): Promise<ChristmasLightsWindow[]> {
  await ensureScheduleLoaded();
  return scheduleWindows.map((window) => ({ ...window }));
}

export async function updateChristmasLightsSchedule(
  windows: unknown,
): Promise<ChristmasLightsWindow[]> {
  if (!isValidChristmasLightsWindows(windows)) {
    throw new Error("Invalid schedule: provide two non-overlapping daily ON windows");
  }

  await ensureScheduleLoaded();
  scheduleWindows = windows.map((window) => ({ ...window }));
  await persistJson(SCHEDULE_FILE, scheduleWindows);

  // A schedule edit takes effect immediately rather than leaving an old
  // manual override in place until its former transition time.
  manualOverride = null;
  await clearPersistedOverride();
  await reconcileSchedule();

  return getChristmasLightsSchedule();
}

async function loadPersistedOverride(): Promise<void> {
  try {
    const parsed: unknown = JSON.parse(await readFile(OVERRIDE_FILE, "utf8"));
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "powerState" in parsed &&
      typeof parsed.powerState === "boolean" &&
      "expiresAt" in parsed &&
      typeof parsed.expiresAt === "number" &&
      parsed.expiresAt > Date.now()
    ) {
      manualOverride = {
        powerState: parsed.powerState,
        expiresAt: parsed.expiresAt,
      };
      console.info("[Christmas lights] Restored manual override after server restart");
      return;
    }
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      console.warn("[Christmas lights] Could not read saved manual override:", error);
    }
  }

  manualOverride = null;
  await clearPersistedOverride();
}

async function applyPowerState(powerState: boolean): Promise<void> {
  if (!CHRISTMAS_LIGHT_DEVICE) return;

  const applyAndVerify = async () => {
    const device = (await client.getDevice(
      {
        host: CHRISTMAS_LIGHT_DEVICE.ip,
        childId: CHRISTMAS_LIGHT_DEVICE.childId,
      },
      { timeout: 5_000 },
    )) as PowerDevice;

    // Read the relay itself instead of trusting an in-memory cache. This also
    // detects a missed command or a manual change made outside this app.
    const currentState = await device.getPowerState();
    if (currentState !== powerState) {
      await device.setPowerState(powerState);
    }

    const confirmedState = await device.getPowerState();
    if (confirmedState !== powerState) {
      throw new Error(
        `Relay verification failed: requested ${powerState ? "ON" : "OFF"}, read back ${confirmedState ? "ON" : "OFF"}`,
      );
    }
  };

  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      applyAndVerify(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Timed out applying Christmas lights state")),
          12_000,
        );
      }),
    ]);
    lastErrorAt = 0;
    console.info(
      `[Christmas lights] Verified relay state ${powerState ? "ON" : "OFF"}`,
    );
  } catch (error) {
    if (Date.now() - lastErrorAt > 60_000) {
      console.error("[Christmas lights] Could not apply scheduled state:", error);
      lastErrorAt = Date.now();
    }
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function reconcileSchedule(): Promise<void> {
  if (reconciliationInProgress) return;
  reconciliationInProgress = true;
  try {
    await ensureScheduleLoaded();
    const now = Date.now();
    if (manualOverride && now >= manualOverride.expiresAt) {
      manualOverride = null;
      await clearPersistedOverride();
    }
    const desiredState =
      manualOverride?.powerState ??
      getChristmasLightsScheduledState(new Date(now), scheduleWindows);
    // Check the physical relay on every tick. If a previous command was
    // missed or the device changed independently, the scheduler retries.
    await applyPowerState(desiredState);
  } finally {
    reconciliationInProgress = false;
  }
}

export async function recordChristmasLightsManualOverride(powerState: boolean): Promise<void> {
  await ensureScheduleLoaded();
  const nextTransition = getNextChristmasLightsTransition(new Date(), scheduleWindows);
  manualOverride = {
    powerState,
    expiresAt: nextTransition.at.getTime(),
  };
  // The API route has already sent the manual command to the plug.
  try {
    await persistJson(OVERRIDE_FILE, manualOverride);
  } catch (error) {
    console.error("[Christmas lights] Could not persist manual override:", error);
  }
}

async function initializeScheduler(): Promise<void> {
  await ensureScheduleLoaded();
  await loadPersistedOverride();
}

export function startChristmasLightsScheduler(): void {
  if (startPromise || interval || !CHRISTMAS_LIGHT_DEVICE || process.env.NEXT_PUBLIC_DEMO_MODE === "true") {
    return;
  }

  console.info("[Christmas lights] Starting daily schedule (America/New_York)");

  // Start the polling loop before the first network operation. A stalled
  // initial device request must never prevent all future schedule checks.
  interval = setInterval(() => {
    void reconcileSchedule();
  }, INTERVAL_MS);

  startPromise = initializeScheduler()
    .then(() => reconcileSchedule())
    .catch((error: unknown) => {
      console.error("[Christmas lights] Scheduler initialization failed:", error);
    });
}
