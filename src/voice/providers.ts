import type { Options } from "../../shared/voice";
export interface WakeWordProvider {
  readonly local: true;
  enable(
    consent: { optIn: true; visibleIndicator: true },
    signal: AbortSignal,
    onWake: () => void,
  ): void;
  disable(): void;
}
export interface InputMeter {
  sample(): { level: number; bins: number[] };
  track: MediaStreamTrack;
  close(): void;
}
export interface RecognitionProvider {
  available(lang: string): Promise<string>;
  start(
    track: MediaStreamTrack,
    lang: string,
    events: {
      result: (text: string, final: boolean) => void;
      end: () => void;
      error: (reason: string) => void;
    },
  ): { abort(): void; stop(): void };
}
export interface SynthesisProvider {
  voices(): SpeechSynthesisVoice[];
  speak(
    text: string,
    options: Options,
    events: { start(): void; end(): void; error(): void },
  ): void;
  cancel(): void;
}
type Recognizer = {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: (track: MediaStreamTrack) => void;
  abort: () => void;
  stop: () => void;
};
type Engine = {
  new (): Recognizer;
  available?: (o: { langs: string[]; processLocally: true }) => Promise<string>;
};
export function browserRecognition() {
  const w = window as Window & {
    SpeechRecognition?: Engine;
    webkitSpeechRecognition?: Engine;
  };
  return recognition(w.SpeechRecognition ?? w.webkitSpeechRecognition);
}
export function recognition(engine?: Engine): RecognitionProvider {
  let approved = "";
  return {
    async available(lang) {
      approved = "";
      if (!engine?.available || !("processLocally" in engine.prototype))
        return "unsupported";
      try {
        const status = await engine.available({
          langs: [lang],
          processLocally: true,
        });
        if (status === "available") approved = lang;
        return status;
      } catch {
        return "unavailable";
      }
    },
    start(track, lang, events) {
      if (!engine || !approved || lang !== approved) throw Error("Unavailable");
      const r = new engine();
      r.processLocally = true;
      if (r.processLocally !== true) throw Error("Unavailable");
      r.continuous = false;
      r.interimResults = true;
      r.lang = lang;
      r.onend = events.end;
      r.onerror = (e) => events.error(e.error);
      r.onresult = (e) => {
        const results = Array.from(e.results);
        if (results.length)
          events.result(
            results
              .map((item) => item[0].transcript)
              .join(" ")
              .trim(),
            results.every((item) => item.isFinal),
          );
      };
      try {
        r.start(track);
      } catch (e) {
        r.abort();
        throw e;
      }
      return r;
    },
  };
}
export function synthesis(synth?: SpeechSynthesis): SynthesisProvider {
  return {
    voices: () =>
      synth?.getVoices().filter((v) => v.localService === true) ?? [],
    speak(text, o, events) {
      const local = this.voices();
      const voice = o.voice
        ? local.find((v) => v.name === o.voice)
        : (local.find((v) => v.lang === o.lang) ?? local[0]);
      if (!synth || !voice || o.muted || !text.trim())
        throw Error("Local voice unavailable");
      const u = new SpeechSynthesisUtterance(text.slice(0, 1500));
      u.voice = voice;
      u.lang = voice.lang;
      u.pitch = o.pitch;
      u.rate = o.rate;
      u.volume = o.volume;
      u.onstart = events.start;
      u.onend = events.end;
      u.onerror = events.error;
      synth.speak(u);
    },
    cancel() {
      synth?.cancel();
    },
  };
}
export async function openMic(
  device: string,
  signal: AbortSignal,
): Promise<InputMeter> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      ...(device ? { deviceId: { exact: device } } : {}),
    },
    video: false,
  });
  let context: AudioContext | undefined,
    closed = false;
  function close() {
    if (closed) return;
    closed = true;
    stream.getTracks().forEach((t) => t.stop());
    void context?.close().catch(() => {});
  }
  try {
    signal.throwIfAborted();
    signal.addEventListener("abort", close, { once: true });
    context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    await context.resume();
    signal.throwIfAborted();
    const buffer = new Float32Array(512);
    return {
      track: stream.getAudioTracks()[0],
      close,
      sample() {
        analyser.getFloatTimeDomainData(buffer);
        let power = 0;
        const bins = Array<number>(32).fill(0);
        buffer.forEach((v, i) => {
          power += v * v;
          bins[i >> 4] = Math.max(bins[i >> 4], Math.abs(v));
        });
        return { level: Math.sqrt(power / buffer.length), bins };
      },
    };
  } catch (e) {
    close();
    throw e;
  }
}
