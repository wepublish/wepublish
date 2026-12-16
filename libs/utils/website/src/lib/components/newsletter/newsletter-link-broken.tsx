import { useWebsiteBuilder } from '@wepublish/website/builder';
import { useTranslation } from 'react-i18next';

/**
 * What a newsletter link whose token the api does not accept shows: the
 * reader can still choose their newsletters in the profile.
 */
export function NewsletterLinkBroken({
  profilePath = '/profile',
}: {
  profilePath?: string;
}) {
  const {
    elements: { H4, Paragraph, Link },
  } = useWebsiteBuilder();
  const { t } = useTranslation();

  return (
    <>
      <H4 component="h1">{t('newsletter.brokenLink.title')}</H4>
      <Paragraph>{t('newsletter.brokenLink.text')}</Paragraph>
      <Link href={profilePath}>{t('newsletter.brokenLink.manage')}</Link>
    </>
  );
}
