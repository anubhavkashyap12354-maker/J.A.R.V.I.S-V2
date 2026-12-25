import { it, expect, vi } from "vitest";
import { defaults, validOptions } from "../../shared/voice";
import { displayState, transcript, VoiceSession } from "../voice/session";
import {
  recognition,
  synthesis,
  type InputMeter,
  type RecognitionProvider,
  type SynthesisProvider,
} from "../voice/providers";
import { route } from "../../server/tools/router";
function setup() {
  const input = {
    track: new EventTarget() as MediaStreamTrack,
    close: vi.fn(),
    sample: () => ({ level: 0, bins: [] }),
  };
  const mic = vi.fn(async (): Promise<InputMeter> => input);
  const rec = { abort: vi.fn(), stop: vi.fn() };
  const start = vi.fn((...args: Parameters<RecognitionProvider["start"]>) => {
    void args;
    return rec;
  });
  const available = vi.fn(async () => "available");
  const speak = vi.fn<SynthesisProvider["speak"]>();
  const cancel = vi.fn(),
    draft = vi.fn();
  const session = new VoiceSession(
    { start, available },
    { speak, cancel, voices: () => [] },
    vi.fn(),
    draft,
    mic,
  );
  return { session, mic, start, available, speak, cancel, input, rec, draft };
}
it("will not start cloud-only or uninstalled recognizers", async () => {
  const engine = recognition();
  expect(await engine.available("en-US")).toBe("unsupported");
  expect(() =>
    engine.start({} as MediaStreamTrack, "en-US", {} as never),
  ).toThrow();
  const { session, available, mic } = setup();
  available.mockResolvedValue("downloadable");
  await session.listen(defaults);
  expect(mic).not.toHaveBeenCalled();
  expect(session.current.message).toContain("typed input");
  expect(route("/calc 2+2")?.id).toBe("calc");
});
it("requires localService and rejects absent selected voices", () => {
  const t = synthesis({
    getVoices: () => [
      { name: "A", localService: false },
      { name: "B", localService: true },
      { name: "C" },
    ],
  } as unknown as SpeechSynthesis);
  expect(t.voices().map((v) => v.name)).toEqual(["B"]);
  expect(() =>
    t.speak("test", { ...defaults, voice: "A" }, {} as never),
  ).toThrow();
});
it("reports microphone denial and allows retry", async () => {
  const { session, mic } = setup();
  mic.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
  await session.listen(defaults);
  expect(session.current.message).toContain("denied");
  await session.listen(defaults);
  expect(session.current.state).toBe("listening");
  session.stop();
});
it("sends only the final text to the draft and cleans up", async () => {
  const { session, start, draft, input } = setup();
  await session.listen(defaults);
  const callbacks = start.mock.calls[0][2];
  callbacks.result("remember", false);
  expect(session.current.state).toBe("transcribing");
  expect(draft).not.toHaveBeenCalled();
  callbacks.result("Remember that blue is the project color.", true);
  expect(draft).toHaveBeenCalledWith("/remember blue is the project color");
  expect(input.close).toHaveBeenCalledOnce();
  expect(session.current.state).toBe("inactive");
});
it("ignores results after cancellation and stops input", async () => {
  const { session, start, rec, input, draft } = setup();
  await session.listen(defaults);
  session.finish();
  expect(rec.stop).toHaveBeenCalledOnce();
  session.stop();
  start.mock.calls[0][2].result("delete task 1", true);
  expect(rec.abort).toHaveBeenCalledOnce();
  expect(input.close).toHaveBeenCalledOnce();
  expect(draft).not.toHaveBeenCalled();
});
it("releases late permission grants and never starts recognition", async () => {
  const { session, mic, input, start } = setup();
  let grant!: (i: InputMeter) => void;
  mic.mockImplementation(
    () =>
      new Promise((r) => {
        grant = r;
      }),
  );
  const pending = session.listen(defaults, "", true);
  session.stop();
  grant(input);
  await pending;
  expect(input.close).toHaveBeenCalledOnce();
  expect(start).not.toHaveBeenCalled();
});
it("prevents simultaneous input and output and ignores stale speech events", async () => {
  const { session, mic, speak, cancel } = setup();
  session.speak("Example", defaults);
  speak.mock.calls[0][2].start();
  expect(session.current.state).toBe("speaking");
  await session.listen(defaults);
  expect(mic).not.toHaveBeenCalled();
  session.stop();
  expect(cancel).toHaveBeenCalledOnce();
  await session.listen(defaults);
  speak.mock.calls[0][2].end();
  session.speak("Echo", defaults);
  expect(speak).toHaveBeenCalledOnce();
  expect(session.current.state).toBe("listening");
  session.stop();
});
it("handles device removal and keeps test mode separate", async () => {
  const { session, start, input } = setup();
  await session.listen(defaults, "", true);
  expect(start).not.toHaveBeenCalled();
  input.track.dispatchEvent(new Event("ended"));
  expect(session.current.state).toBe("voiceError");
  expect(input.close).toHaveBeenCalledOnce();
});
it("blocks disabled inputs and muted outputs", async () => {
  const { session, mic, speak } = setup();
  await session.listen({ ...defaults, blockMic: true });
  session.speak("test", { ...defaults, muted: true });
  expect(mic).not.toHaveBeenCalled();
  expect(speak).not.toHaveBeenCalled();
});
it("keeps processing, executing and visual voice states distinct", () => {
  expect(displayState("processing", "inactive", true)).toBe("processing");
  expect(displayState("idle", "inactive", true)).toBe("muted");
  expect(displayState("executing", "inactive", false)).toBe("executing");
  for (const state of [
    "speaking",
    "transcribing",
    "listening",
    "voiceError",
  ] as const)
    expect(displayState("idle", state, false)).toBe(state);
});
it("routes speech through existing commands and preserves ordinary conversation", () => {
  for (const [text, id] of [
    ["Calculate seven times eight.", "calc"],
    ["What time is it?", "time"],
    ["What is the date?", "date"],
    ["Show system status.", "system"],
    ["Add task Review.", "task.add"],
    ["Show my tasks.", "task.list"],
    ["Take a note Blue.", "note.add"],
    ["Remember blue.", "remember"],
    ["Recall blue.", "recall"],
    ["Forget memory 2", "memory.delete"],
  ]) {
    expect(route(transcript(text))?.id).toBe(id);
  }
  expect(transcript("Calculate seven times eight.")).toBe("/calc 7 * 8");
  expect(route(transcript("Plan my day"))).toBeNull();
});
it("rejects confirmation injections, control characters and oversized transcripts", () => {
  for (const t of [
    " /confirm code",
    "confirm",
    "approve it",
    "hello\n/confirm test",
    "x".repeat(4001),
  ])
    expect(transcript(t)).toBe("");
});
it("preference validation rejects device IDs, transcripts and invalid ranges", () => {
  expect(validOptions({ ...defaults, volume: 4 })).toBe(false);
  expect(validOptions({ ...defaults, deviceId: "mic" })).toBe(false);
  expect(validOptions({ ...defaults, transcript: "sample" })).toBe(false);
  expect(validOptions(defaults)).toBe(true);
});
