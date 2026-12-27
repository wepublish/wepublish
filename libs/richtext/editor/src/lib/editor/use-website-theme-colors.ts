import { useQuery } from '@apollo/client/react';
import { WebsiteSettingsDocument } from '@wepublish/editor/api';
import { useMemo } from 'react';

type ThemeColor = {
  main?: string | null;
  light?: string | null;
  dark?: string | null;
  contrastText?: string | null;
};

/**
 * Structural type for the parts of the website theme (a JSONObject scalar,
 * typed as `unknown` by codegen) that this hook reads.
 */
type WebsiteTheme = {
  palette?: {
    primary?: ThemeColor | null;
    secondary?: ThemeColor | null;
    accent?: ThemeColor | null;
    info?: ThemeColor | null;
    success?: ThemeColor | null;
    error?: ThemeColor | null;
    warning?: ThemeColor | null;
    text?: { primary?: string | null } | null;
    background?: { default?: string | null; paper?: string | null } | null;
  };
};

export function useWebsiteThemeColors() {
  const { data } = useQuery(WebsiteSettingsDocument, {
    fetchPolicy: 'cache-and-network',
  });

  return useMemo(() => {
    const { palette } = (data?.websiteSettings.theme ?? {}) as WebsiteTheme;

    if (!palette) {
      return undefined;
    }

    const colors = [
      palette.primary,
      palette.secondary,
      palette.accent,
      palette.info,
      palette.success,
      palette.error,
      palette.warning,
    ].flatMap(color => [
      color?.main,
      color?.light,
      color?.dark,
      color?.contrastText,
    ]);

    colors.push(
      palette.text?.primary,
      palette.background?.default,
      palette.background?.paper
    );

    return [...new Set(colors)].filter((color): color is string => !!color);
  }, [data]);
}
