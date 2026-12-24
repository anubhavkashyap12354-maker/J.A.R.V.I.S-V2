import type { IncomingMessage } from "node:http";
import {
  bodyLimit,
  budget,
  historyLimit,
  limit,
  type Chat,
} from "../shared/protocol.ts";
export class BadRequest extends Error {
  status: number;
  constructor(status = 400) {
    super();
    this.status = status;
  }
}
export async function read(req: IncomingMessage) {
  if (
    !/^application\/json(?:;\s*charset=utf-8)?$/i.test(
      req.headers["content-type"] ?? "",
    )
  )
    throw new BadRequest(415);
  if (Number(req.headers["content-length"]) > bodyLimit)
    throw new BadRequest(413);
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req.iterator({ destroyOnReturn: false })) {
    size += part.length;
    if (size > bodyLimit) throw new BadRequest(413);
    parts.push(part);
  }
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts)),
    );
  } catch {
    throw new BadRequest();
  }
}
function exact(
  value: unknown,
  keys: string[],
): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}
export function identifier(value: unknown) {
  if (typeof value !== "string" || !/^[-a-zA-Z0-9_]{1,64}$/.test(value))
    throw new BadRequest();
  return value;
}
export function validate(value: unknown): Chat {
  if (!exact(value, ["conversation", "provider", "context"]))
    throw new BadRequest();
  const { context } = value;
  if (
    !Array.isArray(context) ||
    !context.length ||
    context.length > historyLimit
  )
    throw new BadRequest();
  let size = 0;
  const exchanges = context.map((item) => {
    if (!exact(item, ["prompt", "answer"])) throw new BadRequest();
    const { prompt, answer } = item;
    if (
      typeof prompt !== "string" ||
      !prompt.trim() ||
      prompt.length > limit ||
      typeof answer !== "string" ||
      answer.length > limit
    )
      throw new BadRequest();
    size += prompt.length + answer.length;
    return { prompt, answer };
  });
  if (size > budget || exchanges.at(-1)!.answer !== "") throw new BadRequest();
  return {
    conversation: identifier(value.conversation),
    provider: identifier(value.provider),
    context: exchanges,
  };
}
export function clearId(value: unknown) {
  if (!exact(value, ["conversation"])) throw new BadRequest();
  return identifier(value.conversation);
}
