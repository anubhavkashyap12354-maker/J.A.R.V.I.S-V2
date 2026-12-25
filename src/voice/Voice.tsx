import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Mic,
  MicOff,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
  Play,
} from "lucide-react";
import { languages } from "../../shared/voice";
import type { Voice } from "./useVoice";
import { IconButton } from "../ui/IconButton";
import "./voice.css";
function Meter({ v, still }: { v: Voice; still: boolean }) {
  const [bins, set] = useState<number[]>([]);
  const [zoom, gain] = useState(1);
  const { session, level } = v;
  useEffect(() => {
    const reduce =
      still || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const timer = setInterval(
      () => {
        if (!session.input) return;
        const sample = session.input.sample();
        level.current = reduce ? 0 : Math.min(1, sample.level * 5);
        set(sample.bins);
      },
      reduce ? 500 : 66,
    );
    return () => {
      clearInterval(timer);
      level.current = 0;
    };
  }, [level, session, still]);
  return (
    <button
      className="wave-meter"
      title="Adjust display gain"
      aria-label="Change waveform gain"
      onClick={() => gain(zoom === 4 ? 1 : zoom * 2)}
    >
      <svg viewBox="0 0 160 32" aria-hidden="true">
        {bins.map((n, i) => {
          const h = Math.min(16, n * 16 * zoom);
          return (
            <line
              key={i}
              x1={i * 5 + 2}
              x2={i * 5 + 2}
              y1={16 - h}
              y2={16 + h}
              stroke="currentColor"
              strokeWidth="3"
            />
          );
        })}
      </svg>
      {zoom}×
    </button>
  );
}
export function VoiceStatus({ v, still }: { v: Voice; still: boolean }) {
  const { snapshot, session, capturing, speaking } = v;
  if (!snapshot.message && !capturing) return null;
  return (
    <div className="voice-event" data-voice={snapshot.state}>
      <div aria-live="polite">
        <strong>
          {capturing
            ? snapshot.state === "requesting"
              ? "REQUESTING"
              : "● MIC ON"
            : speaking
              ? "OUTPUT"
              : snapshot.state === "voiceError"
                ? "VOICE ERROR"
                : "VOICE"}
        </strong>{" "}
        {snapshot.message}
      </div>
      {capturing && snapshot.state !== "requesting" && v.options.meter && (
        <Meter v={v} still={still} />
      )}
      <div className="v-actions">
        {capturing && !v.test && snapshot.state !== "requesting" && (
          <button onClick={() => session.finish()}>Finish dictation</button>
        )}
        <button onClick={() => session.stop()}>
          {speaking
            ? "Stop speech"
            : capturing
              ? v.test
                ? "Stop test"
                : "Cancel recording"
              : "Dismiss"}
        </button>
      </div>
    </div>
  );
}
export function MicControl({
  v,
  disabled,
  begin,
}: {
  v: Voice;
  disabled: boolean;
  begin: () => void;
}) {
  const ready = v.status === "available" && !v.options.blockMic;
  return (
    <button
      className="mic-button"
      aria-label={
        ready ? "Push to talk" : "Voice input unavailable · open controls"
      }
      title={ready ? "Push to talk" : "Open voice controls for availability"}
      disabled={disabled || v.speaking || v.capturing}
      onClick={() => {
        if (!ready) {
          v.show(true);
          return;
        }
        begin();
        void v.session.listen(v.options, v.device);
      }}
    >
      {ready ? <Mic /> : <MicOff />}
    </button>
  );
}
export function VoiceCenter({ v, still }: { v: Voice; still: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const {
    options: o,
    change,
    session,
    status,
    voices,
    capturing,
    speaking,
  } = v;
  const close = () => {
    session.stop();
    v.show(false);
  };
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const local = voices.some((x) => !o.voice || x.name === o.voice);
  const ready = status === "available";
  return (
    <dialog
      className="voice-center"
      aria-label="Voice Control Center"
      ref={ref}
      onCancel={close}
    >
      <div className="v-heading">
        <AudioLines />
        <h2>Voice Control Center</h2>
        <IconButton label="Close voice controls" onClick={close}>
          <X />
        </IconButton>
      </div>
      <div className="v-grid">
        <section>
          <h3>
            <Mic />
            Speech input
          </h3>
          <div className={"v-cap " + (ready ? "ok" : "")}>
            <strong>
              {ready
                ? "On-device recognition ready"
                : status === "checking"
                  ? "Checking local support…"
                  : status === "downloadable"
                    ? "Language pack not installed"
                    : status === "downloading"
                      ? "Language pack not ready"
                      : "Local recognition unavailable"}
            </strong>
            <p>
              {ready
                ? "Start from the composer and review your draft before sending."
                : "Typed commands remain available. No cloud fallback or automatic downloads."}
            </p>
          </div>
          <label>
            Recognition language
            <select
              value={o.lang}
              disabled={capturing}
              onChange={(e) => change({ lang: e.target.value })}
            >
              {languages.map((l, i) => (
                <option key={l} value={l}>
                  {["English · US", "English · India", "English · UK"][i]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Microphone
            <select
              value={v.device}
              disabled={capturing}
              onChange={(e) => v.choose(e.target.value)}
            >
              <option value="">System default</option>
              {v.devices
                .filter((d) => d.deviceId && d.deviceId !== "default")
                .map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || "Input " + (i + 1)}
                  </option>
                ))}
            </select>
          </label>
          <p>
            Test to discover available inputs. Device selection lasts for this
            session.
          </p>
          <button
            className="v-main"
            disabled={
              capturing ||
              speaking ||
              o.blockMic ||
              !navigator.mediaDevices?.getUserMedia
            }
            onClick={() => void session.listen(o, v.device, true)}
          >
            <Mic />
            Test microphone
          </button>
          <label>
            Show live waveform
            <input
              type="checkbox"
              checked={o.meter}
              onChange={(e) => change({ meter: e.target.checked })}
            />
          </label>
          <label>
            Block microphone
            <input
              type="checkbox"
              checked={o.blockMic}
              onChange={(e) => change({ blockMic: e.target.checked })}
            />
          </label>
        </section>
        <section>
          <h3>{o.muted ? <VolumeX /> : <Volume2 />}Speech output</h3>
          <label>
            Local voice
            <select
              aria-label="Local voice"
              value={o.voice}
              onChange={(e) => change({ voice: e.target.value })}
            >
              <option value="">
                {voices.length ? "Automatic · local" : "None available"}
              </option>
              {!local && o.voice && (
                <option value={o.voice}>Unavailable</option>
              )}
              {voices.map((x) => (
                <option key={x.voiceURI} value={x.name}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          {(["rate", "pitch", "volume"] as const).map((key) => (
            <label key={key}>
              {key === "rate" ? "Speed" : key === "pitch" ? "Pitch" : "Volume"}
              <input
                type="range"
                min={key === "volume" ? 0 : 0.5}
                max={key === "volume" ? 1 : 2}
                step=".05"
                value={o[key]}
                onChange={(e) => change({ [key]: Number(e.target.value) })}
              />
              <span>
                {key === "volume"
                  ? Math.round(o.volume * 100) + "%"
                  : o[key].toFixed(2) + "×"}
              </span>
            </label>
          ))}
          <button
            className="v-main"
            disabled={!local || o.muted || !o.volume || speaking || capturing}
            onClick={() =>
              session.speak(
                "Mission Control is ready. This is a local voice preview.",
                o,
              )
            }
          >
            <Play />
            Preview voice
          </button>
          <label>
            Read new replies aloud
            <input
              type="checkbox"
              checked={o.auto}
              onChange={(e) => change({ auto: e.target.checked })}
            />
          </label>
          <label>
            Mute speech
            <input
              type="checkbox"
              checked={o.muted}
              onChange={(e) => change({ muted: e.target.checked })}
            />
          </label>
          <p>
            Only voices marked local by this browser are listed. Spoken
            responses can be heard by others.
          </p>
        </section>
      </div>
      <div className="v-sticky">
        <VoiceStatus v={v} still={still} />
      </div>
      <div className="v-footer">
        <ShieldCheck />
        Push to talk · No saved audio · No wake word<span>{v.saved}</span>
      </div>
    </dialog>
  );
}
