import { keyframes } from '@emotion/react';
import styled from '@emotion/styled';
import { ButtonBase, Paper, Popper } from '@mui/material';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { MdModeComment } from 'react-icons/md';

import {
  type BlockTextRect,
  blockTextRects,
  findBlock,
  locateBlockText,
} from './blockText';

export type BlockCommentTone = 'info' | 'success' | 'warning' | 'error';

export type BlockComment = {
  id: string;
  tone: BlockCommentTone;
  /** The passage it is about; null = the whole block, or the whole text. */
  text: string | null;
  /** Where to look first. The passage may have moved to another block. */
  blockKey?: string;
  muted?: boolean;
};

export type BlockCommentPlace = 'text' | 'block' | 'article';

export type PlacedBlockComment = { id: string; place: BlockCommentPlace };

type Spot = PlacedBlockComment & {
  /** The vertical centre of its icon. */
  top: number;
  /** The edge of the block the icon sits on. */
  edge: number;
  /** Down to where the card must not cover the passage. */
  bottom: number;
  marks: readonly BlockTextRect[];
  frame: BlockTextRect | undefined;
};

type Pin = { spots: readonly Spot[]; top: number; edge: number };

const PIN_SIZE = 26;
const PIN_GAP = 2;
const CARD_GAP = 8;
const CARD_MARGIN = 16;
const PAGE_HEADER = 80;
// A passage can be longer than the screen; the card stays near its start.
const LONGEST_REACH = 160;
const MEASURE_AFTER_CHANGE_MS = 100;

const TONES: readonly BlockCommentTone[] = [
  'success',
  'info',
  'warning',
  'error',
];

const noSpots: readonly Spot[] = [];

const pulse = keyframes`
  0%, 100% {
    opacity: 1;
  }

  50% {
    opacity: 0.3;
  }
`;

export const BlockCommentsWrapper = styled.div`
  position: relative;
  width: 100%;
`;

export const BlockCommentsLayer = styled.div`
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
`;

export const BlockTextMark = styled.span`
  --wep-mark: ${({ theme }) => theme.vars.palette.info.mainChannel};

  position: absolute;
  border-radius: 2px;
  background-color: rgba(var(--wep-mark) / 0.12);

  &::after {
    content: '';
    position: absolute;
    right: 0;
    bottom: -2px;
    left: 0;
    height: 2px;
    border-radius: 1px;
    background-color: rgba(var(--wep-mark) / 0.6);
  }

  &[data-tone='success'] {
    --wep-mark: ${({ theme }) => theme.vars.palette.success.mainChannel};
  }

  &[data-tone='warning'] {
    --wep-mark: ${({ theme }) => theme.vars.palette.warning.mainChannel};
  }

  &[data-tone='error'] {
    --wep-mark: ${({ theme }) => theme.vars.palette.error.mainChannel};
  }

  &[data-active] {
    background-color: rgba(var(--wep-mark) / 0.35);
    box-shadow: 0 0 0 2px rgba(var(--wep-mark) / 0.35);
    animation: ${pulse} 0.8s ease-in-out 1;
  }

  &[data-active]::after {
    background-color: rgb(var(--wep-mark));
  }

  &[data-block-text-mark='block'] {
    border-radius: ${({ theme }) => theme.shape.borderRadius}px;
    background-color: rgba(var(--wep-mark) / 0.06);
    box-shadow: 0 0 0 2px rgba(var(--wep-mark) / 0.8);
  }

  &[data-block-text-mark='block']::after {
    content: none;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

export const BlockCommentPin = styled(ButtonBase)`
  position: absolute;
  /* Above what blocks draw themselves (up to 3, the sticky text toolbar is on
     2), below the page header (10). */
  z-index: 4;
  display: inline-flex;
  gap: ${({ theme }) => theme.spacing(0.5)};
  min-width: ${PIN_SIZE}px;
  height: ${PIN_SIZE}px;
  margin-left: -${PIN_SIZE - 8}px;
  padding: 0 6px;
  border-radius: ${PIN_SIZE / 2}px;
  scroll-margin: calc(var(--wep-sticky-top, 0px) + 96px) 0 360px;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1;
  color: ${({ theme }) => theme.vars.palette.info.contrastText};
  background-color: ${({ theme }) => theme.vars.palette.info.main};
  box-shadow: 0 0 0 2px ${({ theme }) => theme.vars.palette.background.paper};

  &[data-tone='success'] {
    color: ${({ theme }) => theme.vars.palette.success.contrastText};
    background-color: ${({ theme }) => theme.vars.palette.success.main};
  }

  &[data-tone='warning'] {
    color: ${({ theme }) => theme.vars.palette.warning.contrastText};
    background-color: ${({ theme }) => theme.vars.palette.warning.main};
  }

  &[data-tone='error'] {
    color: ${({ theme }) => theme.vars.palette.error.contrastText};
    background-color: ${({ theme }) => theme.vars.palette.error.main};
  }

  &[data-muted] {
    color: ${({ theme }) => theme.vars.palette.text.secondary};
    background-color: ${({ theme }) => theme.vars.palette.divider};
  }

  &:focus-visible,
  &[aria-expanded='true'] {
    outline: 2px solid ${({ theme }) => theme.vars.palette.text.primary};
    outline-offset: 2px;
  }

  svg {
    font-size: 0.875rem;
  }
`;

const CardPopper = styled(Popper)`
  z-index: 5;
`;

export const BlockCommentCard = styled(Paper)`
  width: min(380px, calc(100vw - 32px));
  max-height: min(60vh, 480px);
  overflow-y: auto;
  outline: none;
`;

const outermostBlock = (block: HTMLElement): HTMLElement => {
  const outer = block.parentElement?.closest<HTMLElement>('[data-block-key]');

  return outer ? outermostBlock(outer) : block;
};

function spotOf(
  content: HTMLElement,
  { id, text, blockKey }: BlockComment
): Spot {
  const origin = content.getBoundingClientRect();
  const place = ({ top, left, width, height }: BlockTextRect) => ({
    top: top - origin.top,
    left: left - origin.left,
    width,
    height,
  });
  const edgeOf = (block: HTMLElement) => {
    const { left, width } = outermostBlock(block).getBoundingClientRect();

    return left + width - origin.left;
  };

  if (text !== null) {
    const inBlock =
      blockKey === undefined ?
        []
      : locateBlockText(text, { blockKey, container: content });
    const matches =
      inBlock.length ? inBlock : locateBlockText(text, { container: content });
    const lines = matches.map(match => blockTextRects(match).map(place));
    const first = lines[0]?.[0];
    const last = lines[0]?.at(-1);

    if (first && last) {
      return {
        id,
        place: 'text',
        top: first.top + first.height / 2,
        edge: edgeOf(matches[0].block),
        bottom: last.top + last.height,
        marks: lines.flat(),
        frame: undefined,
      };
    }
  }

  const block = blockKey === undefined ? null : findBlock(blockKey, content);

  if (block) {
    const frame = place(block.getBoundingClientRect());
    const top = frame.top + PIN_SIZE;

    return {
      id,
      place: 'block',
      top,
      edge: edgeOf(block),
      bottom: top,
      marks: [],
      frame,
    };
  }

  const firstBlock = content.querySelector<HTMLElement>('[data-block-key]');
  const top = PIN_SIZE / 2;

  return {
    id,
    place: 'article',
    top,
    edge: firstBlock ? edgeOf(firstBlock) : origin.width,
    bottom: top,
    marks: [],
    frame: undefined,
  };
}

// Comments about the whole text come first.
const inOrder = (left: Spot, right: Spot) =>
  Number(right.place === 'article') - Number(left.place === 'article') ||
  left.top - right.top ||
  (left.marks[0]?.left ?? 0) - (right.marks[0]?.left ?? 0);

function pinsOf(spots: readonly Spot[]): Pin[] {
  const pins: { spots: Spot[]; top: number; edge: number }[] = [];

  for (const spot of spots) {
    const near = pins.find(
      ({ top, edge }) =>
        Math.abs(top - spot.top) < PIN_SIZE + PIN_GAP &&
        Math.abs(edge - spot.edge) < PIN_SIZE
    );

    if (near) {
      near.spots.push(spot);
    } else {
      pins.push({ spots: [spot], top: spot.top, edge: spot.edge });
    }
  }

  return pins;
}

const sameSpots = (left: readonly Spot[], right: readonly Spot[]) =>
  JSON.stringify(left) === JSON.stringify(right);

const calmly = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export type BlockCommentsProps = {
  comments: readonly BlockComment[];
  activeId: string | undefined;
  /** Names an icon by the comments it stands for. */
  label: (ids: readonly string[]) => string;
  /** What the open comment says. */
  card: ReactNode;
  cardLabel: string;
  onOpen: (id: string) => void;
  onClose: () => void;
  /** Tells the comments in the order of the text; keep it stable. */
  onArrange?: (placed: readonly PlacedBlockComment[]) => void;
  children: ReactNode;
};

/**
 * Comments in the margin of a block list: an icon at the height of each
 * passage, a soft mark on the passage, and one card for the open comment.
 * Everything is drawn as an overlay; nothing is written into the document.
 */
export function BlockComments({
  comments,
  activeId,
  label,
  card,
  cardLabel,
  onOpen,
  onClose,
  onArrange,
  children,
}: BlockCommentsProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef<string | undefined>(undefined);
  const [spots, setSpots] = useState(noSpots);
  const [activePin, setActivePin] = useState<HTMLButtonElement | null>(null);
  const lastPinRef = useRef<HTMLButtonElement | null>(null);

  const measure = useCallback(() => {
    const content = contentRef.current;

    // A hidden text has no places to measure; what was measured before holds
    // until it is back, which the resize observer reports.
    if (!content || content.checkVisibility?.() === false) {
      return;
    }

    const next = comments.map(comment => spotOf(content, comment));
    next.sort(inOrder);
    setSpots(previous => (sameSpots(previous, next) ? previous : next));
  }, [comments]);

  useEffect(() => {
    const content = contentRef.current;

    if (!content) {
      return;
    }

    let timer = 0;
    let frame = window.requestAnimationFrame(measure);

    if (!comments.length) {
      return () => window.cancelAnimationFrame(frame);
    }

    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        window.cancelAnimationFrame(frame);
        frame = window.requestAnimationFrame(measure);
      }, MEASURE_AFTER_CHANGE_MS);
    };
    const mutations = new MutationObserver(schedule);
    const resizes =
      typeof ResizeObserver === 'undefined' ? undefined : (
        new ResizeObserver(schedule)
      );

    mutations.observe(content, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    resizes?.observe(content);
    content.addEventListener('input', schedule);
    window.addEventListener('resize', schedule);

    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      mutations.disconnect();
      resizes?.disconnect();
      content.removeEventListener('input', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [comments, measure]);

  const known = new Map(comments.map(comment => [comment.id, comment]));
  const shown = spots.filter(({ id }) => known.has(id));
  const placedAs = JSON.stringify(
    shown.map(({ id, place }) => ({ id, place }))
  );

  useEffect(() => {
    onArrange?.(JSON.parse(placedAs));
  }, [placedAs, onArrange]);

  const pins = pinsOf(shown);
  const active = shown.find(({ id }) => id === activeId);
  const open = !!active && !!activePin;
  const reach =
    active ?
      Math.min(
        Math.max(0, active.bottom - active.top - PIN_SIZE / 2),
        LONGEST_REACH
      )
    : 0;

  // The card hangs below the passage, not below the icon: it must never cover
  // the words it talks about.
  const anchor = useMemo(
    () =>
      activePin && {
        contextElement: activePin,
        getBoundingClientRect: () => {
          const { x, y, width, height } = activePin.getBoundingClientRect();

          return new DOMRect(x, y, width, height + reach);
        },
      },
    [activePin, reach]
  );

  useEffect(() => {
    if (!activeId) {
      shownRef.current = undefined;

      if (
        lastPinRef.current?.isConnected &&
        document.activeElement === document.body
      ) {
        lastPinRef.current.focus({ preventScroll: true });
      }

      return;
    }

    // Right after a step to another comment this is still the icon before it.
    const arrived = activePin?.getAttribute('aria-expanded') === 'true';

    if (!arrived || shownRef.current === activeId) {
      return;
    }

    shownRef.current = activeId;
    lastPinRef.current = activePin;
    activePin.scrollIntoView?.({
      behavior: calmly() ? 'auto' : 'smooth',
      block: 'nearest',
    });
    cardRef.current?.focus({ preventScroll: true });
  }, [activeId, activePin, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        onClose();
      }
    };

    document.addEventListener('keydown', onKeyDown);

    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <BlockCommentsWrapper>
      <div ref={contentRef}>{children}</div>

      <BlockCommentsLayer aria-hidden>
        {shown.flatMap(({ id, marks, frame }) => {
          const isActive = id === activeId;
          const kind = frame ? 'block' : 'text';
          const drawn =
            frame ?
              isActive ? [frame]
              : []
            : marks;

          return drawn.map(({ top, left, width, height }, index) => (
            <BlockTextMark
              key={`${id}:${index}`}
              data-block-text-mark={kind}
              data-tone={known.get(id)?.tone}
              data-active={isActive ? '' : undefined}
              style={{ top, left, width, height }}
            />
          ));
        })}
      </BlockCommentsLayer>

      {pins.map(({ spots: pinned, top, edge }) => {
        const ids = pinned.map(({ id }) => id);
        const isActive = activeId !== undefined && ids.includes(activeId);
        const members = pinned.flatMap(({ id }) => known.get(id) ?? []);
        const lively = members.filter(({ muted }) => !muted);
        const tone =
          TONES[
            Math.max(
              ...(lively.length ? lively : members).map(comment =>
                TONES.indexOf(comment.tone)
              )
            )
          ];

        return (
          <BlockCommentPin
            key={ids[0]}
            ref={isActive ? setActivePin : undefined}
            data-tone={tone}
            data-muted={lively.length ? undefined : ''}
            aria-label={label(ids)}
            aria-haspopup="dialog"
            aria-expanded={isActive}
            title={label(ids)}
            style={{ top: top - PIN_SIZE / 2, left: edge }}
            onClick={() => (isActive ? onClose() : onOpen(ids[0]))}
          >
            <MdModeComment aria-hidden />
            {ids.length > 1 && ids.length}
          </BlockCommentPin>
        );
      })}

      {open && (
        <CardPopper
          open
          disablePortal
          anchorEl={anchor}
          placement="bottom-start"
          modifiers={[
            { name: 'offset', options: { offset: [0, CARD_GAP] } },
            // Into the free margin as far as it goes, not back over the text.
            {
              name: 'flip',
              options: {
                flipVariations: false,
                padding: { top: PAGE_HEADER, bottom: CARD_MARGIN },
              },
            },
            { name: 'preventOverflow', options: { padding: CARD_MARGIN } },
          ]}
        >
          <BlockCommentCard
            ref={cardRef}
            elevation={8}
            role="dialog"
            aria-label={cardLabel}
            tabIndex={-1}
          >
            {card}
          </BlockCommentCard>
        </CardPopper>
      )}
    </BlockCommentsWrapper>
  );
}
