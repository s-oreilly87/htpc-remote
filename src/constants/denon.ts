import { DenonKeystroke, RemoteType } from "@/constants/remotes";
import type { DenonInput, DenonSoundMode } from "@/types/remote";

export const DENON_IP = process.env.NEXT_PUBLIC_DENON_IP ?? "";
export const DENON_HTTP_COMMAND_URL = "goform/formiPhoneAppDirect.xml";
export const DENON_HTTP_QUERY_URL = "goform/formMainZone_MainZoneXml.xml";

export const DENON_INPUTS: Record<string, DenonInput> = {
  PC: {
    label: "HTPC",
    value: "SIGAME",
    inputFuncSelect: ["HTPC"],
  },
  PHONO: {
    label: "Turntable",
    value: "SIDVD",
    inputFuncSelect: ["PHONO"],
  },
  STUDIO: {
    label: "Studio",
    value: "SICD",
    inputFuncSelect: ["STUDIO"],
  },
  TV: {
    label: "TV",
    value: "SITV",
    inputFuncSelect: ["TV_AUDIO"],
  },
  BLUETOOTH: {
    label: "Bluetooth",
    value: "SIBT",
    inputFuncSelect: ["BLUETOOTH"],
  },
  FRONT_HDMI: {
    label: "Front HDMI",
    value: "SIAUX1",
    inputFuncSelect: ["FRONT_HDMI"],
  },
};

export const DENON_SOUND_MODES: Record<string, DenonSoundMode> = {
  NONE: { label: "Select Sound Mode", value: "placeholder", selectSurround: [] },
  STEREO: { label: "Stereo", value: "MSSTEREO", selectSurround: ["STEREO"] },
  DOLBY: {
    label: "Dolby Surround",
    value: "MSDOLBY DIGITAL",
    selectSurround: ["DOLBY_SURROUND"],
  },
  DTS: {
    label: "DTS Neural:X",
    value: "MSDTS SURROUND",
    selectSurround: ["DTS_NEURAL:X"],
  },
  MULTI: {
    label: "Multi-Ch Stereo",
    value: "MSMCH STEREO",
    selectSurround: ["MULTI_CH_STEREO"],
  },
  MULTI_CH_IN: {
    label: "Multi-Ch In (5.1)",
    value: "MSSTANDARD",
    selectSurround: ["MULTI_CH_IN", "MULTI_CH_IN_7.1", "MULTI_IN", "M_CH_IN"],
  },
  ROCK_ARENA: {
    label: "Rock Arena",
    value: "MSROCK ARENA",
    selectSurround: ["ROCK_ARENA"],
  },
  JAZZ_CLUB: {
    label: "Jazz Club",
    value: "MSJAZZ CLUB",
    selectSurround: ["JAZZ_CLUB"],
  },
  MATRIX: { label: "Matrix", value: "MSMATRIX", selectSurround: ["MATRIX"] },
  VIDEO_GAME: {
    label: "Video Game",
    value: "MSVIDEO GAME",
    selectSurround: ["VIDEO_GAME"],
  },
  VIRTUAL: { label: "Virtual", value: "MSVIRTUAL", selectSurround: ["VIRTUAL"] },
  DIRECT: { label: "Direct", value: "MSDIRECT", selectSurround: ["DIRECT", "MULTI_CH_DIRECT"] },
  PURE_DIRECT: {
    label: "Pure Direct",
    value: "MSPURE DIRECT",
    selectSurround: ["PURE_DIRECT", "MULTI_CH_PURE_DIRECT", "MULTI_CH_PURE_D"],
  },
  MONO_MOVIE: {
    label: "Mono Movie",
    value: "MSMONO MOVIE",
    selectSurround: ["MONO_MOVIE"],
  },
};

export function denonSoundModeName(value: string): string {
  return value.trim().toUpperCase().replace(/^MS/, "").replace(/[ _]+/g, " ").trim();
}

export function resolveDenonSoundMode(value?: string): DenonSoundMode {
  const name = value ? denonSoundModeName(value) : "";
  if (!name) return DENON_SOUND_MODES.NONE;
  if (/\bNEURAL\s*[:-]?\s*X\b/.test(name)) return DENON_SOUND_MODES.DTS;
  if (/\bDOLBY SURROUND\b|\+\s*(?:DS|DSUR)$/.test(name)) return DENON_SOUND_MODES.DOLBY;

  const mode = Object.values(DENON_SOUND_MODES).find(({ selectSurround }) =>
    selectSurround.some((status) => denonSoundModeName(status) === name),
  );
  return mode ?? { label: name, value: `status:${name}`, selectSurround: [] };
}

export const DENON_REMOTE_META = {
  type: RemoteType.DENON,
  ip: DENON_IP,
  httpCommandUrl: DENON_HTTP_COMMAND_URL,
  httpQueryUrl: DENON_HTTP_QUERY_URL,
  keystrokes: DenonKeystroke,
} as const;
