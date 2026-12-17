import { parse } from 'graphql';
import { ToolContext } from './content-tool';

type Answer = unknown | ((variables: Record<string, unknown>) => unknown);

const nameOf = (document: string) => {
  const [operation] = parse(document).definitions;

  return (
    ('name' in operation && operation.name && 'value' in operation.name ?
      operation.name.value
    : undefined) ?? ''
  );
};

export const fakeContext = (
  answers: Record<string, Answer>,
  {
    permissions = [],
    ...overrides
  }: Partial<ToolContext> & { permissions?: string[] } = {}
) => {
  const asked: { name: string; variables: Record<string, unknown> }[] = [];
  const answer = async (
    document: string,
    variables: Record<string, unknown> = {}
  ) => {
    const name = nameOf(document);
    asked.push({ name, variables });

    if (!(name in answers)) {
      throw new Error(`Nobody expected ${name}`);
    }

    const found = answers[name];

    return {
      data: typeof found === 'function' ? found(variables) : found,
      errors: [],
    };
  };

  return {
    asked,
    ask: answer as ToolContext['ask'],
    change: answer as ToolContext['change'],
    can: ({ id }: { id: string }) => permissions.includes(id),
    mayWrite: false,
    editorURL: 'https://editor.example.ch',
    websiteURL: 'https://example.ch',
    now: new Date('2026-12-17T12:00:00Z'),
    timeZone: 'Europe/Zurich',
    maxBytes: 40_000,
    ...overrides,
  };
};
