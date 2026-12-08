/**
 * The render stage: mounts each checked spec with mountDemo, keeps the last
 * good render when a new one fails or the text is invalid, marks it stale, and
 * shows the template buttons when the editor is empty. Loaded with `import()`,
 * since it pulls in the library through demo-mount.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import { site } from "../../config";
import { type DemoMount, DemoMountError, mountDemo } from "../demo-mount";
import { reportIssueUrl } from "./share-url";
import type { Problem, Template } from "./types";

export type StageRender = {
  dark: boolean;
  theme: "spec" | "site";
  renderer?: "svg" | "canvas";
  entrance?: boolean;
};

/** The stage a page owns. */
export interface Stage {
  /** Mounts the spec in place of the last render; on failure the last render stays and a problem comes back. */
  render(spec: VizSpec, options: StageRender): { warnings: Problem[]; problem?: Problem };
  markStale(stale: boolean): void;
  showTemplates(templates: readonly Template[], onPick: (template: Template) => void): void;
  /** Remounts the last good spec once with its entrance. */
  replay(): void;
  destroy(): void;
}

/**
 * The prefilled "Report this" issue URL for a failed mount. With the encoded
 * spec as `payload` the issue links back to it; the stage itself has no
 * payload (encoding is async), so the page swaps in a link that carries one.
 */
export function mountIssueHref(message: string, origin: string, payload?: string): string {
  return reportIssueUrl({ repo: site.repo, version: site.version, message, origin, payload });
}

/** The pathless problem a failed mount becomes, with a prefilled issue to report it. The spec stays out of it. */
function mountFailedProblem(error: DemoMountError, origin: string): Problem {
  return {
    severity: "error",
    code: "MOUNT_FAILED",
    message: error.message,
    link: { label: "Report this", href: mountIssueHref(error.message, origin) },
  };
}

/** The template picker the empty stage shows: one button per template, labeled with its title. */
function templateList(
  doc: Document,
  templates: readonly Template[],
  onPick: (template: Template) => void,
): HTMLElement {
  const picker = doc.createElement("div");
  picker.className = "playground-templates";
  const prompt = doc.createElement("p");
  prompt.className = "playground-templates-prompt";
  prompt.textContent = "Start from a template, or type a spec in the editor.";
  const buttons = templates.map((template) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.dataset.template = template.id;
    button.textContent = template.title;
    button.addEventListener("click", () => onPick(template));
    return button;
  });
  picker.append(prompt, ...buttons);
  return picker;
}

/**
 * Creates the stage in `element`. `mount` and `log` are injectable for tests;
 * `log` receives the error object of a failed mount, never the spec.
 */
export function createStage(
  element: HTMLElement,
  mount: typeof mountDemo = mountDemo,
  log: (error: unknown) => void = (error) =>
    console.error("The playground could not mount the spec", error),
): Stage {
  let live: DemoMount | undefined;
  let lastGood: { spec: VizSpec; options: StageRender } | undefined;
  let picker: HTMLElement | undefined;

  const clear = () => {
    live?.destroy();
    live = undefined;
    picker?.remove();
    picker = undefined;
    lastGood = undefined;
  };

  const render: Stage["render"] = (spec, options) => {
    // A fresh sink per mount: the library reports a warning once per sink, so a shared one would go quiet.
    const warnings: Problem[] = [];
    const onWarn = (message: string) =>
      warnings.push({ severity: "warning", code: "WARNING", message });
    let next: DemoMount;
    try {
      next = mount(element, spec, {
        dark: options.dark,
        entrance: options.entrance ?? false,
        ownTheme: options.theme === "spec",
        renderer: options.renderer,
        interaction: "read",
        onWarn,
      });
    } catch (error) {
      if (!(error instanceof DemoMountError)) throw error;
      log(error);
      return {
        warnings,
        problem: mountFailedProblem(error, element.ownerDocument.location.origin),
      };
    }
    clear();
    live = next;
    lastGood = { spec, options: { ...options, entrance: false } };
    element.dataset.dark = String(options.dark);
    return { warnings };
  };

  return {
    render,
    markStale(stale) {
      element.toggleAttribute("data-stale", stale);
    },
    showTemplates(templates, onPick) {
      clear();
      element.removeAttribute("data-stale");
      picker = templateList(element.ownerDocument, templates, onPick);
      element.append(picker);
    },
    replay() {
      if (!lastGood) return;
      render(lastGood.spec, { ...lastGood.options, entrance: true });
    },
    destroy: clear,
  };
}
