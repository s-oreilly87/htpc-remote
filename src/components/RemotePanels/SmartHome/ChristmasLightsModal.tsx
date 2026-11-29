import { Dialog, DialogPanel } from "@headlessui/react";
import { useEffect, useRef, useState } from "react";
import { useTplinkContext } from "@/context/tplink";
import { CHRISTMAS_LIGHT_DEVICE } from "@/constants/smartHome";
import LightswitchToggle from "@/components/RemotePanels/SmartHome/LightswitchToggle";
import LoadingSpinner from "@/components/UI/LoadingSpinner";
import ModalCloseButton from "@/components/UI/ModalCloseButton";
import { fetchTplinkInfo, toggleTplinkSwitch } from "@/utilities/http";
import {
  CHRISTMAS_LIGHTS_TIME_ZONE,
  DEFAULT_CHRISTMAS_LIGHTS_WINDOWS,
  formatChristmasLightsTime,
  formatScheduleTime,
  getNextChristmasLightsTransition,
  type ChristmasLightsWindow,
} from "@/utilities/christmasLightsSchedule";
import { MODAL_INSET } from "@/utilities/modalClasses";

interface ChristmasLightsModalProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}

interface ScheduleApiResponse {
  windows?: ChristmasLightsWindow[];
  error?: string;
}

const WINDOW_LABELS = ["AM", "PM"];

export default function ChristmasLightsModal({
  isOpen,
  setIsOpen,
}: ChristmasLightsModalProps) {
  const [tplinkState, updateTplinkState, refreshSwitchInfo] = useTplinkContext();
  const [now, setNow] = useState<Date | null>(null);
  const [scheduleWindows, setScheduleWindows] = useState<ChristmasLightsWindow[]>(
    DEFAULT_CHRISTMAS_LIGHTS_WINDOWS.map((window) => ({ ...window })),
  );
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const device = CHRISTMAS_LIGHT_DEVICE;

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    setNow(new Date());
    void refreshSwitchInfo(device?.id ?? "");
    setScheduleLoading(true);
    setScheduleError(null);
    void fetch("/api/christmas-lights/schedule")
      .then(async (response) => {
        const result = (await response.json()) as ScheduleApiResponse;
        if (!response.ok || !result.windows) {
          throw new Error(result.error ?? "Could not load the schedule");
        }
        if (active) setScheduleWindows(result.windows);
      })
      .catch((error: unknown) => {
        if (active) {
          setScheduleError(
            error instanceof Error ? error.message : "Could not load the schedule",
          );
        }
      })
      .finally(() => {
        if (active) setScheduleLoading(false);
      });

    refreshTimer.current = setInterval(() => {
      setNow(new Date());
      if (device) {
        void fetchTplinkInfo(device.id).then((result) => {
          if (active && result.data) {
            updateTplinkState({ [device.id]: result.data });
          }
        });
      }
    }, 15_000);
    return () => {
      active = false;
      if (refreshTimer.current) clearInterval(refreshTimer.current);
      refreshTimer.current = null;
    };
  }, [device?.id, isOpen, refreshSwitchInfo, updateTplinkState]);

  function closeModal() {
    setIsOpen(false);
  }

  const handleToggle = async (event: React.MouseEvent<HTMLButtonElement>) => {
    if (!device) return;
    const [deviceId, onOff] = event.currentTarget.value.split("/");
    const on = onOff === "on";
    const current = tplinkState.devices[deviceId] ?? { powerState: false };
    updateTplinkState({ [deviceId]: { ...current, powerState: on, error: undefined } });
    const result = await toggleTplinkSwitch(deviceId, on);
    if (!result.ok) {
      updateTplinkState({
        [deviceId]: {
          ...current,
          error: typeof result.error === "string" ? result.error : "Could not control device",
        },
      });
    }
  };

  function updateScheduleTime(index: number, key: "on" | "off", value: string) {
    const match = /^(\d{2}):(\d{2})$/.exec(value);
    if (!match) return;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return;
    const minutes = hour * 60 + minute;
    setScheduleWindows((current) =>
      current.map((window, windowIndex) =>
        windowIndex === index ? { ...window, [key]: minutes } : window,
      ),
    );
  }

  async function saveSchedule() {
    setScheduleSaving(true);
    setScheduleError(null);
    try {
      const response = await fetch("/api/christmas-lights/schedule", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ windows: scheduleWindows }),
      });
      const result = (await response.json()) as ScheduleApiResponse;
      if (!response.ok || !result.windows) {
        throw new Error(result.error ?? "Could not save the schedule");
      }
      setScheduleWindows(result.windows);
      setNow(new Date());
    } catch (error) {
      setScheduleError(
        error instanceof Error ? error.message : "Could not save the schedule",
      );
    } finally {
      setScheduleSaving(false);
    }
  }

  const nextTransition = now
    ? getNextChristmasLightsTransition(now, scheduleWindows)
    : null;

  return (
    <Dialog open={isOpen} onClose={closeModal} className="relative z-[70]">
      <div className={`${MODAL_INSET} z-50 bg-black/65`} />
      <div className={`${MODAL_INSET} z-50 overflow-y-auto`}>
        <div className="flex min-h-full items-center justify-center p-4 text-center">
          <DialogPanel
            transition
            className="relative top-[-0.75rem] w-full max-w-sm transform overflow-hidden rounded-2xl border border-amber-400/50 bg-gradient-to-br from-red-950 via-slate-900 to-green-950 p-6 text-left shadow-2xl shadow-red-950/40 transition duration-300 ease-out data-closed:scale-95 data-closed:opacity-0"
          >
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-red-500 via-amber-300 to-green-500" />
            <div className="mt-1 flex justify-end">
              <ModalCloseButton onClick={closeModal} className="!right-3 !top-3" />
            </div>
            <div className="flex flex-col items-center gap-5">
              <div className="text-center">
                <p className="text-2xl" aria-hidden="true">🎄 ✨ ❄️</p>
                <h2 className="mt-1 text-xl font-bold tracking-wide text-amber-200">
                  Christmas Lights
                </h2>
              </div>

              {device && !tplinkState.loading ? (
                <div className="w-full rounded-xl border border-amber-200/20 bg-black/20 px-4 py-4">
                  <LightswitchToggle
                    lightSwitch={device}
                    handleToggle={handleToggle}
                  />
                </div>
              ) : (
                <div className="flex h-28 flex-col items-center justify-center gap-3 text-amber-200">
                  Connecting to Christmas lights…
                  <LoadingSpinner color="amber-400" size={30} />
                </div>
              )}

              <div className="w-full rounded-xl border border-green-300/25 bg-green-950/40 p-4">
                <p className="text-center text-sm font-semibold text-amber-200">
                  {nextTransition
                    ? `Lights will turn ${nextTransition.on ? "on" : "off"} automatically at ${formatChristmasLightsTime(nextTransition.at)}`
                    : "Checking the next scheduled transition…"}
                </p>
                <div className="mt-3 border-t border-green-200/20 pt-3">
                  <p className="mb-3 text-center text-xs font-semibold uppercase tracking-wider text-green-200">
                    Daily schedule
                  </p>
                  <div className="flex flex-col gap-3">
                    {scheduleWindows.map((window, index) => (
                      <div key={WINDOW_LABELS[index]} className="grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 text-sm">
                        <span className="font-semibold text-green-300">
                          {WINDOW_LABELS[index]}
                        </span>
                        <label className="flex flex-col gap-1 text-center text-[10px] font-semibold uppercase tracking-wide text-green-200/70">
                          On
                          <input
                            type="time"
                            value={formatScheduleTime(window.on)}
                            disabled={scheduleLoading || scheduleSaving}
                            onChange={(event) => updateScheduleTime(index, "on", event.target.value)}
                            className="w-full min-w-0 rounded-md border border-green-200/25 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 scheme-dark disabled:opacity-50"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-center text-[10px] font-semibold uppercase tracking-wide text-green-200/70">
                          Off
                          <input
                            type="time"
                            value={formatScheduleTime(window.off)}
                            disabled={scheduleLoading || scheduleSaving}
                            onChange={(event) => updateScheduleTime(index, "off", event.target.value)}
                            className="w-full min-w-0 rounded-md border border-green-200/25 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 scheme-dark disabled:opacity-50"
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void saveSchedule()}
                    disabled={scheduleLoading || scheduleSaving}
                    className="mt-4 w-full rounded-lg border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-sm font-semibold text-amber-100 transition hover:bg-amber-300/20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {scheduleSaving ? "Saving…" : "Save schedule"}
                  </button>
                  {scheduleError && (
                    <p role="alert" className="mt-2 text-center text-xs text-red-300">
                      {scheduleError}
                    </p>
                  )}
                  <p className="mt-3 text-center text-[11px] text-green-100/60">
                    Eastern Time · {CHRISTMAS_LIGHTS_TIME_ZONE}
                  </p>
                </div>
              </div>
              <p className="text-center text-xs text-amber-100/60">
                Manual changes hold until the next scheduled transition.
              </p>
            </div>
          </DialogPanel>
        </div>
      </div>
    </Dialog>
  );
}
