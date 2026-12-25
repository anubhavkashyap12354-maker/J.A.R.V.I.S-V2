export const languages = ["en-US", "en-IN", "en-GB"];
export const defaults = {
  lang: "en-US",
  voice: "",
  rate: 1,
  pitch: 1,
  volume: 0.8,
  auto: false,
  meter: true,
  muted: false,
  blockMic: false,
};
export type Options = typeof defaults;
export function validOptions(v: unknown): v is Options {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const o = v as Options;
  return (
    Object.keys(o).length === Object.keys(defaults).length &&
    Object.entries(defaults).every(
      ([key, value]) => typeof o[key as keyof Options] === typeof value,
    ) &&
    languages.includes(o.lang) &&
    /^[\p{L}\p{N} ._()–,'-]{0,128}$/u.test(o.voice) &&
    o.rate >= 0.5 &&
    o.rate <= 2 &&
    o.pitch >= 0.5 &&
    o.pitch <= 2 &&
    o.volume >= 0 &&
    o.volume <= 1
  );
}
