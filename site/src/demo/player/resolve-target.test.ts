/** Resolves decorative drag targets without exposing them to assistive technology. */
import { expect, it } from "vitest";
import { resolveTarget } from "./resolve-target";

it("finds a hidden decorative target by test id and still enforces unique targets", () => {
  const root = document.createElement("div");
  root.innerHTML = '<span data-testid="edit-callout" aria-hidden="true"></span>';
  expect(resolveTarget(root, { testId: "edit-callout" }).outerHTML).toBe(root.innerHTML);
  expect(() => resolveTarget(root, { role: "img", name: "Peak of 8.5%" })).toThrow(
    /no such control/,
  );
  root.innerHTML += root.innerHTML;
  expect(() => resolveTarget(root, { testId: "edit-callout" })).toThrow(/matches 2 controls/);
  expect(() => resolveTarget(root, { testId: "missing" })).toThrow(/no such control/);
});
