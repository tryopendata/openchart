import { layoutScale, svgLayoutTransform } from './layout-size';
/**
 * Text edit overlay: creates a positioned textarea over an SVG text element
 * for inline editing. Handles commit (Enter), cancel (Escape), and
 * click-outside-to-commit behavior.
 */

export interface TextEditOverlayConfig {
  /** The container div that holds the SVG. */
  container: HTMLElement;
  /** The root SVG element. */
  svg: SVGSVGElement;
  /** The SVG text element being edited. */
  targetElement: SVGElement;
  /** Current text content to populate the textarea. */
  currentText: string;
  /** Called when the user commits the edit (Enter or click outside). */
  onCommit: (newText: string) => void;
  /** Called when the user cancels the edit (Escape). */
  onCancel: () => void;
}

/**
 * Read computed font styles from an SVG text element and map them to CSS.
 */
function getTextStyles(
  targetElement: SVGElement,
  scale: { scaleX: number; scaleY: number },
): {
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  letterSpacing: string;
  color: string;
  textAlign: string;
} {
  const computed = window.getComputedStyle(targetElement);

  // Font size needs to be scaled from SVG viewBox units to pixel units
  const svgFontSize = parseFloat(
    targetElement.getAttribute('font-size') ?? computed.fontSize ?? '14',
  );
  const pixelFontSize = svgFontSize * scale.scaleY;

  const fontFamily = targetElement.getAttribute('font-family') ?? computed.fontFamily ?? 'inherit';
  const fontWeight = targetElement.getAttribute('font-weight') ?? computed.fontWeight ?? '400';
  const tracking = Number.parseFloat(computed.letterSpacing);
  const letterSpacing = Number.isFinite(tracking) ? `${tracking * scale.scaleX}px` : 'normal';

  // Get fill color from inline style or attribute
  const fill =
    (targetElement as SVGElement & ElementCSSInlineStyle).style.getPropertyValue('fill') ||
    targetElement.getAttribute('fill') ||
    computed.color ||
    '#000';

  // Map SVG text-anchor to CSS text-align
  const textAnchor = targetElement.getAttribute('text-anchor') ?? 'start';
  let textAlign = 'left';
  if (textAnchor === 'middle') textAlign = 'center';
  else if (textAnchor === 'end') textAlign = 'right';

  return {
    fontFamily,
    fontSize: `${pixelFontSize}px`,
    fontWeight,
    letterSpacing,
    color: fill,
    textAlign,
  };
}

/**
 * Compute the pixel position and size for the textarea based on the
 * target SVG element's bounding box.
 */
function computePosition(
  targetElement: SVGElement,
  container: HTMLElement,
): { top: number; left: number; width: number; height: number } {
  const bbox = targetElement.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  const scale = layoutScale(container);

  const padding = 4;
  const left =
    (bbox.left - containerRect.left) / scale.x -
    container.clientLeft +
    container.scrollLeft -
    padding;
  const top =
    (bbox.top - containerRect.top) / scale.y - container.clientTop + container.scrollTop - padding;
  // The textarea needs room for its horizontal padding, border and caret
  // as well as the glyphs, otherwise a title can wrap as it enters edit mode.
  const width = bbox.width / scale.x + 12;
  const height = bbox.height / scale.y + padding * 2;

  return {
    top: Math.max(0, top),
    left: Math.max(0, left),
    width: Math.max(width, 60),
    height: Math.max(height, 24),
  };
}

const editorStyle = {
  position: 'absolute',
  lineHeight: '1.3',
  padding: '2px 4px',
  margin: '0',
  border: '1px solid rgba(79, 70, 229, 0.4)',
  borderRadius: '3px',
  outline: 'none',
  resize: 'none',
  overflow: 'hidden',
  boxSizing: 'border-box',
  zIndex: '10000',
  WebkitAppearance: 'none',
  appearance: 'none',
};

function attachEditor(
  container: HTMLElement,
  textarea: HTMLTextAreaElement,
  onCommit: (text: string) => void,
  onCancel: () => void,
  onDestroy?: () => void,
): () => void {
  const position = container.style.position;
  const containerWasStatic = getComputedStyle(container).position === 'static';
  if (containerWasStatic) container.style.position = 'relative';
  container.appendChild(textarea);
  textarea.focus();

  let destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    textarea.removeEventListener('keydown', handleKeyDown);
    document.removeEventListener('mousedown', handleClickOutside);
    if (containerWasStatic) container.style.position = position;
    textarea.remove();
    onDestroy?.();
  }

  function commit() {
    if (destroyed) return;
    const text = textarea.value;
    destroy();
    onCommit(text);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      commit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      destroy();
      onCancel();
    }
  }

  function handleClickOutside(event: MouseEvent) {
    if (!textarea.contains(event.target as Node)) commit();
  }

  textarea.addEventListener('keydown', handleKeyDown);
  // The pointer event that opened the editor should leave it open.
  requestAnimationFrame(() => {
    if (!destroyed) document.addEventListener('mousedown', handleClickOutside);
  });
  return destroy;
}

/**
 * Create an inline text editing overlay positioned over an SVG text element.
 * Returns an object with a `destroy()` method to clean up.
 */
export function createTextEditOverlay(config: TextEditOverlayConfig): { destroy: () => void } {
  const { container, svg, targetElement, currentText, onCommit, onCancel } = config;

  // Hide the underlying SVG text element (not display:none to preserve layout)
  const originalOpacity = targetElement.getAttribute('opacity');
  targetElement.setAttribute('opacity', '0');

  // Compute position and styles
  const scale = svgLayoutTransform(svg, container);
  const styles = getTextStyles(targetElement, scale);
  const position = computePosition(targetElement, container);

  // Create the textarea
  const textarea = document.createElement('textarea');
  textarea.value = currentText;

  Object.assign(textarea.style, editorStyle, styles, {
    top: `${position.top}px`,
    left: `${position.left}px`,
    width: `${position.width}px`,
    minHeight: `${position.height}px`,
    background: 'rgba(255, 255, 255, 0.95)',
  });

  // Reposition on container resize
  const resizeObserver = new ResizeObserver(() => {
    if (!textarea.isConnected) return;
    const newPosition = computePosition(targetElement, container);
    textarea.style.top = `${newPosition.top}px`;
    textarea.style.left = `${newPosition.left}px`;
    textarea.style.width = `${newPosition.width}px`;
    textarea.style.minHeight = `${newPosition.height}px`;
    const styles = getTextStyles(targetElement, svgLayoutTransform(svg, container));
    textarea.style.fontSize = styles.fontSize;
    textarea.style.letterSpacing = styles.letterSpacing;
  });
  const destroy = attachEditor(container, textarea, onCommit, onCancel, () => {
    if (originalOpacity === null) targetElement.removeAttribute('opacity');
    else targetElement.setAttribute('opacity', originalOpacity);
    resizeObserver.disconnect();
  });
  textarea.select();
  resizeObserver.observe(container);

  return { destroy };
}

// ---------------------------------------------------------------------------
// Position-based overlay (for creating new annotations at a click position)
// ---------------------------------------------------------------------------

export interface TextEditOverlayAtPositionConfig {
  container: HTMLElement;
  svg: SVGSVGElement;
  position: { x: number; y: number };
  onCommit: (text: string) => void;
  onCancel: () => void;
}

export function createTextEditOverlayAtPosition(config: TextEditOverlayAtPositionConfig): {
  destroy: () => void;
} {
  const { container, svg, position, onCommit, onCancel } = config;

  const { x, y, scaleX, scaleY } = svgLayoutTransform(svg, container);
  const padding = 4;
  const left = position.x * scaleX + x - padding;
  const top = position.y * scaleY + y - padding;

  const computedStyle = window.getComputedStyle(svg);
  const fontFamily = computedStyle.getPropertyValue('--oc-font-family').trim() || 'inherit';
  const textColor =
    computedStyle.getPropertyValue('--oc-text-color').trim() || computedStyle.color || '#333';
  const surfaceColor =
    computedStyle.getPropertyValue('--oc-surface-color').trim() || 'rgba(255, 255, 255, 0.95)';
  const fontSize = 13 * scaleY;

  const textarea = document.createElement('textarea');
  textarea.value = '';
  textarea.placeholder = 'Type annotation text...';

  Object.assign(textarea.style, editorStyle, {
    top: `${Math.max(0, top)}px`,
    left: `${Math.max(0, left)}px`,
    width: '160px',
    minHeight: '24px',
    fontFamily,
    fontSize: `${fontSize}px`,
    fontWeight: '400',
    color: textColor,
    textAlign: 'left',
    background: surfaceColor,
  });

  const destroy = attachEditor(
    container,
    textarea,
    (value) => {
      const text = value.trim();
      if (text) onCommit(text);
      else onCancel();
    },
    onCancel,
  );
  return { destroy };
}
