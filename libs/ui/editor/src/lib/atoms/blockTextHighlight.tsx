import { keyframes } from '@emotion/react';
import styled from '@emotion/styled';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import type { BlockAnnotationTone } from './blockAnnotations';
import {
  type BlockTextRect,
  blockTextRects,
  findBlock,
  locateBlockText,
} from './blockText';

export type BlockTextHighlightTone = BlockAnnotationTone | 'success';

export type BlockTextHighlightTarget = {
  id: string;
  tone: BlockTextHighlightTone;
  text: string | null;
  blockKey?: string;
};

type Mark = BlockTextRect & { block: boolean };

type Marked = { id: string | undefined; marks: readonly Mark[] };

const noMarks: readonly Mark[] = [];
const nothingMarked: Marked = { id: undefined, marks: noMarks };

const pulse = keyframes`
  0%, 100% {
    opacity: 1;
  }

  50% {
    opacity: 0.3;
  }
`;

export const BlockTextHighlightWrapper = styled.div`
  position: relative;
  width: 100%;
`;

export const BlockTextHighlightLayer = styled.div`
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
`;

export const BlockTextMark = styled.span`
  --wep-mark: ${({ theme }) => theme.vars.palette.info.mainChannel};

  position: absolute;
  border-radius: 2px;
  background-color: rgba(var(--wep-mark) / 0.35);
  box-shadow: 0 0 0 2px rgba(var(--wep-mark) / 0.35);

  &::after {
    content: '';
    position: absolute;
    right: -2px;
    bottom: -3px;
    left: -2px;
    height: 2px;
    border-radius: 1px;
    background-color: rgb(var(--wep-mark));
  }
  scroll-margin: calc(var(--wep-sticky-top, 0px) + 96px) 0 96px;
  animation: ${pulse} 0.8s ease-in-out 2;

  &[data-tone='warning'] {
    --wep-mark: ${({ theme }) => theme.vars.palette.warning.mainChannel};
  }

  &[data-tone='error'] {
    --wep-mark: ${({ theme }) => theme.vars.palette.error.mainChannel};
  }

  &[data-tone='success'] {
    --wep-mark: ${({ theme }) => theme.vars.palette.success.mainChannel};
  }

  &[data-block-text-mark='block'] {
    border-radius: ${({ theme }) => theme.shape.borderRadius}px;
    background-color: rgba(var(--wep-mark) / 0.08);
    box-shadow: 0 0 0 2px rgba(var(--wep-mark) / 0.8);
  }

  &[data-block-text-mark='block']::after {
    content: none;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const sameMarks = (left: readonly Mark[], right: readonly Mark[]) =>
  left.length === right.length &&
  left.every((mark, index) => {
    const other = right[index];

    return (
      mark.block === other.block &&
      Math.abs(mark.top - other.top) < 0.5 &&
      Math.abs(mark.left - other.left) < 0.5 &&
      Math.abs(mark.width - other.width) < 0.5 &&
      Math.abs(mark.height - other.height) < 0.5
    );
  });

function marksOf(
  wrapper: HTMLElement,
  { text, blockKey }: BlockTextHighlightTarget
): Mark[] {
  const origin = wrapper.getBoundingClientRect();
  const place = (
    { top, left, width, height }: BlockTextRect,
    block: boolean
  ): Mark => ({
    top: top - origin.top,
    left: left - origin.left,
    width,
    height,
    block,
  });

  if (text !== null) {
    return locateBlockText(text, { blockKey, container: wrapper }).flatMap(
      match => blockTextRects(match).map(rect => place(rect, false))
    );
  }

  const block = blockKey === undefined ? null : findBlock(blockKey, wrapper);

  return block ? [place(block.getBoundingClientRect(), true)] : [];
}

const calmly = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export type BlockTextHighlightProps = {
  target: BlockTextHighlightTarget | null;
  children: ReactNode;
};

export function BlockTextHighlight({
  target,
  children,
}: BlockTextHighlightProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef<string | undefined>(undefined);
  const [marked, setMarked] = useState(nothingMarked);
  const marks = target && marked.id === target.id ? marked.marks : noMarks;

  useEffect(() => {
    const wrapper = wrapperRef.current;

    if (!wrapper || !target) {
      return;
    }

    let frame = 0;

    const measure = () => {
      frame = 0;

      const next = marksOf(wrapper, target);

      setMarked(previous =>
        previous.id === target.id && sameMarks(previous.marks, next) ?
          previous
        : { id: target.id, marks: next }
      );
    };

    const schedule = () => {
      if (!frame) {
        frame = window.requestAnimationFrame(measure);
      }
    };

    const mutations = new MutationObserver(records => {
      if (
        records.some(
          ({ target: changed }) => !layerRef.current?.contains(changed)
        )
      ) {
        schedule();
      }
    });
    const resizes =
      typeof ResizeObserver === 'undefined' ? undefined : (
        new ResizeObserver(schedule)
      );

    mutations.observe(wrapper, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    resizes?.observe(wrapper);
    wrapper.addEventListener('input', schedule);
    window.addEventListener('resize', schedule);
    schedule();

    return () => {
      window.cancelAnimationFrame(frame);
      mutations.disconnect();
      resizes?.disconnect();
      wrapper.removeEventListener('input', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [target]);

  useEffect(() => {
    if (!target) {
      shownRef.current = undefined;

      return;
    }

    const first = layerRef.current?.firstElementChild;

    if (!first || shownRef.current === target.id) {
      return;
    }

    shownRef.current = target.id;

    if (typeof first.scrollIntoView === 'function') {
      first.scrollIntoView({
        behavior: calmly() ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [target, marks]);

  return (
    <BlockTextHighlightWrapper ref={wrapperRef}>
      {children}

      <BlockTextHighlightLayer
        ref={layerRef}
        aria-hidden
      >
        {marks.map(({ top, left, width, height, block }, index) => (
          <BlockTextMark
            key={index}
            data-block-text-mark={block ? 'block' : 'text'}
            data-tone={target?.tone}
            style={{ top, left, width, height }}
          />
        ))}
      </BlockTextHighlightLayer>
    </BlockTextHighlightWrapper>
  );
}
