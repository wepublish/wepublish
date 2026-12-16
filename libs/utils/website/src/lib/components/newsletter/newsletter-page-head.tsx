import { useWebsiteBuilder } from '@wepublish/website/builder';

/**
 * The newsletter pages carry a reader's token in their address: no search
 * engine may list them, and nothing they load may pass the address on.
 */
export function NewsletterPageHead() {
  const { Head } = useWebsiteBuilder();

  return (
    <Head>
      <meta
        key="robots"
        name="robots"
        content="noindex"
      />
      <meta
        key="referrer"
        name="referrer"
        content="no-referrer"
      />
    </Head>
  );
}
