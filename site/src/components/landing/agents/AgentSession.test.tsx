/** Checks the session's visibility gate with the real playback hook and a browser observer boundary. */
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AGENT_SPEC_FILE, agentSession } from "../../../landing/agents";
import { AgentSession } from "./AgentSession";
import { buildSessionScript } from "./session-script";

afterEach(() => vi.unstubAllGlobals());

it("keeps the finished session until its mounted island enters view", () => {
  let enter: () => void = () => {
    throw new Error("The visibility observer has not attached.");
  };
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        private callback: (entries: { target: Element; isIntersecting: boolean }[]) => void,
      ) {}
      observe(target: Element) {
        enter = () => this.callback([{ target, isIntersecting: true }]);
        this.callback([{ target, isIntersecting: false }]);
      }
      disconnect() {}
      unobserve() {}
    },
  );
  const script = buildSessionScript(agentSession, {
    llms: "# OpenChart\n\nCharts from a spec.",
    llmsUrl: "https://example.test/llms.txt",
    file: AGENT_SPEC_FILE,
  });
  render(<AgentSession script={script} chart={<p>Static chart</p>} />);
  const transcript = screen.getByRole("list", { name: "Agent session transcript" });
  expect(transcript).toHaveTextContent(agentSession.request);
  expect(screen.getByText("Show the spec")).toBeVisible();
  expect(screen.getByText("Static chart")).toBeVisible();
  expect(
    screen.queryByText("The chart draws here once the spec validates."),
  ).not.toBeInTheDocument();
  act(() => screen.getByRole("button", { name: "Play" }).click());
  act(enter);
  expect(screen.getByRole("button", { name: "Pause" })).toBeVisible();
  expect(transcript).toBeEmptyDOMElement();
  expect(screen.getByText("The chart draws here once the spec validates.")).toBeVisible();
  expect(screen.queryByText("Static chart")).not.toBeInTheDocument();
});
