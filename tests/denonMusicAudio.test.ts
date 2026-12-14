import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import * as ts from "typescript";

const require = createRequire(import.meta.url);

function load(path: string, mocks: Record<string, unknown>) {
  const source = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const moduleRecord = { exports: {} };
  vm.runInNewContext(`(function(require,module,exports){${source}\n})`, {
    global: {},
    console,
    process,
    setTimeout,
    clearTimeout,
    Buffer,
  })(
    (name: string) => mocks[name] ?? require(name),
    moduleRecord,
    moduleRecord.exports,
  );
  return moduleRecord.exports;
}

const denon = load("src/constants/denon.ts", {
  "@/constants/remotes": { DenonKeystroke: {}, RemoteType: { DENON: "denon" } },
}) as typeof import("../src/constants/denon");

function musicFixture(initialStatus: string, settings: Record<string, string> = {}, modeReplies: string[] = []) {
  const calls: string[] = [];
  let status = initialStatus;
  const { createMusicAudioControl } = load("src/utilities/musicAudioControl.ts", {
    "@/constants/denon": denon,
  }) as typeof import("../src/utilities/musicAudioControl");
  const utilities = createMusicAudioControl(
    async ({ value }: { value: string }) => {
      calls.push(value);
      const [name, setting] = value.split(" ");
      if (name.startsWith("PS")) settings[name] = setting;
      if (value === "MSAUTO") status = "MSMULTI CH IN";
      if (value === "select-neural-x") return { data: ["MSM CH IN+NEURAL:X"] };
      return {};
    },
    async (name: string) => {
      calls.push(`${name}?`);
      return { data: name === "MS" ? [modeReplies.shift() ?? status] : [`${name} ${settings[name] ?? "OFF"}`] };
    },
  );
  return { ...utilities, calls };
}

const dolbyMode = { key: "DOLBY_UPMIX", label: "Dolby Upmix", egValue: "", denonCmd: "MSDOLBY DIGITAL" };

test("music mode can launch after recall and only then read and adjust Audyssey", async () => {
  const fixture = musicFixture("MSDOLBY SURROUND", { PSDYNVOL: "LIT" });
  assert.equal(await fixture.recallDenonAudioMode(dolbyMode), true);
  assert.deepEqual(fixture.calls, ["MSDOLBY DIGITAL"]);
  fixture.calls.push("launch");
  await fixture.finishDenonMusicAudioMode(dolbyMode);
  assert.deepEqual(fixture.calls, [
    "MSDOLBY DIGITAL", "launch", "MS?",
    "PSDYNEQ?",
    "PSDYNEQ ON",
    "PSDYNEQ?",
    "PSREFLEV?",
    "PSREFLEV 5",
    "PSREFLEV?",
    "PSDYNVOL?",
  ]);
});

test("Pure Direct and Atmos recall without Audyssey traffic", async () => {
  const fixture = musicFixture("MSPURE DIRECT");
  await fixture.applyDenonMusicAudioMode({ ...dolbyMode, key: "PURE", denonCmd: "MSQUICK1" });
  await fixture.applyDenonMusicAudioMode({ ...dolbyMode, key: "ATMOS", denonCmd: "MSQUICK4" });
  assert.deepEqual(fixture.calls, ["MSQUICK1", "MS?", "MSQUICK4"]);
});

test("5.1 retries a recall stuck in Pure Direct, then arms the PCM upmixer after Auto", async () => {
  const fixture = musicFixture("MSPURE DIRECT", { PSDYNEQ: "ON", PSREFLEV: "5", PSDYNVOL: "LIT" });
  await fixture.applyDenonMusicAudioMode({ ...dolbyMode, key: "SURROUND51", denonCmd: "MSQUICK3" });
  assert.deepEqual(fixture.calls, [
    "MSQUICK3", "MS?", "MSQUICK3", "MS?", "MSAUTO", "MS?", "arm-pcm-dolby",
    "PSDYNEQ?", "PSREFLEV?", "PSDYNVOL?",
  ]);
});

test("HTTP and Telnet aliases choose the actual upmixer and keep native formats distinct", () => {
  const { resolveDenonSoundMode: resolve, DENON_SOUND_MODES: modes } = denon;
  assert.equal(resolve("MULTI_IN_+_DOLBY_SURROUND"), modes.DOLBY);
  assert.equal(resolve("MSM CH IN+DS"), modes.DOLBY);
  assert.equal(resolve("MULTI_IN_+_NEURAL:X"), modes.DTS);
  assert.equal(resolve("MSM CH IN+NEURAL-X"), modes.DTS);
  assert.equal(resolve("MSMULTI CH IN"), modes.MULTI_CH_IN);
  assert.equal(resolve("MSDOLBY DIGITAL").label, "DOLBY DIGITAL");
  assert.equal(resolve("MSDTS:X MSTR").label, "DTS:X MSTR");
});

test("manual Neural:X selection reads back the direct result without a redundant command", async () => {
  const fixture = musicFixture("MSMULTI CH IN");
  assert.equal(await fixture.selectDenonSoundMode(denon.DENON_SOUND_MODES.DTS), denon.DENON_SOUND_MODES.DTS);
  assert.deepEqual(fixture.calls, ["select-neural-x"]);
});

test("Dolby upmix uses the explicit Denon Dolby Surround mode, not a Quick Select memory", () => {
  const { AUDIO_MODES } = load("src/constants/pc.ts", {
    "@/constants/htpcControls": {
      LinuxAudioModeCommand: {
        HdmiStereo: "hdmi-stereo",
        Surround51: "surround51-hdmi",
      },
      LinuxDisplayModeCommand: {},
    },
    "@/constants/remotes": { RemoteType: { PC: "pc" } },
    "@/constants/encoding": { URL_ENCODED_SYMBOLS: {} },
    "@/constants/roku": { ROKU_APPS: { HDMI: { HDMI4: { id: "hdmi4" } } } },
    "@/constants/denon": denon,
  }) as {
    AUDIO_MODES: Record<string, { denonCmd?: string; linuxValue?: string }>;
  };

  assert.equal(
    AUDIO_MODES.DOLBY_UPMIX.denonCmd,
    "MSDOLBY DIGITAL",
  );
  assert.equal(AUDIO_MODES.DOLBY_UPMIX.linuxValue, "hdmi-stereo");
});

const { DenonUpmixer } = load("src/api-modules/denon/upmixer.ts", {
  "@/constants/denon": denon,
}) as typeof import("../src/api-modules/denon/upmixer");

test("the 5.1 preset waits through idle Dolby and cycles once PCM appears", async () => {
  const statuses = ["MSM CH IN+DS", "MSDOLBY SURROUND", "MSMULTI CH IN", "MSMULTI CH IN", "MSM CH IN+DSUR"];
  const calls: string[] = [];
  const controller = new DenonUpmixer(async cmd => {
    calls.push(cmd);
    if (cmd === "SI?") return ["SIGAME"];
    return cmd === "MS?" ? [statuses.shift()!] : [];
  }, async () => {});
  controller.armForPcm();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(statuses.length, 0);
  assert.equal(calls.filter(c => c === "MSMUSIC").length, 2);
});

test("manual selection stops on a full cycle or cancellation", async () => {
  const statuses = ["MSSTEREO", "MSSTEREO", "MSMULTI CH IN", "MSSTEREO"];
  const controller = new DenonUpmixer(async cmd => cmd === "MS?" ? [statuses.shift()!] : [], async () => {});
  await assert.rejects(controller.select(denon.DENON_SOUND_MODES.DTS), /Last receiver mode: MSSTEREO/);
  let presses = 0;
  const cancelled = new DenonUpmixer(async cmd => {
    if (cmd === "MSMUSIC") presses++;
    return ["MSSTEREO"];
  }, async () => cancelled.cancel());
  await cancelled.select(denon.DENON_SOUND_MODES.DTS);
  assert.equal(presses, 1);
});

test("Pure Direct retries Quick Select once when surround persists after launch", async () => {
  const mode = { ...dolbyMode, key: "PURE", denonCmd: "MSQUICK1" };
  const fixture = musicFixture("MSPURE DIRECT", {}, ["MSMULTI CH IN", "MSMULTI CH IN"]);
  assert.equal(await fixture.recallDenonAudioMode(mode), true);
  fixture.calls.push("launch");
  await fixture.finishDenonMusicAudioMode(mode);
  assert.deepEqual(fixture.calls, ["MSQUICK1", "launch", "MS?", "MS?", "MSQUICK1", "MS?"]);
});

test("Pure Direct settling before the second read avoids a second recall", async () => {
  const mode = { ...dolbyMode, key: "PURE", denonCmd: "MSQUICK1" };
  const fixture = musicFixture("MSPURE DIRECT", {}, ["MSMULTI CH IN"]);
  await fixture.applyDenonMusicAudioMode(mode);
  assert.deepEqual(fixture.calls, ["MSQUICK1", "MS?", "MS?"]);
});

test("Linux Plexamp preset stops the old stream before switching and finishes after launch on the server", async () => {
  const calls: string[] = [];
  const { default: handler } = load("src/pages/api/linux/plexamp-preset.ts", {
    "@/constants/pc": { AUDIO_MODES: { SURROUND51: { linuxValue: "surround51-hdmi" } } },
    "@/api-modules/denon/musicControl": {
      prepareDenonForPlexamp: async () => { calls.push("prepare AVR"); },
      upmixer: { cancel: () => calls.push("cancel watcher") },
      musicControl: {
        recallDenonAudioMode: async () => calls.push("recall"),
        finishDenonMusicAudioMode: async () => calls.push("finish"),
      },
    },
    "../lib/command": {
      runCommand: async (name: string, args: string[]) => { calls.push([name, ...args].join(" ")); },
    },
  }) as { default: (req: unknown, res: unknown) => Promise<void> };
  const res = {
    status(code: number) { assert.equal(code, 200); return this; },
    json(body: { ok: boolean }) { assert.equal(body.ok, true); },
  };
  await handler({ method: "POST", body: { mode: "SURROUND51" } }, res);
  assert.deepEqual(calls, [
    "cancel watcher", "prepare AVR", "htpc-kill plexamp", "htpc-kill kodi", "htpc-audio surround51-hdmi",
    "recall", "htpc-launch plexamp", "finish",
  ]);
});

function receiverFixture(replies: string[]) {
  const calls: string[] = [];
  const { prepareDenonForPlexamp } = load("src/api-modules/denon/musicControl.ts", {
    "./denon-telnet": {
      cmd(command: string, callback: (error: null, lines: string[]) => void) {
        calls.push(command);
        callback(null, [replies.shift() ?? ""]);
      },
    },
    "./upmixer": { DenonUpmixer: class {} },
    "@/constants/denon": denon,
    "@/utilities/musicAudioControl": { createMusicAudioControl: () => ({}) },
  }) as typeof import("../src/api-modules/denon/musicControl");
  return { calls, prepareDenonForPlexamp };
}

test("Plexamp wakes the main zone and verifies the HTPC input before playback", async () => {
  const avr = receiverFixture(["ZMOFF", "ZMON", "ZMON", "SITV", "SIGAME", "SIGAME"]);
  await avr.prepareDenonForPlexamp();
  assert.deepEqual(avr.calls, ["ZM?", "ZMON", "ZM?", "SI?", "SIGAME", "SI?"]);
});

test("Plexamp leaves an already active HTPC input alone", async () => {
  const avr = receiverFixture(["ZMON", "SIGAME"]);
  await avr.prepareDenonForPlexamp();
  assert.deepEqual(avr.calls, ["ZM?", "SI?"]);
});

test("Plexamp rejects a wake that the Denon does not confirm", async () => {
  const avr = receiverFixture(["ZMOFF", "ZMON", "ZMOFF"]);
  await assert.rejects(avr.prepareDenonForPlexamp(), /main zone power/);
  assert.deepEqual(avr.calls, ["ZM?", "ZMON", "ZM?"]);
});
