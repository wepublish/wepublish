import styled from '@emotion/styled';
import {
  ContentWrapper,
  PreviewStatusBanner,
  ContentUnavailable,
} from '@wepublish/content/website';
import {
  BuilderPageProps,
  useWebsiteBuilder,
} from '@wepublish/website/builder';

export const PageWrapper = styled(ContentWrapper)``;

export function Page({
  className,
  data,
  loading,
  error,
  children,
}: BuilderPageProps) {
  const {
    PageSEO,
    blocks: { Blocks },
  } = useWebsiteBuilder();

  return (
    <>
      {data?.page && <PageSEO page={data.page} />}

      <PageWrapper className={className}>
        {!data?.page && !loading && !children && <ContentUnavailable />}
        {data?.page && <PreviewStatusBanner />}

        {data?.page && (
          <Blocks
            key={data.page.id}
            blocks={data.page.latest.blocks ?? []}
            type="Page"
          />
        )}

        {children}
      </PageWrapper>
    </>
  );
}
