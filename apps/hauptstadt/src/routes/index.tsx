import { createFileRoute } from '@tanstack/react-router';
import { ContentWidthProvider } from '@wepublish/content/website';
import { PageContainer } from '@wepublish/page/website';
import { homePageRoute } from '@wepublish/utils/website/tanstack';
import { Link, LinkContext } from '@wepublish/website/builder';

export const Route = createFileRoute('/')({
  ...homePageRoute(),
  component: Index,
});

function Index() {
  return (
    <LinkContext.Provider value={{ prefetch: true }}>
      <ContentWidthProvider fullWidth>
        <PageContainer slug={''} />

        <Link
          href="/a?page=2"
          css={{ justifySelf: 'center', fontWeight: 400 }}
        >
          Ältere Hauptstadt-Artikel
        </Link>
      </ContentWidthProvider>
    </LinkContext.Provider>
  );
}
