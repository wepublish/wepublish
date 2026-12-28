import { Button } from '@mui/material';
import { createContext, useContext } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { MdRestore } from 'react-icons/md';

export const DefaultPromptContext = createContext<string | null>(null);

type RestoreDefaultPromptProps = {
  readOnly: boolean;
};

export function RestoreDefaultPrompt({ readOnly }: RestoreDefaultPromptProps) {
  const { t } = useTranslation();
  const defaultPrompt = useContext(DefaultPromptContext);
  const { setValue } = useFormContext();
  const prompt = useWatch({ name: 'prompt' });

  if (readOnly || !defaultPrompt || prompt === defaultPrompt) {
    return null;
  }

  return (
    <div>
      <Button
        variant="text"
        startIcon={<MdRestore />}
        onClick={() =>
          setValue('prompt', defaultPrompt, {
            shouldDirty: true,
            shouldTouch: true,
            shouldValidate: true,
          })
        }
      >
        {t('editorialAgent.restoreDefaultPrompt')}
      </Button>
    </div>
  );
}
