import { Lexer, Source, TokenKind } from 'graphql';

const WHOLE =
  /^(?:article|page|event|author|tag|image|comment):([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|c[a-z0-9]{24})$/;

export const withPlainIds = <T>(value: T): T => {
  if (typeof value === 'string') {
    return value.replace(WHOLE, '$1') as T;
  }

  if (Array.isArray(value)) {
    return value.map(withPlainIds) as T;
  }

  return value && typeof value === 'object' ?
      (Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [key, withPlainIds(entry)])
      ) as T)
    : value;
};

export const withPlainIdsInDocument = (source: string) => {
  const lexer = new Lexer(new Source(source));
  let plain = '';
  let from = 0;

  try {
    for (
      let token = lexer.advance();
      token.kind !== TokenKind.EOF;
      token = lexer.advance()
    ) {
      const id =
        token.kind === TokenKind.STRING ?
          WHOLE.exec(token.value ?? '')?.[1]
        : undefined;

      if (id) {
        plain += `${source.slice(from, token.start)}"${id}"`;
        from = token.end;
      }
    }
  } catch {
    return source;
  }

  return plain + source.slice(from);
};
