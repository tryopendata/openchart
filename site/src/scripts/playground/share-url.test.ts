/**
 * Behavior tests for the share fragment size limit and the prefilled
 * "report an issue" URL.
 */
import { describe, expect, it } from "vitest";
import { MAX_FRAGMENT_CHARS, MAX_ISSUE_LINK_CHARS, reportIssueUrl, shareState } from "./share-url";

const ORIGIN = "https://openchart.steamfield.io";
const REPO = "opendata-ai/openchart";

describe("shareState", () => {
  it("gives a #spec= hash for a payload of exactly 16,000 characters", () => {
    const payload = "a".repeat(MAX_FRAGMENT_CHARS);

    expect(shareState(payload)).toEqual({ kind: "link", hash: `#spec=${payload}` });
  });

  it("reports too-large with the length for 16,001 characters", () => {
    expect(shareState("a".repeat(MAX_FRAGMENT_CHARS + 1))).toEqual({
      kind: "too-large",
      length: 16_001,
    });
  });

  it("gives a hash for a short payload", () => {
    expect(shareState("abc")).toEqual({ kind: "link", hash: "#spec=abc" });
  });
});

describe("reportIssueUrl", () => {
  function issue(payload?: string, message = "Cannot read properties of undefined") {
    const url = new URL(
      reportIssueUrl({ repo: REPO, version: "9.14.0", message, payload, origin: ORIGIN }),
    );
    return { url, body: url.searchParams.get("body") ?? "" };
  }

  it("targets the repo's new-issue page with a title", () => {
    const { url } = issue("abc");

    expect(url.origin).toBe("https://github.com");
    expect(url.pathname).toBe(`/${REPO}/issues/new`);
    expect(url.searchParams.get("title")).toBeTruthy();
  });

  it("includes the version, the message and the playground link for a short payload", () => {
    const { body } = issue("abc_-123");

    expect(body).toContain("9.14.0");
    expect(body).toContain("Cannot read properties of undefined");
    expect(body).toContain(`${ORIGIN}/playground/#spec=abc_-123`);
  });

  it("includes the link for a payload one character under the limit", () => {
    const payload = "a".repeat(MAX_ISSUE_LINK_CHARS - 1);

    expect(issue(payload).body).toContain(`${ORIGIN}/playground/#spec=${payload}`);
  });

  it("omits the link and asks to attach the JSON at exactly 6,000 characters", () => {
    const { body } = issue("a".repeat(MAX_ISSUE_LINK_CHARS));

    expect(body).toContain("9.14.0");
    expect(body).not.toContain("/playground/#spec=");
    expect(body).toMatch(/attach/i);
  });

  it("omits the link and asks to attach the JSON when there is no payload", () => {
    const { body } = issue(undefined);

    expect(body).not.toContain("/playground/#spec=");
    expect(body).toMatch(/attach/i);
  });

  it("carries a message with &, #, = and newlines intact", () => {
    const message = "a & b #1 = c\nsecond line";

    expect(issue("abc", message).body).toContain(message);
  });
});
