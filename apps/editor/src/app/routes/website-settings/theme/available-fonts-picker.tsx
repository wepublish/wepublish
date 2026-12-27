import { useQuery } from '@apollo/client/react';
import { MenuItem, Select, SelectChangeEvent } from '@mui/material';
import { WebsiteSettingsDocument } from '@wepublish/editor/api';
import { forwardRef, memo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { FieldError } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { loadFontFile } from '../google-fonts';
import { fontFamilyName } from './font-family-name';

type AvailableFontsPickerProps = {
  name: string;
  value: string;
  onBlur: () => void;
  onChange: (value: string | '') => void;
  error?: FieldError;
  labelId?: string;
};

export const AvailableFontsPicker = memo(
  forwardRef<HTMLDivElement, AvailableFontsPickerProps>(
    ({ name, value, onChange, onBlur, error, labelId }, ref) => {
      const { t } = useTranslation();
      const { data } = useQuery(WebsiteSettingsDocument);
      const fonts = data?.websiteSettings.fonts ?? [];
      const families = [...new Set(fonts.map(font => font.name))];
      const googleFamilies = [
        ...new Set(fonts.filter(font => !font.document).map(font => font.name)),
      ];

      useEffect(() => {
        for (const { name, document, weight, style } of fonts) {
          if (document) {
            loadFontFile(name, document.url, {
              weight: weight[0],
              style: style[0],
            });
          }
        }
      }, [fonts]);

      const handleChange = (e: SelectChangeEvent<string>) => {
        if (!e.target.value) {
          onChange('');
        } else {
          onChange(`"${e.target.value}", Helvetica, Arial, sans-serif`);
        }
      };

      const cleanValue = fontFamilyName(value);

      return (
        <>
          {createPortal(
            googleFamilies.map(family => (
              <link
                key={family}
                rel="stylesheet"
                href={`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}&display=swap`}
              />
            )),
            document.head
          )}
          <Select
            ref={ref}
            name={name}
            labelId={labelId}
            value={cleanValue}
            displayEmpty
            onChange={handleChange}
            onBlur={onBlur}
            error={!!error}
            sx={{ width: '100%', fontFamily: value || 'inherit' }}
            renderValue={selected =>
              selected ?
                <span style={{ fontFamily: selected }}>{selected}</span>
              : <em>{t('websiteSettings.fonts.default')}</em>
            }
          >
            <MenuItem value="">
              <em>{t('websiteSettings.fonts.default')}</em>
            </MenuItem>

            {families.map(family => (
              <MenuItem
                key={family}
                value={family}
                style={{ fontFamily: family }}
              >
                {family}
              </MenuItem>
            ))}
          </Select>
        </>
      );
    }
  )
);
