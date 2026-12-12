import type { TextInputElement } from './text-input-binding';

export type Box = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

export type SelectionGeometry = {
  readonly caret: Box;
  readonly rects: readonly Box[];
};

const COPIED = [
  'fontFamily',
  'fontSize',
  'fontStyle',
  'fontWeight',
  'fontVariant',
  'fontStretch',
  'fontKerning',
  'fontFeatureSettings',
  'letterSpacing',
  'wordSpacing',
  'lineHeight',
  'textTransform',
  'textIndent',
  'textAlign',
  'direction',
  'tabSize',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
] as const;

const px = (value: string) => Number.parseFloat(value) || 0;

export function paddingBox(el: TextInputElement): Box {
  const style = getComputedStyle(el);
  const left = px(style.borderLeftWidth);
  const top = px(style.borderTopWidth);

  return {
    left: el.offsetLeft + left,
    top: el.offsetTop + top,
    width: el.offsetWidth - left - px(style.borderRightWidth),
    height: el.offsetHeight - top - px(style.borderBottomWidth),
  };
}

export function measureSelection(
  el: TextInputElement,
  anchorIndex: number,
  headIndex: number
): SelectionGeometry {
  const style = getComputedStyle(el);
  const multiline = el instanceof HTMLTextAreaElement;
  const mirror = el.ownerDocument.createElement('div');
  const value = el.value;
  const anchor = Math.min(anchorIndex, value.length);
  const head = Math.min(headIndex, value.length);
  const before = el.ownerDocument.createTextNode(value.slice(0, head));
  const marker = el.ownerDocument.createElement('span');
  const after = el.ownerDocument.createTextNode(value.slice(head));
  const box = paddingBox(el);

  for (const property of COPIED) {
    mirror.style[property] = style[property];
  }

  Object.assign(mirror.style, {
    position: 'absolute',
    visibility: 'hidden',
    top: '0',
    left: '0',
    margin: '0',
    border: '0',
    boxSizing: 'border-box',
    width: `${multiline ? el.clientWidth : box.width}px`,
    overflow: 'hidden',
    whiteSpace: multiline ? 'pre-wrap' : 'pre',
    overflowWrap: multiline ? 'break-word' : 'normal',
  });
  marker.textContent = '\u200b';
  mirror.append(before, marker, after);
  el.ownerDocument.body.append(mirror);

  const paddingTop = px(style.paddingTop);
  const contentHeight = box.height - paddingTop - px(style.paddingBottom);
  const vertical = (top: number, height: number) =>
    multiline ?
      { top: top - el.scrollTop, height }
    : { top: paddingTop, height: contentHeight };

  const caret: Box = {
    left: marker.offsetLeft - el.scrollLeft,
    width: 2,
    ...vertical(marker.offsetTop, marker.offsetHeight),
  };

  const from = Math.min(anchor, head);
  const to = Math.max(anchor, head);
  const rects: Box[] = [];

  if (from !== to) {
    const locate = (index: number): [Text, number] =>
      index <= head ? [before, index] : [after, index - head];
    const range = el.ownerDocument.createRange();
    const origin = mirror.getBoundingClientRect();

    range.setStart(...locate(from));
    range.setEnd(...locate(to));

    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width > 0) {
        rects.push({
          left: rect.left - origin.left - el.scrollLeft,
          width: rect.width,
          ...vertical(rect.top - origin.top, rect.height),
        });
      }
    }
  }

  mirror.remove();

  return { caret, rects };
}
