import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { AUDIO_MODES } from "@/constants/pc";
import { musicControl, prepareDenonForPlexamp, upmixer } from "@/api-modules/denon/musicControl";
import { runCommand } from "../lib/command";

const supported = ["PURE", "STEREO", "DOLBY_UPMIX", "SURROUND51"];
let running = false;

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const key = req.body?.mode;
  if (!supported.includes(key)) return res.status(400).json({ ok: false, error: "Invalid music mode" });
  if (running) return res.status(409).json({ ok: false, error: "A Plexamp preset is already running" });

  running = true;
  try {
    const mode = AUDIO_MODES[key];
    upmixer.cancel();
    await prepareDenonForPlexamp();
    // Plexamp will be relaunched for the new sink. Close it before PipeWire
    // tries to park its Wine stream, which can reject move-sink-input.
    await runCommand("htpc-kill", ["plexamp"]);
    await runCommand("htpc-kill", ["kodi"]).catch(error => console.warn("Kodi cleanup:", error));
    await new Promise(resolve => setTimeout(resolve, 500));
    await runCommand("htpc-audio", [mode.linuxValue!]);
    await musicControl.recallDenonAudioMode(mode);
    await runCommand("htpc-launch", ["plexamp"]);
    await musicControl.finishDenonMusicAudioMode(mode);
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Plexamp preset failed:", key, error);
    return res.status(500).json({ ok: false, error: error instanceof Error ? error.message : String(error) });
  } finally {
    running = false;
  }
}
