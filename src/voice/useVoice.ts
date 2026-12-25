import { useEffect, useRef, useState } from "react";
import { defaults, validOptions, type Options } from "../../shared/voice";
import { browserRecognition, synthesis } from "./providers";
import { idle, VoiceSession } from "./session";
import type { Turn } from "../chat/types";
import { desktop } from "../chat/desktop";
async function settings(value?: Options) {
  const res = await fetch("/api/archive", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Jarvis": "local" },
    body: JSON.stringify({ action: "voice", value }),
  });
  if (!res.ok) throw Error();
  const prefs = await res.json();
  if (!validOptions(prefs)) throw Error();
  return prefs;
}
export function useVoice(
  draft: (v: string) => void,
  last: Turn | undefined,
  connected: boolean | null,
  archive: boolean,
) {
  const [stt] = useState(browserRecognition);
  const [tts] = useState(() => synthesis(window.speechSynthesis));
  const [snapshot, set] = useState(idle);
  const [session] = useState(() => new VoiceSession(stt, tts, set, draft));
  const [voices, list] = useState(() => tts.voices());
  const [devices, inputs] = useState<MediaDeviceInfo[]>([]);
  const [device, choose] = useState("");
  const [status, capability] = useState("checking");
  const [options, update] = useState({ ...defaults, blockMic: true });
  const [panel, show] = useState(false);
  const [saved, notice] = useState("Loading preferences…");
  const queue = useRef(Promise.resolve());
  const generation = useRef(0);
  const level = useRef(0);
  const { state, test } = snapshot;
  const capturing =
    state === "listening" || state === "transcribing" || state === "requesting";
  const speaking = state === "starting" || state === "speaking";
  useEffect(() => {
    if (desktop || !connected || archive) return;
    const version = ++generation.current;
    void queue.current
      .then(() => settings())
      .then((o) => {
        if (version === generation.current) {
          if (o.blockMic && session.input) session.stop();
          update(o);
          notice("Preferences saved on this device");
        }
      })
      .catch(() => {
        if (version === generation.current)
          notice("Preferences unavailable · session only");
      });
    return () => {
      generation.current++;
    };
  }, [
    session,
    connected,
    archive,
    last?.tool?.id === "archive.clear" && !last.tool.challenge,
  ]);
  function change(patch: Partial<Options>) {
    const o = { ...options, ...patch };
    if ((o.blockMic && capturing) || speaking) session.stop();
    if (o.lang !== options.lang) capability("checking");
    update(o);
    notice("Saving…");
    const version = ++generation.current;
    queue.current = queue.current
      .then(() => settings(o))
      .then(() => {
        if (version === generation.current)
          notice("Preferences saved on this device");
      })
      .catch(() => {
        if (version === generation.current)
          notice("Save failed · session only");
      });
  }
  useEffect(() => {
    if (desktop) return;
    let active = true;
    void stt.available(options.lang).then((s) => {
      if (active) capability(s);
    });
    return () => {
      active = false;
    };
  }, [options.lang, stt, panel]);
  useEffect(() => {
    const refresh = () => list(tts.voices());
    refresh();
    const hidden = () => {
      if (document.hidden) session.stop();
    };
    const stop = () => session.stop();
    window.speechSynthesis?.addEventListener("voiceschanged", refresh);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", stop);
    return () => {
      window.speechSynthesis?.removeEventListener("voiceschanged", refresh);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [session, tts]);
  useEffect(() => {
    if (!session.input || !capturing) {
      level.current = 0;
      return;
    }
    void navigator.mediaDevices
      ?.enumerateDevices?.()
      .then((list) => inputs(list.filter((d) => d.kind === "audioinput")))
      .catch(() => {});
  }, [capturing, state, session]);
  const pending = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!last) {
      pending.current = undefined;
      return;
    }
    if (last.phase === "processing" || last.phase === "streaming") {
      pending.current = last.id;
      return;
    }
    if (pending.current !== last.id) return;
    pending.current = undefined;
    if (
      options.auto &&
      last.phase === "idle" &&
      !last.tool?.challenge &&
      !last.tool?.error &&
      !document.hidden &&
      !panel &&
      !archive
    )
      session.speak(last.answer, options);
  }, [last, session, options, archive, panel]);
  return {
    snapshot,
    session,
    options,
    change,
    voices,
    devices,
    device,
    choose,
    status,
    panel,
    show,
    saved,
    level,
    capturing,
    speaking,
    test,
  };
}
export type Voice = ReturnType<typeof useVoice>;
