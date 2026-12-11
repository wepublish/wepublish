import { FieldLabel, FieldProps } from '@puckeditor/core';
import { RichtextEditor } from '@wepublish/richtext/editor';

import { usePuckRichCollaboration } from '../collab/collab.hooks';
import { RichtextField, RichtextValue } from './richtext.field';

export type RichtextFieldRenderProps = FieldProps<
  RichtextField,
  RichtextValue
> & {
  name: string;
};

export const RichtextFieldRender = ({
  field,
  value,
  onChange,
  readOnly,
  name,
}: RichtextFieldRenderProps) => {
  const collaboration = usePuckRichCollaboration(name);

  return (
    <FieldLabel
      label={field.label ?? 'Richtext'}
      readOnly={readOnly}
      el="div"
    >
      <RichtextEditor
        autofocus={false}
        collaboration={collaboration}
        value={value}
        onChange={({ json }) => onChange(json)}
      />
    </FieldLabel>
  );
};
