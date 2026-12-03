import { useTheme } from '@mui/material';
import { TeaserSlider } from '@wepublish/block-content/website';
import { BuilderBlockStyleProps } from '@wepublish/website/builder';

/**
 * The shared slider centres ~2.3 slides with 32px between them, so the
 * outermost covers are always cut. Zwölf shows whole covers instead, starting
 * flush left and spaced like the teaser grids around it (their column gap):
 * three on wider screens, in line with those grids; on phones the next cover
 * peeks in on the right.
 */
export const ZwoelfTeaserSlider = (
  props: BuilderBlockStyleProps['TeaserSlider']
) => {
  const theme = useTheme();

  return (
    <TeaserSlider
      {...props}
      origin={0}
      slideGap={parseFloat(theme.spacing(2))}
      slidesPerViewConfig={{ xs: 1.2, sm: 2, md: 3, lg: 3, xl: 3 }}
    />
  );
};
