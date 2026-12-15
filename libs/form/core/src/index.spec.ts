import * as formCore from './index';

describe('@wepublish/form/core', () => {
  it('exports the runtime API', () => {
    expect(Object.keys(formCore).sort()).toEqual(
      [
        'LoadState',
        'SUBMIT_CANCELLED',
        'bindComponent',
        'clearedValue',
        'clearedValueOver',
        'createForm',
        'crossField',
        'fieldComponent',
        'fieldMeta',
        'fieldOptions',
        'formErrorKeys',
        'formLeafPaths',
        'getChangedEntries',
        'getChangedValues',
        'isRequired',
        'isSameValue',
        'resolveKind',
        'schemaAt',
        'setFieldError',
        'topLevelKeys',
        'useArrayField',
        'useField',
        'useFieldErrors',
        'useFormErrorSummary',
        'useFormStatus',
        'useObjectField',
        'useUnionField',
        'withKind',
      ].sort()
    );
  });
});
