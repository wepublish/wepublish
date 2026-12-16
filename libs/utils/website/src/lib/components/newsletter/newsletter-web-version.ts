const BASE_TARGET = '<base target="_blank">';
const HEAD = /<head(\s[^>]*)?>/i;
const HTML = /<html(\s[^>]*)?>/i;

/**
 * The web version of an issue is a whole HTML document shown in a sandboxed
 * frame that may not navigate the page around it. `<base target="_blank">`
 * as the first element of its head opens every link in a new tab instead;
 * the first base target of a document is the one that counts.
 */
export const withLinksInNewTabs = (html: string) => {
  if (HEAD.test(html)) {
    return html.replace(HEAD, head => `${head}${BASE_TARGET}`);
  }

  if (HTML.test(html)) {
    return html.replace(HTML, tag => `${tag}<head>${BASE_TARGET}</head>`);
  }

  return `${BASE_TARGET}${html}`;
};
