import { DENON_INPUTS, DENON_SOUND_MODES, denonSoundModeName, resolveDenonSoundMode } from "@/constants/denon";
import type { DenonSoundMode } from "@/types/remote";

type Send = (command: string) => Promise<string[] | undefined>;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class DenonUpmixer {
  private generation = 0;

  constructor(private readonly send: Send, private readonly delay = sleep) {}

  cancel() {
    this.generation++;
  }

  private async status() {
    const line = (await this.send("MS?"))?.filter(s => s.startsWith("MS")).at(-1);
    if (!line) throw new Error("Receiver returned no sound mode");
    return line;
  }

  private async cycle(target: DenonSoundMode, generation: number, status: string, guardInput = false) {
    const seen = new Set<string>();
    // The first press can merely open the Music menu. Allow that one repeat.
    for (let press = 0; press < 14 && generation === this.generation; press++) {
      if (resolveDenonSoundMode(status).value === target.value) return status;
      if (press > 1 && seen.has(status)) break;
      seen.add(status);
      if (guardInput) {
        const input = await this.send("SI?");
        if (generation !== this.generation || !input?.includes(DENON_INPUTS.PC.value)) return;
      }
      await this.send("MSMUSIC");
      await this.delay(300);
      if (generation !== this.generation) return;
      status = await this.status();
    }
    if (generation !== this.generation) return;
    if (resolveDenonSoundMode(status).value === target.value) return status;
    throw new Error(`Music cycle did not reach ${target.label}. Last receiver mode: ${status}`);
  }

  async select(target: DenonSoundMode) {
    const generation = ++this.generation;
    return this.cycle(target, generation, await this.status());
  }

  armForPcm() {
    const generation = ++this.generation;
    // Runs on the HTPC even after Android switches away from the remote.
    console.info("Denon 5.1 preset: waiting for multichannel PCM on the HTPC input");
    void this.waitForPcm(generation).catch(error => console.error("Denon 5.1 preset:", error));
  }

  private async waitForPcm(generation: number) {
    const deadline = Date.now() + 120_000;
    while (generation === this.generation && Date.now() < deadline) {
      const input = await this.send("SI?");
      if (generation !== this.generation) return;
      if (!input?.includes(DENON_INPUTS.PC.value)) {
        console.info("Denon 5.1 preset: stopped watching after input readback", input);
        return;
      }
      const status = await this.status();
      // A Quick Select can briefly report the saved upmixer before playback starts.
      // Stay armed until a PCM mode actually needs changing.
      if (resolveDenonSoundMode(status) !== DENON_SOUND_MODES.DOLBY &&
          /^(?:MULTI (?:CH )?IN|M CH IN)\b/.test(denonSoundModeName(status))) {
        const result = await this.cycle(DENON_SOUND_MODES.DOLBY, generation, status, true);
        if (result) console.info("Denon 5.1 preset: confirmed", result);
        return;
      }
      await this.delay(1000);
    }
  }
}
