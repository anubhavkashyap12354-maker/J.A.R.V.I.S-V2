import { it, expect } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { Conversation } from "../chat/Conversation";
it("renders distinct local results and sends only the clicked confirmation", () => {
  let sent = "";
  render(
    <Conversation
      command={(s) => (sent = s)}
      disabled={false}
      turns={[
        {
          id: 1,
          phase: "idle",
          prompt: "/calc 7*6",
          answer: "42",
          tool: { id: "calc", text: "42" },
        },
        {
          id: 2,
          phase: "idle",
          prompt: "/task clear",
          answer: "",
          tool: {
            id: "task.clear",
            text: "Clear all tasks?",
            challenge: "test",
          },
        },
      ]}
    />,
  );
  expect(screen.getByText("LOCAL TOOL · CALCULATOR")).toBeTruthy();
  expect(screen.getByText("42")).toBeTruthy();
  expect(sent).toBe("");
  fireEvent.click(screen.getByText("Confirm"));
  expect(sent).toBe("/confirm test");
  cleanup();
});
