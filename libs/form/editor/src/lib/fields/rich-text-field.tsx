import { Box, FormControl, FormHelperText, FormLabel } from '@mui/material';
import { useField } from '@wepublish/form/core';
import type { RichtextJSONDocument } from '@wepublish/richtext';
import { RichTextBlock } from '@wepublish/ui/editor';
import { equals } from 'ramda';
import { useContext, useEffect, useState, type FocusEvent } from 'react';
import * as Y from 'yjs';

import { CollabContext, useSharedLeaf } from '../collab/collab-context';
import { peerColor } from '../collab/peer-color';
import { isEmptyDocument } from '../collab/rich-value';
import { fieldAnatomy } from '../field-anatomy';

const EDITOR = { editor: true } as const;

const staysInside = (event: FocusEvent<HTMLElement>) =>
  event.relatedTarget instanceof Node &&
  event.currentTarget.contains(event.relatedTarget);

export function RichTextField() {
  const { ref, ...field } = useField<RichtextJSONDocument | null | undefined>();
  const [emitted, setEmitted] = useState<
    RichtextJSONDocument | null | undefined
  >(undefined);
  const anatomy = fieldAnatomy(field);
  const labelId = `${field.id}-label`;
  const labelledBy =
    anatomy.label === undefined || anatomy.ariaLabel !== undefined ?
      undefined
    : labelId;
  const value = field.value ?? null;
  const collab = useContext(CollabContext);
  const shared = useSharedLeaf(field.name);
  const fragment = shared instanceof Y.XmlFragment ? shared : null;
  const registry = collab === null ? null : collab.registry;
  const awareness = collab === null ? null : collab.awareness;
  const path = field.name;

  useEffect(() => {
    if (fragment === null || registry === null) {
      return;
    }

    registry.set(path, EDITOR);

    return () => {
      if (registry.get(path) === EDITOR) {
        registry.delete(path);
      }
    };
  }, [fragment, registry, path]);

  const change = (document: RichtextJSONDocument | null | undefined) => {
    const next =
      document && isEmptyDocument(document) ? null : (document ?? null);

    setEmitted(next);
    field.onChange(next);
  };

  return (
    <FormControl
      fullWidth
      error={field.invalid}
      disabled={field.disabled}
    >
      {anatomy.label === undefined ? null : (
        <FormLabel
          id={labelId}
          component="div"
        >
          {anatomy.label}
        </FormLabel>
      )}
      <Box
        id={field.id}
        role="group"
        aria-labelledby={labelledBy}
        aria-label={anatomy.ariaLabel}
        aria-describedby={anatomy.helperTextId}
        ref={(element: HTMLDivElement | null) => {
          if (element) {
            ref({
              focus: () =>
                element
                  .querySelector<HTMLElement>('[contenteditable]')
                  ?.focus(),
            });
          }
        }}
        onBlur={(event: FocusEvent<HTMLDivElement>) => {
          if (!staysInside(event)) {
            field.onBlur();
          }
        }}
      >
        <RichTextBlock
          value={
            fragment !== null || equals(value, emitted) ? undefined : value
          }
          collaboration={
            fragment === null || awareness === null ?
              undefined
            : { fragment, awareness, colorOf: peerColor }
          }
          disabled={field.disabled || field.readOnly}
          aria-label={anatomy.ariaLabel}
          aria-labelledby={labelledBy}
          onChange={change}
        />
      </Box>
      {anatomy.helperText === undefined ? null : (
        <FormHelperText id={anatomy.helperTextId}>
          {anatomy.helperText}
        </FormHelperText>
      )}
    </FormControl>
  );
}
