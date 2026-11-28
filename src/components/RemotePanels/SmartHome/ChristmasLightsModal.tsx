import { Dialog, DialogPanel } from "@headlessui/react";
import { useEffect, useRef, useState } from "react";
import { useTplinkContext } from "@/context/tplink";
import { CHRISTMAS_LIGHT_DEVICE } from "@/constants/smartHome";
import LightswitchToggle from "@/components/RemotePanels/SmartHome/LightswitchToggle";
import LoadingSpinner from "@/components/UI/LoadingSpinner";
import ModalCloseButton from "@/components/UI/ModalCloseButton";
import { toggleTplinkSwitch } from "@/utilities/http";
import {
  CHRISTMAS_LIGHTS_TIME_ZONE,
  CHRISTMAS_LIGHTS_WINDOWS,
  formatChristmasLightsTime,
  getNextChristmasLightsTransition,
} from "@/utilities/christmasLightsSchedule";
import { MODAL_INSET } from "@/utilities/modalClasses";

interface ChristmasLightsModalProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}

export default function ChristmasLightsModal({
  isOpen,
  setIsOpen,
}: ChristmasLightsModalProps) {
  const [tplinkState, updateTplinkState, refreshSwitchInfo] = useTplinkContext();
  const [now, setNow] = useState<Date | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const device = CHRISTMAS_LIGHT_DEVICE;
  const deviceState = device
    ? tplinkState.devices[device.id] ?? { powerState: false }
    : { powerState: false };

  useEffect(() => {
    if (!isOpen) return;
    setNow(new Date());
    void refreshSwitchInfo(device?.id ?? "");
    refreshTimer.current = setInterval(() => setNow(new Date()), 30_000);
    return () => {
      if (refreshTimer.current) clearInterval(refreshTimer.current);
      refreshTimer.current = null;
    };
  }, [device?.id, isOpen, refreshSwitchInfo]);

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

  const nextTransition = now ? getNextChristmasLightsTransition(now) : null;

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
              <ModalCloseButton onClick={closeModal} />
            </div>
            <div className="flex flex-col items-center gap-5">
              <div className="text-center">
                <p className="text-2xl" aria-hidden="true">🎄 ✨ ❄️</p>
                <h2 className="mt-1 text-xl font-bold tracking-wide text-amber-200">
                  Christmas Lights
                </h2>
                <p className="mt-1 text-xs tracking-widest text-green-200/80">
                  SEASONAL LIGHTING
                </p>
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
                  <p className="mb-2 text-center text-xs font-semibold uppercase tracking-wider text-green-200">
                    Daily schedule
                  </p>
                  <div className="flex flex-col gap-2">
                    {CHRISTMAS_LIGHTS_WINDOWS.map((window) => (
                      <div key={window.on} className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-green-300">ON</span>
                        <span className="text-slate-100">{window.on} – {window.off}</span>
                      </div>
                    ))}
                  </div>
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
