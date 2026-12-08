import { afterEach, describe, expect, it, vi } from "vitest";
import { createTextareaEditor } from "./editor";

function setup(initial = "") {
  const textarea = document.createElement("textarea");
  textarea.value = initial;
  document.body.append(textarea);
  return { textarea, editor: createTextareaEditor(textarea) };
}

function type(textarea: HTMLTextAreaElement, value: string) {
  textarea.value = value;
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

afterEach(() => document.body.replaceChildren());

describe("createTextareaEditor", () => {
  it("reads and replaces the text", () => {
    const { textarea, editor } = setup('{"a":1}');
    expect(editor.getText()).toBe('{"a":1}');

    editor.setText("{}");

    expect(editor.getText()).toBe("{}");
    expect(textarea.value).toBe("{}");
  });

  it("tells listeners the new text on every edit until they unsubscribe", () => {
    const { textarea, editor } = setup();
    const listener = vi.fn();
    const unsubscribe = editor.onChange(listener);

    type(textarea, "a");
    type(textarea, "ab");
    expect(listener.mock.calls).toEqual([["a"], ["ab"]]);

    unsubscribe();
    type(textarea, "abc");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("does not report text the page sets itself", () => {
    const { editor } = setup();
    const listener = vi.fn();
    editor.onChange(listener);

    editor.setText("from a template");

    expect(listener).not.toHaveBeenCalled();
  });

  it("selects a range", () => {
    const { textarea, editor } = setup('{"field": "yaer"}');

    editor.select({ offset: 11, length: 4 });

    expect(textarea.selectionStart).toBe(11);
    expect(textarea.selectionEnd).toBe(15);
  });

  it("focuses the textarea", () => {
    const { textarea, editor } = setup();

    editor.focus();

    expect(document.activeElement).toBe(textarea);
  });

  it("inserts two spaces on Tab, keeps focus, and reports the edit", () => {
    const { textarea, editor } = setup("{}");
    textarea.focus();
    textarea.setSelectionRange(1, 1);
    const listener = vi.fn();
    editor.onChange(listener);
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });

    textarea.dispatchEvent(tab);

    expect(tab.defaultPrevented).toBe(true);
    expect(textarea.value).toBe("{  }");
    expect(textarea.selectionStart).toBe(3);
    expect(textarea.selectionEnd).toBe(3);
    expect(document.activeElement).toBe(textarea);
    expect(listener).toHaveBeenCalledExactlyOnceWith("{  }");
  });
});
