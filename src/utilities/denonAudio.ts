import { DENON_SOUND_MODES, denonSoundModeName, resolveDenonSoundMode } from "@/constants/denon";
import type { AudioMode, DenonSoundMode } from "@/types/remote";
import { sendDenonCommand, sendDenonQuery } from "@/utilities/http";

const MODE_SETTLE_MS = 500;
const AUDYSSEY_MUSIC_MODES = ["STEREO", "DOLBY_UPMIX", "SURROUND51"];

function isDirectMode(status?: string): boolean {
  const mode = resolveDenonSoundMode(status);
  return mode === DENON_SOUND_MODES.DIRECT || mode === DENON_SOUND_MODES.PURE_DIRECT;
}

async function readDenonMode(): Promise<string | undefined> {
  const response = await sendDenonQuery("MS");
  return response.data?.filter((line) => line.startsWith("MS")).at(-1);
}

export async function queryDenonSoundMode(): Promise<DenonSoundMode | undefined> {
  const status = await readDenonMode();
  return status ? resolveDenonSoundMode(status) : undefined;
}

export async function selectDenonSoundMode(mode: DenonSoundMode): Promise<DenonSoundMode | undefined> {
  // Try the explicit strings only on a manual selection, then read back.
  const direct = {
    [DENON_SOUND_MODES.DOLBY.value]: "MSDOLBY SURROUND",
    [DENON_SOUND_MODES.DTS.value]: "MSNEURAL-X",
  }[mode.value];
  const response = await sendDenonCommand({ value: direct ?? mode.value });
  if (response.error) console.error("Denon sound mode selection failed:", response.error);

  await new Promise((resolve) => setTimeout(resolve, MODE_SETTLE_MS));
  const current = await queryDenonSoundMode();
  if (!direct || current?.value === mode.value) return current;

  await sendDenonCommand({ value: mode.value });
  await new Promise((resolve) => setTimeout(resolve, MODE_SETTLE_MS));
  return await queryDenonSoundMode() ?? current;
}

export async function recallDenonAudioMode(mode: AudioMode): Promise<boolean> {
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

export async function finishDenonMusicAudioMode(mode: AudioMode): Promise<void> {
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
  const isMultichannel = (value?: string) =>
    !!value && /^(?:MULTI (?:CH )?IN|M CH IN)\b/.test(denonSoundModeName(value));

  if (mode.key === "SURROUND51" && !isMultichannel(status)) {
    // HDMI may still have been renegotiating at the first recall.
    if (await recallDenonAudioMode(mode)) status = await readDenonMode();
    if (isDirectMode(status)) {
      await sendDenonCommand({ value: "MSAUTO" });
      await new Promise((resolve) => setTimeout(resolve, MODE_SETTLE_MS));
      status = await readDenonMode();
    }
    if (!isMultichannel(status)) {
      console.error("Denon did not confirm a multichannel input sound mode:", status);
      return;
    }
  }

  if (mode.key === "DOLBY_UPMIX" && resolveDenonSoundMode(status) !== DENON_SOUND_MODES.DOLBY) {
    if (await recallDenonAudioMode(mode)) status = await readDenonMode();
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

export async function applyDenonMusicAudioMode(mode: AudioMode): Promise<void> {
  const recalled = await recallDenonAudioMode(mode);
  if (recalled || mode.key === "PURE") await finishDenonMusicAudioMode(mode);
}
