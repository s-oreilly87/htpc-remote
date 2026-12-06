import { promisify } from "util";
import denon from "./denon-telnet";
import { DenonUpmixer } from "./upmixer";
import { DENON_SOUND_MODES } from "@/constants/denon";
import { createMusicAudioControl } from "@/utilities/musicAudioControl";

const cmd = promisify(denon.cmd).bind(denon);
declare global {
  var _denonUpmixer: DenonUpmixer | undefined;
}
export const upmixer = global._denonUpmixer ??= new DenonUpmixer(cmd);

async function sendLine(command: string) {
  try {
    return { data: await cmd(command) };
  } catch (error) {
    console.error("Denon preset command failed:", command, error);
    return { error };
  }
}

export const musicControl = createMusicAudioControl(async ({ value }) => {
  if (value === "arm-pcm-dolby") {
    upmixer.armForPcm();
    return {};
  }
  if (value === "select-dolby") {
    const status = await upmixer.select(DENON_SOUND_MODES.DOLBY);
    return { data: status ? [status] : [] };
  }
  if (value.startsWith("MS")) upmixer.cancel();
  return sendLine(value);
}, name => sendLine(name === "MS" ? "MS?" : name + " ?"));
