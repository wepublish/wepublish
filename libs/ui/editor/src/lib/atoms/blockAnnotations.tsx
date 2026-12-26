import styled from '@emotion/styled';
import { ButtonBase, Popover } from '@mui/material';
import { createContext, ReactNode, useContext, useState } from 'react';
import { MdRateReview } from 'react-icons/md';

export type BlockAnnotationTone = 'info' | 'warning' | 'error';

export type BlockAnnotation = {
  tone: BlockAnnotationTone;
  count: number;
  label: string;
  content: ReactNode;
};

export type BlockAnnotations = ReadonlyMap<string, BlockAnnotation>;

export const BlockAnnotationsContext = createContext<BlockAnnotations | null>(
  null
);

export const useBlockAnnotation = (
  blockKey: string
): BlockAnnotation | undefined =>
  useContext(BlockAnnotationsContext)?.get(blockKey);

export const BlockAnnotationButton = styled(ButtonBase)`
  position: absolute;
  top: -12px;
  right: 16px;
  /* Above what blocks draw themselves (up to 3, the sticky text toolbar is on
     2), below the page header (10). */
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(0.5)};
  height: 24px;
  padding: ${({ theme }) => theme.spacing(0, 1)};
  border-radius: 12px;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1;
  color: ${({ theme }) => theme.vars.palette.info.contrastText};
  background-color: ${({ theme }) => theme.vars.palette.info.main};

  &[data-tone='warning'] {
    color: ${({ theme }) => theme.vars.palette.warning.contrastText};
    background-color: ${({ theme }) => theme.vars.palette.warning.main};
  }

  &[data-tone='error'] {
    color: ${({ theme }) => theme.vars.palette.error.contrastText};
    background-color: ${({ theme }) => theme.vars.palette.error.main};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.vars.palette.text.primary};
    outline-offset: 2px;
  }

  svg {
    font-size: 0.875rem;
  }
`;

export const BlockAnnotationContent = styled.div`
  width: min(420px, calc(100vw - 32px));
  max-height: min(60vh, 520px);
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing(2)};
`;

export function BlockAnnotationBadge({
  annotation,
}: {
  annotation: BlockAnnotation;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  return (
    <>
      <BlockAnnotationButton
        data-tone={annotation.tone}
        aria-label={annotation.label}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        title={annotation.label}
        onClick={event => setAnchor(event.currentTarget)}
      >
        <MdRateReview aria-hidden />
        {annotation.count}
      </BlockAnnotationButton>

      <Popover
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: { role: 'dialog', 'aria-label': annotation.label },
        }}
      >
        <BlockAnnotationContent>{annotation.content}</BlockAnnotationContent>
      </Popover>
    </>
  );
}
