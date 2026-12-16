const EDITOR_PATH = /^\/editor(\/|$)/;

// Root-level files only, not every dot: `/login/jwt/<jwt>` has dots and is the editor's.
const NOT_THE_EDITOR =
  /^\/(api|_serverFn|_build|assets)(\/|$)|^\/[^/]+\.[^/]+$/;

const parse = (href: string | undefined) => {
  try {
    return href ? new URL(href) : undefined;
  } catch {
    return undefined;
  }
};

export const isEditorPath = (pathname: string) => EDITOR_PATH.test(pathname);

// The old editor-<app>.<tdl> hosts stay editor hosts whatever EDITOR_URL says.
const OLD_EDITOR_HOST = /^editor[.-]/;

// No WEBSITE_URL here, so the server and the browser (which only sees PUBLIC_ENV) always agree.
export const isEditorHost = ({ host }: URL) => {
  const editorUrl = parse(process.env.EDITOR_URL);

  return (
    OLD_EDITOR_HOST.test(host) ||
    (editorUrl?.pathname === '/' && editorUrl.host === host)
  );
};

export const isEditorRequest = ({ url }: Request) => {
  const parsed = new URL(url);

  return isEditorHost(parsed) || isEditorPath(parsed.pathname);
};

type RewriteContext = { url: URL };

export const editorRewrite = {
  input: ({ url }: RewriteContext) => {
    if (
      isEditorHost(url) &&
      !isEditorPath(url.pathname) &&
      !NOT_THE_EDITOR.test(url.pathname)
    ) {
      url.pathname = `/editor${url.pathname === '/' ? '' : url.pathname}`;
    }

    return url;
  },
  output: ({ url }: RewriteContext) => {
    if (isEditorHost(url) && isEditorPath(url.pathname)) {
      url.pathname = url.pathname.slice('/editor'.length) || '/';
    }

    return url;
  },
};
