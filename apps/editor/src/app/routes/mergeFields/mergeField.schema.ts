import type {
  CreateNewsletterMergeFieldDefinitionInput,
  FullNewsletterMergeFieldFragment,
} from '@wepublish/editor/api';
import {
  type FormDefaultValues,
  type FormOutput,
  formFields,
} from '@wepublish/form/editor';
import { z } from 'zod/v4';

/** Mailchimp's limit for a merge tag, which the API enforces as well. */
export const MERGE_TAG = /^[A-Z][A-Z0-9_]{0,9}$/;

export const mergeFieldSchema = z.object({
  tag: z
    .string()
    .trim()
    .toUpperCase()
    .regex(MERGE_TAG, { error: 'mergeFields.form.tagInvalid' })
    .meta({
      label: 'mergeFields.form.tag',
      description: 'mergeFields.form.tagInfo',
    }),
  label: z.string().trim().min(1).meta({
    label: 'mergeFields.form.label',
    description: 'mergeFields.form.labelInfo',
  }),
  description: formFields
    .textarea()
    .meta({ label: 'mergeFields.form.description' }),
  expression: z.string().trim().min(1).meta({
    label: 'mergeFields.form.expression',
  }),
  fallback: z.string().meta({
    label: 'mergeFields.form.fallback',
    description: 'mergeFields.form.fallbackInfo',
  }),
});

export const fromMergeField = ({
  tag,
  label,
  description,
  expression,
  fallback,
}: FullNewsletterMergeFieldFragment): FormDefaultValues<
  typeof mergeFieldSchema
> => ({
  tag,
  label,
  description: description ?? '',
  expression,
  fallback,
});

export const toMergeFieldInput = ({
  tag,
  label,
  description,
  expression,
  fallback,
}: FormOutput<
  typeof mergeFieldSchema
>): CreateNewsletterMergeFieldDefinitionInput => ({
  tag,
  label,
  description: description.trim() || null,
  expression,
  fallback,
});
