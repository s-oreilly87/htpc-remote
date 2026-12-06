import { DENON_SOUND_MODES, resolveDenonSoundMode } from "@/constants/denon";
import type { AudioMode, DenonSoundMode } from "@/types/remote";


const MODE_SETTLE_MS = 500;
const AUDYSSEY_MUSIC_MODES = ["STEREO", "DOLBY_UPMIX", "SURROUND51"];

function isDirectMode(status?: string): boolean {
  const mode = resolveDenonSoundMode(status);
  return mode === DENON_SOUND_MODES.DIRECT || mode === DENON_SOUND_MODES.PURE_DIRECT;
}

type Result = { data?: string[] | boolean; error?: unknown };

export function createMusicAudioControl(
  sendDenonCommand: (button: { value: string }) => Promise<Result>,
  sendDenonQuery: (name: string) => Promise<{ data?: string[]; error?: unknown }>,
) {
  async function readDenonMode(): Promise<string | undefined> {
    const response = await sendDenonQuery("MS");
    return response.data?.filter((line) => line.startsWith("MS")).at(-1);
  }

  async function queryDenonSoundMode(): Promise<DenonSoundMode | undefined> {
    const status = await readDenonMode();
    return status ? resolveDenonSoundMode(status) : undefined;
  }

  async function selectDenonSoundMode(mode: DenonSoundMode): Promise<DenonSoundMode | undefined> {
    const command = {
      [DENON_SOUND_MODES.DOLBY.value]: "select-dolby",
      [DENON_SOUND_MODES.DTS.value]: "select-neural-x",
    }[mode.value];
    const response = await sendDenonCommand({ value: command ?? mode.value });
    if (response.error) console.error("Denon sound mode selection failed:", response.error);
    if (command && Array.isArray(response.data) && response.data.length) {
      return resolveDenonSoundMode(response.data.at(-1));
    }
    await new Promise((resolve) => setTimeout(resolve, MODE_SETTLE_MS));
    return queryDenonSoundMode();
  }

  async function recallDenonAudioMode(mode: AudioMode): Promise<boolean> {
    if (!mode.denonCmd) return false;
    const modeResponse = await sendDenonCommand({ value: mode.denonCmd });
    if (modeResponse.error) {
      console.error("Denon audio mode selection failed:", modeResponse.error);
      return false;
    }

    // Quick Select recalls its stored state asynchronously on the AVR.
    await new Promise((resolve) => setTimeout(resolve, MODE_SETTLE_MS));
    return true;
  }

  async function readAudysseySetting(name: string): Promise<string | undefined> {
    const reply = await sendDenonQuery(name);
    return reply.data?.filter((line) => line.startsWith(`${name} `))
      .at(-1)?.slice(name.length + 1).trim();
  }

  async function ensureAudysseySetting(name: string, value: string): Promise<boolean> {
    if (await readAudysseySetting(name) === value) return true;
    const command = `${name} ${value}`;
    const response = await sendDenonCommand({ value: command });
    if (Array.isArray(response.data) && response.data.includes(command)) return true;
    if (await readAudysseySetting(name) === value) return true;
    console.error(`Denon setting "${command}" could not be confirmed:`, response.error);
    return false;
  }

  async function finishDenonMusicAudioMode(mode: AudioMode): Promise<void> {
    if (mode.key === "PURE") {
      // The HDMI profile can be ready locally while the receiver is still settling.
      const isPureDirect = async () => await queryDenonSoundMode() === DENON_SOUND_MODES.PURE_DIRECT;
      if (await isPureDirect()) return;
      await new Promise((resolve) => setTimeout(resolve, MODE_SETTLE_MS));
      if (await isPureDirect()) return;
      await recallDenonAudioMode(mode);
      if (!await isPureDirect()) console.error("Denon did not confirm Pure Direct after Quick Select retry");
      return;
    }
    if (!AUDYSSEY_MUSIC_MODES.includes(mode.key)) return;

    let status = await readDenonMode();
    if (mode.key === "SURROUND51") {
      if (isDirectMode(status)) {
        if (await recallDenonAudioMode(mode)) status = await readDenonMode();
        if (isDirectMode(status)) {
          await sendDenonCommand({ value: "MSAUTO" });
          await new Promise((resolve) => setTimeout(resolve, MODE_SETTLE_MS));
          status = await readDenonMode();
        }
      }
      const armed = await sendDenonCommand({ value: "arm-pcm-dolby" });
      if (armed.error) console.error("Could not arm Dolby Surround for PCM playback:", armed.error);
    }

    if (mode.key === "DOLBY_UPMIX" && resolveDenonSoundMode(status) !== DENON_SOUND_MODES.DOLBY) {
      await selectDenonSoundMode(DENON_SOUND_MODES.DOLBY);
      status = await readDenonMode();
      if (resolveDenonSoundMode(status) !== DENON_SOUND_MODES.DOLBY) {
        console.error("Denon did not confirm Dolby Surround:", status);
        return;
      }
    }

    if (!status || isDirectMode(status)) return;

    if (await ensureAudysseySetting("PSDYNEQ", "ON")) {
      await ensureAudysseySetting("PSREFLEV", "5");
    }
    await ensureAudysseySetting("PSDYNVOL", "LIT");
  }

  async function applyDenonMusicAudioMode(mode: AudioMode): Promise<void> {
    const recalled = await recallDenonAudioMode(mode);
    if (recalled || mode.key === "PURE") await finishDenonMusicAudioMode(mode);
  }
  return { queryDenonSoundMode, selectDenonSoundMode, recallDenonAudioMode, finishDenonMusicAudioMode, applyDenonMusicAudioMode };
}
