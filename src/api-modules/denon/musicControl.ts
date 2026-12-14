import { promisify } from "util";
import denon from "./denon-telnet";
import { DenonUpmixer } from "./upmixer";
import { DENON_INPUTS, DENON_SOUND_MODES } from "@/constants/denon";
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

export async function prepareDenonForPlexamp(): Promise<void> {
  // A stale connection or silent setter can time out. Verify state on
  // the next connection before touching the current playback session.
  const read = async (query: string) => (await sendLine(query)).data?.at(-1);
  if (await read("ZM?") !== "ZMON") {
    await sendLine("ZMON");
    // Allow the receiver to initialize before sending input or mode commands.
    await new Promise(resolve => setTimeout(resolve, 1000));
    if (await read("ZM?") !== "ZMON") {
      throw new Error("Could not confirm Denon main zone power on");
    }
  }

  const input = DENON_INPUTS.PC.value;
  if (await read("SI?") !== input) {
    await sendLine(input);
    if (await read("SI?") !== input) {
      throw new Error("Could not confirm Denon HTPC input");
    }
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
