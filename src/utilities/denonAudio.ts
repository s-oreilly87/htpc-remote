import { createMusicAudioControl } from "@/utilities/musicAudioControl";
import { sendDenonCommand, sendDenonQuery } from "@/utilities/http";

export const {
  queryDenonSoundMode, selectDenonSoundMode, recallDenonAudioMode, finishDenonMusicAudioMode, applyDenonMusicAudioMode,
} = createMusicAudioControl(sendDenonCommand, sendDenonQuery);
