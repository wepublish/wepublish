const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

const TEXT_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '\u00a0': '&nbsp;',
};

const ATTRIBUTE_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '"': '&quot;',
  '\u00a0': '&nbsp;',
};

const normaliseStyle = (css: string) =>
  css
    .split(';')
    .map(declaration => declaration.trim())
    .filter(Boolean)
    .map(declaration => {
      const colon = declaration.indexOf(':');
      const property = declaration.slice(0, colon).trim().toLowerCase();

      return `${property}: ${declaration.slice(colon + 1).trim()};`;
    })
    .join(' ');

class HtmlText {
  constructor(private readonly text: string) {}

  toString() {
    return this.text.replace(/[&<>\u00a0]/g, char => TEXT_ENTITIES[char]);
  }
}

class HtmlFragment {
  private readonly children: Array<HtmlText | HtmlElement> = [];

  appendChild<Child extends HtmlText | HtmlElement>(child: Child) {
    this.children.push(child);

    return child;
  }

  toString(): string {
    return this.children.join('');
  }
}

class HtmlElement extends HtmlFragment {
  private readonly attributes: string[] = [];

  constructor(private readonly tagName: string) {
    super();
  }

  setAttribute(name: string, value: unknown) {
    const text =
      name === 'style' ? normaliseStyle(String(value)) : String(value);
    const escaped = text.replace(
      /[&"\u00a0]/g,
      char => ATTRIBUTE_ENTITIES[char]
    );

    this.attributes.push(` ${name}="${escaped}"`);
  }

  override toString() {
    const open = `<${this.tagName}${this.attributes.join('')}>`;

    return VOID_ELEMENTS.has(this.tagName) ? open : (
        `${open}${super.toString()}</${this.tagName}>`
      );
  }
}

export const htmlStringDocument = {
  createElement: (tagName: string) => new HtmlElement(tagName),
  createTextNode: (text: string) => new HtmlText(text),
  createDocumentFragment: () => new HtmlFragment(),
};
