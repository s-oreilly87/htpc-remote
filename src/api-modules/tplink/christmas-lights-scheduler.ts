import { homedir } from "node:os";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import client from "@/api-modules/tplink/tplink-client";
import { CHRISTMAS_LIGHT_DEVICE } from "@/constants/smartHome";
import { getChristmasLightsScheduledState, getNextChristmasLightsTransition } from "@/utilities/christmasLightsSchedule";

interface PowerDevice {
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

let interval: ReturnType<typeof setInterval> | null = null;
let startPromise: Promise<void> | null = null;
let manualOverride: ManualOverride | null = null;
let lastAppliedState: boolean | null = null;
let reconciliationInProgress = false;
let lastErrorAt = 0;

async function persistManualOverride(override: ManualOverride): Promise<void> {
  await mkdir(STATE_DIRECTORY, { recursive: true });
  const temporaryFile = `${OVERRIDE_FILE}.tmp`;
  await writeFile(temporaryFile, JSON.stringify(override), "utf8");
  await rename(temporaryFile, OVERRIDE_FILE);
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
  try {
    const device = (await client.getDevice({
      host: CHRISTMAS_LIGHT_DEVICE.ip,
      childId: CHRISTMAS_LIGHT_DEVICE.childId,
    })) as PowerDevice;
    await device.setPowerState(powerState);
    lastAppliedState = powerState;
    lastErrorAt = 0;
    console.info(`[Christmas lights] State set to ${powerState ? "ON" : "OFF"}`);
  } catch (error) {
    if (Date.now() - lastErrorAt > 60_000) {
      console.error("[Christmas lights] Could not apply scheduled state:", error);
      lastErrorAt = Date.now();
    }
  }
}

async function reconcileSchedule(): Promise<void> {
  if (reconciliationInProgress) return;
  reconciliationInProgress = true;
  try {
    const now = Date.now();
    if (manualOverride && now >= manualOverride.expiresAt) {
      manualOverride = null;
      await clearPersistedOverride();
    }
    const desiredState = manualOverride?.powerState ??
      getChristmasLightsScheduledState(new Date(now));
    if (desiredState !== lastAppliedState) {
      await applyPowerState(desiredState);
    }
  } finally {
    reconciliationInProgress = false;
  }
}

export async function recordChristmasLightsManualOverride(powerState: boolean): Promise<void> {
  const nextTransition = getNextChristmasLightsTransition(new Date());
  manualOverride = {
    powerState,
    expiresAt: nextTransition.at.getTime(),
  };
  // The API route has already sent the manual command to the plug.
  lastAppliedState = powerState;
  try {
    await persistManualOverride(manualOverride);
  } catch (error) {
    console.error("[Christmas lights] Could not persist manual override:", error);
  }
}

async function initializeScheduler(): Promise<void> {
  await loadPersistedOverride();
  await reconcileSchedule();
  interval = setInterval(() => {
    void reconcileSchedule();
  }, INTERVAL_MS);
}

export function startChristmasLightsScheduler(): void {
  if (startPromise || !CHRISTMAS_LIGHT_DEVICE || process.env.NEXT_PUBLIC_DEMO_MODE === "true") {
    return;
  }

  console.info("[Christmas lights] Starting daily schedule (America/New_York)");
  startPromise = initializeScheduler();
}
