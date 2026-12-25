import type { Options } from "../../shared/voice";
import type { Activity } from "../ui/activity";
import {
  openMic,
  type InputMeter,
  type RecognitionProvider,
  type SynthesisProvider,
} from "./providers";
export type VoiceState =
  | "inactive"
  | "requesting"
  | "listening"
  | "transcribing"
  | "starting"
  | "speaking"
  | "voiceError";
export type Snapshot = { state: VoiceState; message: string; test: boolean };
export const idle: Snapshot = { state: "inactive", message: "", test: false };
export function displayState(
  base: Activity,
  state: VoiceState,
  muted: boolean,
): Activity {
  if (state === "inactive") return muted && base === "idle" ? "muted" : base;
  return state;
}
export function transcript(raw: string) {
  const t = raw
    .trim()
    .replace(/[.?!]+$/, "")
    .trim();
  if (
    !t ||
    t.length > 4000 ||
    Array.from(t).some((c) => c.charCodeAt(0) < 32) ||
    /^\/?(?:confirm|approve)\b/i.test(t)
  )
    return "";
  const math = t.match(/^(?:calculate|compute|what is) (.+)$/i);
  if (math) {
    const numbers =
      "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
        " ",
      );
    const expr = math[1]
      .replace(/\b[a-z]+\b/gi, (w) =>
        numbers.includes(w.toLowerCase())
          ? String(numbers.indexOf(w.toLowerCase()))
          : w,
      )
      .replace(/\bplus\b/gi, "+")
      .replace(/\bminus\b/gi, "-")
      .replace(/\b(times|multiplied by|x)\b/gi, "*")
      .replace(/\bdivided by\b/gi, "/")
      .replace(/\bpercent\b/gi, "%");
    if (/^[\d\s()+*/.%-]+$/.test(expr)) return "/calc " + expr;
  }
  return t
    .replace(/^remember (?:that )?/i, "/remember ")
    .replace(/^(?:recall|search memories for) /i, "/recall ")
    .replace(/^(?:show |list )?(?:my )?memories$/i, "/memories")
    .replace(/^forget (?:memory )?(\d+)$/i, "/forget $1")
    .replace(/^show (?:my )?system (?:usage|information|status)$/i, "/system")
    .replace(/^take a note[: ]+/i, "/note add ")
    .replace(/^what time is it$/i, "/time");
}
export class VoiceSession {
  current: Snapshot = idle;
  input?: InputMeter;
  private token = 0;
  private abort?: AbortController;
  private recognizer?: { stop(): void; abort(): void };
  private timer?: ReturnType<typeof setTimeout>;
  private stt: RecognitionProvider;
  private tts: SynthesisProvider;
  private notify: (v: Snapshot) => void;
  private draft: (v: string) => void;
  private mic: typeof openMic;
  constructor(
    stt: RecognitionProvider,
    tts: SynthesisProvider,
    notify: (v: Snapshot) => void,
    draft: (v: string) => void,
    mic = openMic,
  ) {
    this.stt = stt;
    this.tts = tts;
    this.notify = notify;
    this.draft = draft;
    this.mic = mic;
  }
  private update(state: VoiceState, message = "", test = false) {
    this.current = { state, message, test };
    this.notify(this.current);
  }
  stop(message = "", error = false) {
    const speaking = ["starting", "speaking"].includes(this.current.state);
    ++this.token;
    clearTimeout(this.timer);
    this.abort?.abort();
    this.abort = undefined;
    this.input?.close();
    this.input = undefined;
    try {
      this.recognizer?.abort();
    } catch {
      /* already ended */
    }
    this.recognizer = undefined;
    if (speaking) this.tts.cancel();
    this.update(error ? "voiceError" : "inactive", message);
  }
  finish() {
    if (!this.recognizer || this.current.test) {
      this.stop();
      return;
    }
    this.update("transcribing", "Finishing locally…");
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => this.stop("No final transcript. Retry or type.", true),
      4000,
    );
    try {
      this.recognizer.stop();
    } catch {
      this.stop("Recognition stopped. Retry or type.", true);
    }
  }
  async listen(o: Options, device = "", test = false) {
    if (o.blockMic || !["inactive", "voiceError"].includes(this.current.state))
      return;
    const id = ++this.token;
    const live = () => this.token === id;
    this.update("requesting", "Waiting for microphone access", test);
    const control = new AbortController();
    this.abort = control;
    this.timer = setTimeout(
      () => this.stop("Microphone session timed out.", true),
      45000,
    );
    try {
      if (!test) {
        const status = await this.stt.available(o.lang);
        if (!live()) return;
        if (status !== "available") {
          this.stop("Local recognition unavailable. Use typed input.", true);
          return;
        }
      }
      const meter = await this.mic(device, control.signal);
      if (!live()) {
        meter.close();
        return;
      }
      this.input = meter;
      meter.track.addEventListener(
        "ended",
        () => {
          if (live()) this.stop("Microphone disconnected.", true);
        },
        { once: true },
      );
      this.update(
        "listening",
        test ? "Microphone test" : "Listening on device",
        test,
      );
      if (test) return;
      const r = this.stt.start(meter.track, o.lang, {
        result: (text, final) => {
          if (!live()) return;
          if (!final) {
            this.update("transcribing", text);
            return;
          }
          const value = transcript(text);
          this.stop(
            value
              ? "Review the draft, then press Send."
              : "Invalid transcription. Retry or type.",
            !value,
          );
          if (value) this.draft(value);
        },
        error: (reason) => {
          if (live())
            this.stop(
              reason === "not-allowed"
                ? "Recognition permission denied. Type or retry."
                : "Recognition failed. Type or retry.",
              true,
            );
        },
        end: () => {
          if (live()) this.stop("No final transcript. Type or retry.", true);
        },
      });
      if (live()) this.recognizer = r;
      else r.abort();
    } catch (e) {
      if (live())
        this.stop(
          typeof e === "object" &&
            e !== null &&
            "name" in e &&
            e.name === "NotAllowedError"
            ? "Microphone permission denied. Check site permissions or type."
            : "Microphone or local recognition unavailable. Retry or type.",
          true,
        );
    }
  }
  speak(text: string, o: Options) {
    if (
      o.muted ||
      o.volume === 0 ||
      !text ||
      !["inactive", "voiceError"].includes(this.current.state)
    )
      return;
    const id = ++this.token;
    this.update("starting", "Preparing local voice");
    const error = () => {
      if (id === this.token)
        this.stop("Speech unavailable. Select a local voice and retry.", true);
    };
    this.timer = setTimeout(error, 180000);
    try {
      this.tts.speak(text, o, {
        start: () => {
          if (id === this.token)
            this.update("speaking", "Speaking · local voice");
        },
        end: () => {
          if (id === this.token) this.stop();
        },
        error,
      });
    } catch {
      error();
    }
  }
}
