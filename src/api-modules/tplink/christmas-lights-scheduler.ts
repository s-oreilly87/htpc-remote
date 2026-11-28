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
let interval: ReturnType<typeof setInterval> | null = null;
let manualOverride: ManualOverride | null = null;
let lastAppliedState: boolean | null = null;
let lastErrorAt = 0;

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
    console.info(`[Christmas lights] Scheduled state set to ${powerState ? "ON" : "OFF"}`);
  } catch (error) {
    if (Date.now() - lastErrorAt > 60_000) {
      console.error("[Christmas lights] Could not apply scheduled state:", error);
      lastErrorAt = Date.now();
    }
  }
}

async function reconcileSchedule(): Promise<void> {
  const now = Date.now();
  if (manualOverride && now >= manualOverride.expiresAt) {
    manualOverride = null;
  }
  const desiredState = manualOverride?.powerState ??
    getChristmasLightsScheduledState(new Date(now));
  if (desiredState !== lastAppliedState) {
    await applyPowerState(desiredState);
  }
}

export function recordChristmasLightsManualOverride(powerState: boolean): void {
  const nextTransition = getNextChristmasLightsTransition(new Date());
  manualOverride = {
    powerState,
    expiresAt: nextTransition.at.getTime(),
  };
  // The API route has already sent the manual command to the plug.
  lastAppliedState = powerState;
}

export function startChristmasLightsScheduler(): void {
  if (interval || !CHRISTMAS_LIGHT_DEVICE || process.env.NEXT_PUBLIC_DEMO_MODE === "true") {
    return;
  }

  console.info("[Christmas lights] Starting daily schedule (America/New_York)");
  void reconcileSchedule();
  interval = setInterval(() => {
    void reconcileSchedule();
  }, INTERVAL_MS);
}
