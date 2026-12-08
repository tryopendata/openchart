/**
 * Behavior of `locatePointer`: which span of the authored text a validation
 * error's JSON Pointer refers to, including the sugar spellings the engine
 * rewrites before validating and the fallback to the nearest existing ancestor.
 */
import { describe, expect, it } from "vitest";
import { locatePointer } from "./json-locate";

function located(text: string, pointer: string): string | undefined {
  const range = locatePointer(text, pointer);
  return range && text.slice(range.offset, range.offset + range.length);
}

const NESTED = JSON.stringify(
  {
    mark: "bar",
    encoding: { x: { field: "category" }, y: { field: "value" } },
    annotations: [{ type: "text" }, { type: "refline", y: 5 }],
  },
  null,
  2,
);

describe("locatePointer", () => {
  it("covers the whole value for the root pointer, without surrounding whitespace", () => {
    const text = '\n  {"a": 1}  \n';
    expect(located(text, "")).toBe('{"a": 1}');
  });

  it("returns the value of a property, not its key", () => {
    expect(located('{"a": 12, "b": "x"}', "/a")).toBe("12");
    expect(located('{"a": 12, "b": "x"}', "/b")).toBe('"x"');
  });

  it("finds values nested in objects and arrays", () => {
    expect(located(NESTED, "/encoding/y/field")).toBe('"value"');
    expect(located(NESTED, "/annotations/1/y")).toBe("5");
    expect(located(NESTED, "/annotations/0")).toBe('{\n      "type": "text"\n    }');
  });

  it("returns the offset and length of the value", () => {
    const text = '{"a": [10, 20]}';
    expect(locatePointer(text, "/a/1")).toEqual({ offset: text.indexOf("20"), length: 2 });
  });

  it("decodes ~1 as a slash and ~0 as a tilde in keys", () => {
    const text = '{"a/b": 1, "c~d": 2}';
    expect(located(text, "/a~1b")).toBe("1");
    expect(located(text, "/c~0d")).toBe("2");
  });

  it("decodes ~01 as the literal key ~1, not as a slash", () => {
    expect(located('{"~1": 7, "/": 8}', "/~01")).toBe("7");
  });

  it("falls back to the deepest existing ancestor for a missing leaf", () => {
    expect(located(NESTED, "/encoding/y/title")).toBe('{\n      "field": "value"\n    }');
  });

  it("falls back to the array for an index past its end or a non-numeric segment", () => {
    const text = '{"a": [1, 2]}';
    expect(located(text, "/a/9")).toBe("[1, 2]");
    expect(located(text, "/a/first")).toBe("[1, 2]");
  });

  it("falls back to the scalar when the pointer tries to go through it", () => {
    expect(located('{"a": 1}', "/a/b/c")).toBe("1");
  });

  it("falls back to the whole value for a pointer to nowhere", () => {
    const text = '{"a": 1}';
    expect(located(text, "/zzz/yyy")).toBe(text);
  });

  it("returns undefined when there is no value to point at", () => {
    expect(locatePointer("", "/a")).toBeUndefined();
    expect(locatePointer("   ", "")).toBeUndefined();
  });

  describe("sugar spellings", () => {
    it("maps /data/0/x to /data/values/0/x when the text writes data.values", () => {
      const text = '{"data": {"values": [{"x": 1}, {"x": 2}]}}';
      expect(located(text, "/data/0/x")).toBe("1");
      expect(located(text, "/data/1")).toBe('{"x": 2}');
    });

    it("prefers the authored pointer when it exists", () => {
      const text = '{"data": [{"x": 1}]}';
      expect(located(text, "/data/0/x")).toBe("1");
    });

    it("maps /chrome/title to a top-level title", () => {
      const text = '{"title": "Hello", "mark": "bar"}';
      expect(located(text, "/chrome/title")).toBe('"Hello"');
    });

    it("maps /encoding/y/field to encoding.theta when the text writes theta", () => {
      const text = '{"encoding": {"theta": {"field": "share"}}}';
      expect(located(text, "/encoding/y/field")).toBe('"share"');
    });

    it("maps /encoding/theta/field to encoding.y when the text writes y", () => {
      const text = '{"encoding": {"y": {"field": "share"}}}';
      expect(located(text, "/encoding/theta/field")).toBe('"share"');
    });
  });
});
