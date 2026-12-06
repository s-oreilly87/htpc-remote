import { useMemo, useState } from "react";
import type { MouseEvent } from "react";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faGamepad, faMusic, faTv } from "@fortawesome/free-solid-svg-icons";

import KeypressButton, { getLaunchAppFromValue } from "@/components/UI/KeypressButton";
import CustomModesCollapse from "./CustomModesCollapse";
import { AUDIO_MODES, DISPLAY_MODES, audioModeValue, displayModeValue } from "@/constants/pc";
import { ROKU_APPS } from "@/constants/roku";
import { RemoteType } from "@/constants/remotes";
import {
  killLinuxApp,
  launchLinuxApp,
  sendDenonCommand,
  sendEventToGameStreamEventGhost,
  sendEventToHTPCEventGhost,
  sendRokuLaunchCommand,
  setLinuxAudioMode,
  startLinuxPlexampPreset,
  setLinuxDisplayMode,
  setTplinkBrightness,
  toggleTplinkSwitch,
} from "@/utilities/http";
import { usePlatform } from "@/hooks/usePlatform";
import { useRokuCec } from "@/hooks/useRokuCec";
import { openPlexampAndroidApp, openQobuzAndroidApp } from "@/utilities/utils";
import type { AudioMode, DisplayMode, RokuChannel } from "@/types/remote";
import type { LinuxAudioModeCommand, LinuxDisplayModeCommand } from "@/constants/htpcControls";
import { BASEMENT_LIGHT } from "@/constants/smartHome";
import { finishDenonMusicAudioMode, recallDenonAudioMode } from "@/utilities/denonAudio";

const remote = RemoteType.PC;

interface PresetEffects {
  /** null = skip audio change for this preset */
  audioMode?: AudioMode | null;
  displayModeHTPC?: DisplayMode;
  displayModeGamestreamEventGhost?: string;
  rokuApp?: RokuChannel;
  launchApp?: string;
  killApp?: string;
  androidApp?: string;
  /** Reapply the preferred Audyssey settings after recalling a music-app mode. */
  applyAudysseyDefaults?: boolean;
  /** EventGhost event used to launch this app after applying its selected audio mode. */
  eventGhostLaunchCommand?: string;
  lightMode?: {
    deviceId: string;
    brightness?: number;
  };
}

let presetInProgress = false;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function AudioVideoPresets() {
  const { isLinux } = usePlatform();
  const [presetError, setPresetError] = useState("");
  const { wakeRoku } = useRokuCec();

  const [selectedAudioMode, setSelectedAudioMode] = useState<AudioMode>(
    AUDIO_MODES.PLACEHOLDER,
  );
  const [selectedDisplayMode, setSelectedDisplayMode] = useState<DisplayMode>(
    DISPLAY_MODES.PLACEHOLDER,
  );

  const presetToEffectsMap = useMemo<Record<string, PresetEffects>>(
    () => ({
      presetGamestream4K60: {
        audioMode: AUDIO_MODES.SURROUND51,
        displayModeHTPC: DISPLAY_MODES.HTPC_4K60_HDR,
        displayModeGamestreamEventGhost: "displayDummy4K60",
        rokuApp: ROKU_APPS.HDMI.HDMI4,
        launchApp: "launchMoonlight",
        lightMode: basementLightMode(),
      },
      presetGamestream1440p120: {
        audioMode: AUDIO_MODES.SURROUND51,
        displayModeHTPC: DISPLAY_MODES.HTPC_1440P120_HDR,
        displayModeGamestreamEventGhost: "displayDummy1440p120",
        rokuApp: ROKU_APPS.HDMI.HDMI4,
        launchApp: "launchMoonlight",
        lightMode: basementLightMode(),
      },
      presetWatchPlex: {
        // Linux: Kodi is set up to bitstream — don't change audio mode
        audioMode: isLinux ? null : AUDIO_MODES.ATMOS,
        displayModeHTPC: DISPLAY_MODES.HTPC_4K24_HDR,
        rokuApp: ROKU_APPS.HDMI.HDMI4,
        launchApp: isLinux ? "launchKodi" : "launchPlex",
        killApp: isLinux ? "launchPlexamp" : undefined,
        lightMode: basementLightMode(),
      },
      presetPlexamp: {
        launchApp: "launchPlexamp",
        eventGhostLaunchCommand: "launchPlexamp",
        killApp: "launchKodi",
        androidApp: "plexamp",
      },
      presetQobuz: {
        launchApp: "launchQobuz",
        eventGhostLaunchCommand: "launchQobuz",
        killApp: "launchKodi",
        androidApp: "qobuz",
      },
    }),
    [isLinux],
  );

  const runPreset = async (preset: PresetEffects, htpcEventGhostCommand: string) => {
    if (presetInProgress) {
      console.log("Preset already running, ignoring click");
      return;
    }

    presetInProgress = true;
    try {
      // Android browsers require the original tap gesture for app links.
      if (preset.androidApp === "qobuz") {
        openQobuzAndroidApp();
      }

      if (preset.killApp) {
        const appToKill = getLaunchAppFromValue(preset.killApp);
        if (appToKill) {
          await killLinuxApp(appToKill);
          await sleep(500);
        }
      }

      // 1. Android app
      if (preset.androidApp === "plexamp") {
        openPlexampAndroidApp();
      } else if (preset.androidApp && preset.androidApp !== "qobuz") {
        console.error(`Android app "${preset.androidApp}" is not registered in HTPCPresets`);
      }

      // 2. Roku input / app first: wake TV + select HDMI
      if (preset.rokuApp) {
        sendRokuLaunchCommand({ value: preset.rokuApp.id });
        wakeRoku();
        // give TV time to power on / lock HDMI
        await sleep(2000);
      }

      // 3. Smart lights
      if (preset.lightMode) {
        await toggleTplinkSwitch(preset.lightMode.deviceId, true);
        if (preset.lightMode.brightness !== undefined) {
          await setTplinkBrightness(preset.lightMode.deviceId, preset.lightMode.brightness);
        }
      }

      // 4. HTPC display mode (Linux → kscreen-doctor, else → EventGhost)
      if (preset.displayModeHTPC) {
        setSelectedDisplayMode(preset.displayModeHTPC);
        const value = displayModeValue(preset.displayModeHTPC, isLinux);

        if (isLinux) {
          await setLinuxDisplayMode(value as LinuxDisplayModeCommand);
        } else {
          await sendEventToHTPCEventGhost({ value: htpcEventGhostCommand });
        }

        // critical: let KWin settle after mode + scale change
        await sleep(3000);
      }

      // 5. Audio mode. Music apps need the selected HDMI profile before launch.
      let recalledMusicMode: AudioMode | undefined;
      if (preset.audioMode) {
        const value = audioModeValue(preset.audioMode, isLinux);
        let audioModeReady = true;

        if (isLinux) {
          const audioResult = await setLinuxAudioMode(value as LinuxAudioModeCommand);
          audioModeReady = audioResult.ok;
          if (!audioModeReady) {
            if (preset.applyAudysseyDefaults) {
              console.error("Music preset did not launch because the HDMI profile is unavailable:", audioResult.error);
              return;
            }
            console.error(
              "Preset audio mode failed; continuing with app launch.",
              audioResult.error,
            );
          }
        } else {
          await sendEventToHTPCEventGhost({ value });
        }

        if (audioModeReady) {
          setSelectedAudioMode(preset.audioMode);

          if (preset.audioMode.denonCmd) {
            if (preset.applyAudysseyDefaults) {
              const recalled = await recallDenonAudioMode(preset.audioMode);
              if (recalled || preset.audioMode.key === "PURE") {
                recalledMusicMode = preset.audioMode;
              }
            } else {
              // Non-music presets retain their existing Quick Select behavior.
              await sendDenonCommand({ value: preset.audioMode.denonCmd });
              await sleep(500);
            }
          }
        }
      }

      // 6. Launch app on HTPC
      await maybeLaunchApp(preset, htpcEventGhostCommand);
      if (recalledMusicMode) await finishDenonMusicAudioMode(recalledMusicMode);

      // 7. GameStream display mode on Windows (does not affect KWin)
      if (preset.displayModeGamestreamEventGhost) {
        await sendEventToGameStreamEventGhost({
          value: preset.displayModeGamestreamEventGhost,
        });
      }
    } finally {
      presetInProgress = false;
    }
  };

  const handleClick = async (event: MouseEvent<HTMLButtonElement>) => {
    const htpcEventGhostCommand = event.currentTarget.value;
    const preset = presetToEffectsMap[htpcEventGhostCommand];

    if (!preset) {
      console.warn(`No preset configured for ${htpcEventGhostCommand}`);
      return;
    }

    await runPreset(preset, htpcEventGhostCommand);
  };

  const handleAudioAppMode = async (app: "plexamp" | "qobuz", audioMode: AudioMode) => {
    setPresetError("");
    if (app === "plexamp" && isLinux && process.env.NEXT_PUBLIC_DEMO_MODE !== "true") {
      if (presetInProgress) {
        setPresetError("Another preset is still running.");
        return;
      }
      presetInProgress = true;
      try {
        const result = startLinuxPlexampPreset(audioMode.key);
        if (/Android/i.test(navigator.userAgent)) openPlexampAndroidApp();
        const response = await result;
        if (response.ok) setSelectedAudioMode(audioMode);
        else setPresetError(response.error ?? "Plexamp preset failed.");
      } finally {
        presetInProgress = false;
      }
      return;
    }
    const presetCommand = app === "plexamp" ? "presetPlexamp" : "presetQobuz";
    const preset = presetToEffectsMap[presetCommand];

    if (!preset) {
      console.warn(`No preset configured for ${presetCommand}`);
      return;
    }

    await runPreset({ ...preset, audioMode, applyAudysseyDefaults: true }, presetCommand);
  };

  async function maybeLaunchApp(preset: PresetEffects, htpcEventGhostCommand: string) {
    if (!preset.launchApp) return;

    const launchAppTarget = getLaunchAppFromValue(preset.launchApp);
    if (isLinux && launchAppTarget) {
      await launchLinuxApp(launchAppTarget);
      return;
    }

    await sendEventToHTPCEventGhost({ value: preset.eventGhostLaunchCommand ?? htpcEventGhostCommand });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-around gap-2">
        <KeypressButton
          remote={remote}
          id="preset-gamestream-4K60"
          className="btn btn-primary-pc w-1/4 flex flex-col justify-center items-center gap-0.5"
          value="presetGamestream4K60"
          onClick={handleClick}
        >
          <FontAwesomeIcon icon={faGamepad} className="h-6 w-6" />
          <span className="leading-tight text-center">Game<br/>4K60</span>
        </KeypressButton>
        <KeypressButton
          remote={remote}
          id="preset-gamestream-1440p120"
          className="btn btn-primary-pc w-1/4 flex flex-col justify-center items-center gap-0.5"
          value="presetGamestream1440p120"
          onClick={handleClick}
        >
          <FontAwesomeIcon icon={faGamepad} className="h-6 w-6" />
          <span className="leading-tight text-center text-xs">Game<br/>1440p120</span>
        </KeypressButton>
        <KeypressButton
          remote={remote}
          id="preset-watch-plex"
          className="btn btn-primary-pc w-1/4 flex flex-col justify-center items-center gap-0.5"
          value="presetWatchPlex"
          onClick={handleClick}
        >
          <FontAwesomeIcon icon={faTv} className="h-6 w-6" />
          <span className="leading-tight text-center">Watch<br/>Kodi</span>
        </KeypressButton>
        <AudioAppPresetButton
          label="Plexamp"
          onSelect={(mode) => handleAudioAppMode("plexamp", mode)}
        />
        <AudioAppPresetButton
          label="Qobuz"
          includeSurround={false}
          onSelect={(mode) => handleAudioAppMode("qobuz", mode)}
        />
      </div>
      {presetError && <p role="alert">{presetError}</p>}
      <CustomModesCollapse
        selectedAudioMode={selectedAudioMode}
        setSelectedAudioMode={setSelectedAudioMode}
        selectedDisplayMode={selectedDisplayMode}
        setSelectedDisplayMode={setSelectedDisplayMode}
      />
    </div>
  );
}

export default AudioVideoPresets;

function basementLightMode(): PresetEffects["lightMode"] {
  if (!BASEMENT_LIGHT) return undefined;

  return {
    deviceId: BASEMENT_LIGHT.id,
    ...(BASEMENT_LIGHT.kind === "dimmer" ? { brightness: 40 } : {}),
  };
}

const MUSIC_AUDIO_MODES = [
  { mode: AUDIO_MODES.PURE, label: "Stereo (Pure Direct)" },
  { mode: AUDIO_MODES.STEREO, label: "Stereo with sub" },
  { mode: AUDIO_MODES.DOLBY_UPMIX, label: "Dolby Upmix" },
  { mode: AUDIO_MODES.SURROUND51, label: "5.1 Surround" },
] as const;

interface AudioAppPresetButtonProps {
  label: string;
  includeSurround?: boolean;
  onSelect: (mode: AudioMode) => Promise<void>;
}

function AudioAppPresetButton({ label, includeSurround = true, onSelect }: AudioAppPresetButtonProps) {
  const modes = includeSurround
    ? MUSIC_AUDIO_MODES
    : MUSIC_AUDIO_MODES.filter(({ mode }) => mode !== AUDIO_MODES.SURROUND51);

  return (
    <Popover className="relative w-1/4">
      {({ close }) => (
        <>
          <PopoverButton
            type="button"
            className="btn btn-primary-pc h-full w-full flex flex-col justify-center items-center gap-0.5"
          >
            <FontAwesomeIcon icon={faMusic} className="h-6 w-6" />
            <span className="leading-tight text-center text-xs">{label}</span>
          </PopoverButton>
          <PopoverPanel className="absolute right-0 top-full z-50 mt-2 w-64 rounded-lg bg-gray-700 p-2 shadow-xl ring-1 ring-black/10">
            <div className="flex flex-col gap-1">
              {modes.map(({ mode, label: modeLabel }) => (
                <button
                  key={mode.key}
                  type="button"
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-white hover:bg-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  onClick={() => {
                    close();
                    void onSelect(mode);
                  }}
                >
                  {modeLabel}
                </button>
              ))}
            </div>
          </PopoverPanel>
        </>
      )}
    </Popover>
  );
}
