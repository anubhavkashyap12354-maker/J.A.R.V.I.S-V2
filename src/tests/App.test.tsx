import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../App";

vi.mock("../chat/useConnection", () => ({ useConnection: () => true }));
vi.mock("../chat/client", async () => {
  const { demo } = await import("../../server/demo");
  return {
    clearRemote: vi.fn(),
    stream: async function* (...args: Parameters<typeof demo.generate>) {
      for await (const part of demo.generate(...args)) yield part.text;
    },
  };
});
beforeEach(() => {
  vi.useFakeTimers();
  render(<App />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const field = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const type = (value: string) =>
  fireEvent.change(field(), { target: { value } });
const press = (shiftKey = false) =>
  fireEvent.keyDown(field(), { key: "Enter", shiftKey });
const send = (text: string) => {
  type(text);
  press();
};
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const tick = (ms = 6000) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const status = () => screen.getByRole("status").textContent;

it("renders Mission Control with a visible simulation label", () => {
  expect(screen.getByText("DEMO MODE")).toBeTruthy();
  expect(status()).toBe("Ready");
});
it("submits plain text using the button without interpreting markup", () => {
  type("<img src=x>");
  click("Send message");
  expect(screen.getByText("<img src=x>")).toBeTruthy();
  expect(document.querySelector("img")).toBeNull();
  expect(field().value).toBe("");
});
it("rejects blank messages and does not submit Shift+Enter", () => {
  send("   ");
  type("first line");
  press(true);
  expect(screen.queryByRole("log")).toBeNull();
});
it("limits input to exactly 4000 characters", () => {
  type("a".repeat(4001));
  expect(field().maxLength).toBe(4000);
  expect(field().value.length).toBe(4000);
  press();
  expect(screen.getByText("a".repeat(4000))).toBeTruthy();
});
it("streams partial then complete replies", async () => {
  send("Plan my day");
  expect(status()).toBe("processing");
  await tick(455);
  expect(screen.getByText("Start")).toBeTruthy();
  expect(status()).toBe("streaming");
  await tick();
  expect(screen.getByText(/choose your next step/)).toBeTruthy();
  expect(status()).toBe("Ready");
});
it("cancels without emitting further text", async () => {
  send("Plan my day");
  await tick(460);
  click("Stop generation");
  await tick();
  expect(status()).toBe("cancelled");
  expect(screen.getByText("Start")).toBeTruthy();
});
it("prevents concurrent submissions", async () => {
  send("one");
  send("second");
  await tick();
  expect(document.querySelectorAll("article")).toHaveLength(1);
  expect(field().value).toBe("second");
});
it("clears even when a response is pending", async () => {
  send("hello");
  click("Clear conversation");
  await tick();
  expect(screen.queryByRole("log")).toBeNull();
  expect(status()).toBe("Ready");
});
it("recovers after a simulated failure", async () => {
  send("/error");
  await tick();
  expect(screen.getByRole("alert")).toBeTruthy();
  send("Plan my day");
  await tick();
  expect(status()).toBe("Ready");
  expect(screen.getByText(/choose your next step/)).toBeTruthy();
});
it("retains only the latest ten turns", async () => {
  for (let i = 0; i < 11; i++) {
    send("turn " + i);
    await tick();
  }
  expect(document.querySelectorAll("article")).toHaveLength(10);
  expect(screen.queryByText("turn 0")).toBeNull();
  expect(screen.getByText("turn 10")).toBeTruthy();
});
