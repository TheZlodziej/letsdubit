/** The loudest sample of a recording with nobody in it, 0 to 1: a muted microphone gives 0 or a faint hiss (DUB-123). */
const SILENT = 0.005;

/** Whether no sound came in: the microphone is unplugged or muted. */
export const isSilent = (samples: Float32Array) => !samples.some((x) => Math.abs(x) > SILENT);
