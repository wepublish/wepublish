/**
 * Which merge tags of an issue a send over SMTP could not fill, phrased for the
 * editor (§6.2). Every message refuses the send, like
 * `missingRequiredFooterTags` refuses a Mailchimp publish; for a Mailchimp
 * campaign the report shows them as what to change before moving it.
 *
 * Syntax errors never get here: `compileMerge` throws them.
 */
import { MergeTagUse, MergeTemplate, mergeTagsOf } from './merge-engine';
import { SMTP_SYSTEM_TAGS } from './merge-system';
import { listMergeId } from './merge-tags';

export interface MergeValidationInput {
  html: MergeTemplate;
  text?: MergeTemplate;
  subject?: MergeTemplate;
  /** The merge-field definitions' tags. */
  fields: string[];
  /** Every list, with the Mailchimp group an `INTERESTED` condition names. */
  lists?: {
    id: string;
    interest?: { category: string; group: string } | null;
  }[];
  /** Whether the sender has a phone number, for `LIST:PHONE`. */
  sender?: { phone: boolean };
  /** Whether the campaign's list has a description, for `LIST:DESCRIPTION`. */
  list?: { description: boolean };
  /** A compiled snapshot, where the compiler's own `WEP:` tags belong. */
  internal?: boolean;
}

export function validateMerge(input: MergeValidationInput): string[] {
  const fields = new Set(input.fields);
  const lists = new Set((input.lists ?? []).map(list => listMergeId(list.id)));
  const groups = new Set(
    (input.lists ?? [])
      .filter(list => list.interest)
      .map(list => `${list.interest?.category}:${list.interest?.group}`)
  );
  const messages: string[] = [];

  const system = (name: string, raw: string, asCondition: boolean) => {
    const rule = SMTP_SYSTEM_TAGS[name];

    if (!rule) {
      return `Unbekannter Merge-Tag «${raw}»`;
    }

    if (rule === 'condition') {
      return asCondition ? undefined : `«${raw}» ist nur als Bedingung erlaubt`;
    }

    if (rule === 'refused') {
      return `«${raw}» gibt es beim Versand über SMTP nicht`;
    }

    if (rule === 'needsPhone' && !input.sender?.phone) {
      return `«${raw}» ist leer: beim Absender ist keine Telefonnummer hinterlegt`;
    }

    if (rule === 'needsDescription' && !input.list?.description) {
      return `«${raw}» ist leer: die Liste hat keine Beschreibung`;
    }

    return undefined;
  };

  const check = ({ tag, context, raw }: MergeTagUse): string | undefined => {
    switch (tag.kind) {
      case 'value':
        return fields.has(tag.name) ? undefined : system(tag.name, raw, false);
      case 'condition':
        return fields.has(tag.name) ? undefined : system(tag.name, raw, true);
      case 'html': {
        const unknown = system(`HTML:${tag.name}`, raw, false);

        if (unknown) {
          return unknown;
        }

        if (context === 'htmlAttribute' || context === 'htmlHref') {
          return `«${raw}» ist in einem HTML-Attribut nicht erlaubt`;
        }

        return context === 'subject' ?
            `«${raw}» ist im Betreff nicht erlaubt`
          : undefined;
      }
      case 'interested':
        return groups.has(`${tag.category}:${tag.group}`) ? undefined : (
            `Keine Liste gehört zur Mailchimp-Gruppe «${tag.category}: ${tag.group}»`
          );
      case 'inList':
        return lists.has(tag.listId) ? undefined : (
            `Die Liste in «${raw}» gibt es nicht`
          );
      case 'link':
      case 'open':
      case 'honeypot':
        return input.internal ? undefined : (
            `«${raw}» ist ein interner Merge-Tag`
          );
    }
  };

  const templates = [input.html, input.text, input.subject].filter(
    (template): template is MergeTemplate => !!template
  );
  const uses = templates.flatMap(mergeTagsOf);

  for (const use of uses) {
    const message = check(use);

    if (message && !messages.includes(message)) {
      messages.push(message);
    }
  }

  const unsubscribes = mergeTagsOf(input.html).some(
    ({ tag }) => tag.kind === 'value' && tag.name === 'UNSUB'
  );

  if (!unsubscribes) {
    messages.push('Es fehlt ein Abmeldelink (*|UNSUB|*)');
  }

  return messages;
}
