import { afterEach, describe, expect, it, vi } from "vitest";
import { renderProblems } from "./problems-list";
import type { Problem } from "./types";

function problem(overrides: Partial<Problem> & Pick<Problem, "code" | "message">): Problem {
  return { severity: "error", ...overrides };
}

function warning(message: string): Problem {
  return { severity: "warning", code: "WARNING", message };
}

function listElement() {
  const list = document.createElement("div");
  document.body.append(list);
  return list;
}

function entries(list: HTMLElement) {
  return [...list.querySelectorAll<HTMLElement>("[data-problem-code]")];
}

function buttonFor(entry: HTMLElement) {
  return entry.matches("button") ? entry : entry.querySelector<HTMLButtonElement>("button");
}

afterEach(() => document.body.replaceChildren());

describe("renderProblems", () => {
  it("lists errors first and then the warnings, in a group of their own", () => {
    const list = listElement();

    renderProblems(
      list,
      [
        problem({ code: "DATA_FIELD_MISSING", message: "No column named yaer." }),
        problem({ code: "INVALID_VALUE", message: "Bad value." }),
      ],
      [warning('"$schema" is ignored.')],
      () => {},
    );

    const shown = entries(list);
    expect(shown.map((entry) => entry.dataset.problemCode)).toEqual([
      "DATA_FIELD_MISSING",
      "INVALID_VALUE",
      "WARNING",
    ]);
    expect(shown[0]?.textContent).toContain("No column named yaer.");
    expect(shown[2]?.textContent).toContain('"$schema" is ignored.');
    expect(shown[0]?.parentElement).toBe(shown[1]?.parentElement);
    expect(shown[2]?.parentElement).not.toBe(shown[0]?.parentElement);
  });

  it("shows a warning once when the sugar and compile sources report the same message", () => {
    const list = listElement();
    const repeated = "labels.highlightedOnly has no effect.";

    renderProblems(list, [], [warning(repeated), warning(repeated), warning("Another.")], () => {});

    expect(entries(list).map((entry) => entry.textContent)).toEqual([
      expect.stringContaining(repeated),
      expect.stringContaining("Another."),
    ]);
  });

  it("makes a problem with a range a button that selects the range, and leaves others as plain text", () => {
    const list = listElement();
    const onSelect = vi.fn();
    const range = { offset: 14, length: 6 };

    renderProblems(
      list,
      [
        problem({ code: "DATA_FIELD_MISSING", message: "Has a range.", range }),
        problem({ code: "INVALID_VALUE", message: "No range." }),
      ],
      [],
      onSelect,
    );

    const [withRange, withoutRange] = entries(list);
    if (!withRange || !withoutRange) throw new Error("Expected two problem entries.");
    expect(onSelect).not.toHaveBeenCalled();
    buttonFor(withRange)?.click();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(range);
    expect(buttonFor(withoutRange)).toBeNull();
    expect(list.querySelectorAll("button")).toHaveLength(1);
  });

  it("shows a suggestion and a problem link", () => {
    const list = listElement();

    renderProblems(
      list,
      [
        problem({
          code: "MOUNT_FAILED",
          message: "Mounting failed.",
          suggestion: "Did you mean year?",
          link: { label: "Report this", href: "https://github.com/o/r/issues/new?title=x" },
        }),
      ],
      [],
      () => {},
    );

    expect(list.textContent).toContain("Did you mean year?");
    const link = list.querySelector("a");
    expect(link?.textContent).toBe("Report this");
    expect(link?.getAttribute("href")).toBe("https://github.com/o/r/issues/new?title=x");
  });

  it("renders markup in a message or suggestion as inert text", () => {
    const list = listElement();
    const payload = "<img src=x onerror=alert(1)>";

    renderProblems(
      list,
      [problem({ code: "INVALID_VALUE", message: payload, suggestion: payload })],
      [warning(payload.replace("x", "y"))],
      () => {},
    );

    expect(list.querySelector("img")).toBeNull();
    expect(list.textContent).toContain(payload);
  });

  it("replaces the previous content, and empties the list when nothing is wrong", () => {
    const list = listElement();
    renderProblems(list, [problem({ code: "INVALID_VALUE", message: "First." })], [], () => {});

    renderProblems(
      list,
      [problem({ code: "DATA_FIELD_MISSING", message: "Second." })],
      [],
      () => {},
    );
    expect(entries(list).map((entry) => entry.dataset.problemCode)).toEqual(["DATA_FIELD_MISSING"]);

    renderProblems(list, [], [], () => {});
    expect(entries(list)).toEqual([]);
  });
});
