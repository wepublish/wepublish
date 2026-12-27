import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';

import {
  type BlockTextMatch,
  findBlock,
  locateBlockText,
  readBlockText,
  replaceBlockText,
} from './blockText';

const editors: Editor[] = [];

const block = (key: string, html = '') => {
  const element = document.createElement('div');
  element.dataset['blockKey'] = key;
  element.innerHTML = html;
  document.body.append(element);

  return element;
};

const textBlock = (key: string, value: string) => {
  const element = block(key, '<textarea></textarea>');
  const field = element.querySelector('textarea') as HTMLTextAreaElement;
  field.value = value;

  return field;
};

const richTextBlock = (key: string, content: string, editable = true) => {
  const editor = new Editor({
    element: block(key),
    extensions: [StarterKit],
    content,
    editable,
  });
  editors.push(editor);

  return editor;
};

const textOf = (match: BlockTextMatch) =>
  match.kind === 'field' ?
    match.field.value.slice(match.start, match.end)
  : match.ranges.map(range => range.toString()).join('');

const keyOf = (match: BlockTextMatch) => match.block.dataset['blockKey'];

afterEach(() => {
  editors.splice(0).forEach(editor => editor.destroy());
  document.body.innerHTML = '';
});

describe('locateBlockText', () => {
  it('finds a quote in a text field of a block', () => {
    const field = textBlock('title', 'Die Stadt Bern macht Ernst');

    const [match, ...more] = locateBlockText('macht Ernst');

    expect(more).toHaveLength(0);
    expect(match).toMatchObject({
      kind: 'field',
      field,
      start: 15,
      end: 26,
      text: 'macht Ernst',
      exact: true,
    });
    expect(keyOf(match)).toBe('title');
  });

  it('finds a quote that runs through formatted rich text', () => {
    richTextBlock(
      'body',
      '<p>Die Stadt <strong>kürzt</strong> die Zahlung an Publibike.</p>'
    );

    const [match] = locateBlockText('Stadt kürzt die Zahlung');

    expect(match.kind).toBe('content');
    expect(match.exact).toBe(true);
    expect(match.text).toBe('Stadt kürzt die Zahlung');
    expect(textOf(match)).toBe('Stadt kürzt die Zahlung');
    expect(match.kind === 'content' && match.ranges).toHaveLength(3);
  });

  it('reads past typographic differences between the quote and the text', () => {
    textBlock('lead', 'Sie sagt: «Das ist – so\u00a0gesehen – ein Erfolg» …');

    const [match] = locateBlockText('"Das ist - so gesehen  - ein Erfolg" ...');

    expect(match.exact).toBe(true);
    expect(match.text).toBe('«Das ist – so\u00a0gesehen – ein Erfolg» …');
  });

  it('finds a quote in other capitals, but not as an exact match', () => {
    textBlock('lead', 'Der Gemeinderat hat entschieden.');

    const [match] = locateBlockText('der gemeinderat');

    expect(match.text).toBe('Der Gemeinderat');
    expect(match.exact).toBe(false);
  });

  it('goes by the longest part of a quote that was shortened', () => {
    richTextBlock(
      'body',
      '<p>Die Stadt kürzt nach langem Ringen im Parlament die Zahlung an Publibike.</p>'
    );

    const [match] = locateBlockText('Die Stadt [...] die Zahlung an Publibike');

    expect(match.text).toBe('die Zahlung an Publibike');
    expect(match.exact).toBe(false);
  });

  it('finds a quote the reviewer put in quotation marks of its own', () => {
    textBlock('title', 'Die Stadt macht Ernst');

    const [match] = locateBlockText('«macht Ernst»');

    expect(match.text).toBe('macht Ernst');
    expect(match.exact).toBe(false);
  });

  it('finds every place in every block, in the order of the text', () => {
    textBlock('title', 'Bern und Publibike');
    richTextBlock(
      'body',
      '<p>Publibike bleibt.</p><p>Auch Publibike spart.</p>'
    );

    const matches = locateBlockText('Publibike');

    expect(matches.map(keyOf)).toEqual(['title', 'body', 'body']);
    expect(matches.every(({ exact }) => exact)).toBe(true);
  });

  it('looks in one block only when told which', () => {
    textBlock('title', 'Bern und Publibike');
    richTextBlock('body', '<p>Publibike bleibt.</p>');

    expect(
      locateBlockText('Publibike', { blockKey: 'body' }).map(keyOf)
    ).toEqual(['body']);
    expect(locateBlockText('Publibike', { blockKey: 'gone' })).toEqual([]);
  });

  it('finds a quote that runs over two paragraphs, but not as an exact match', () => {
    richTextBlock('body', '<p>Der erste Satz.</p><p>Der zweite Satz.</p>');

    const [match] = locateBlockText('Satz. Der zweite');

    expect(textOf(match)).toBe('Satz.Der zweite');
    expect(match.exact).toBe(false);
  });

  it('ignores text outside of blocks, hidden twins of a field and too short quotes', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<textarea id="outside"></textarea>'
    );
    (document.getElementById('outside') as HTMLTextAreaElement).value =
      'Publibike';

    const element = block(
      'lead',
      '<textarea></textarea><textarea aria-hidden="true"></textarea>'
    );
    element
      .querySelectorAll('textarea')
      .forEach(field => (field.value = 'Publibike spart'));

    expect(locateBlockText('Publibike')).toHaveLength(1);
    expect(locateBlockText('P')).toEqual([]);
    expect(locateBlockText('   ')).toEqual([]);
  });

  it('finds a block by its key', () => {
    const element = block('a"b');

    expect(findBlock('a"b')).toBe(element);
    expect(findBlock('other')).toBeNull();
  });
});

describe('replaceBlockText', () => {
  it('replaces the place in a text field as if it had been typed, and takes it back', () => {
    const field = textBlock('title', 'Die Stadt geht zurük.');
    const typed = vi.fn<(value: string) => void>();
    field.addEventListener('input', () => typed(field.value));

    const [match] = locateBlockText('zurük');
    const replaced = replaceBlockText(match, 'zurück');

    expect(field.value).toBe('Die Stadt geht zurück.');
    expect(typed).toHaveBeenLastCalledWith('Die Stadt geht zurück.');
    expect(replaced?.undo()).toBe(true);
    expect(field.value).toBe('Die Stadt geht zurük.');
    expect(typed).toHaveBeenLastCalledWith('Die Stadt geht zurük.');
  });

  it('leaves a field alone that cannot be edited', () => {
    const field = textBlock('title', 'Die Stadt geht zurük.');
    field.disabled = true;

    const [match] = locateBlockText('zurük');

    expect(replaceBlockText(match, 'zurück')).toBeNull();
    expect(field.value).toBe('Die Stadt geht zurük.');
  });

  it('does not take back a replacement that was edited since', () => {
    const field = textBlock('title', 'Die Stadt geht zurük.');
    const [match] = locateBlockText('zurük');
    const replaced = replaceBlockText(match, 'zurück');

    field.value = 'Die Stadt kehrt um.';

    expect(replaced?.undo()).toBe(false);
    expect(field.value).toBe('Die Stadt kehrt um.');
  });

  it('replaces the place in rich text, keeps the formatting, and takes it back', () => {
    const editor = richTextBlock(
      'body',
      '<p>Die Stadt <strong>geht zurük</strong> nach Bern.</p>'
    );
    const updated = vi.fn();
    editor.on('update', updated);

    const [match] = locateBlockText('zurük');
    const replaced = replaceBlockText(match, 'zurück');

    expect(editor.getHTML()).toBe(
      '<p>Die Stadt <strong>geht zurück</strong> nach Bern.</p>'
    );
    expect(updated).toHaveBeenCalledTimes(1);
    expect(replaced?.undo()).toBe(true);
    expect(editor.getHTML()).toBe(
      '<p>Die Stadt <strong>geht zurük</strong> nach Bern.</p>'
    );
  });

  it('leaves rich text alone that cannot be edited', () => {
    const editor = richTextBlock('body', '<p>Die Stadt geht zurük.</p>', false);
    const [match] = locateBlockText('zurük');

    expect(match.text).toBe('zurük');
    expect(replaceBlockText(match, 'zurück')).toBeNull();
    expect(editor.getHTML()).toBe('<p>Die Stadt geht zurük.</p>');
  });

  it('changes only the words that differ, so links around them survive the change and the undo', () => {
    const before =
      '<p>Die Velos sind <strong>oft</strong> an <em>ihre Grenze</em> gekommen, sagt die <strong>Stadt</strong>.</p>';
    const editor = richTextBlock('body', before);
    const [match] = locateBlockText(
      'Die Velos sind oft an ihre Grenze gekommen, sagt die Stadt.'
    );
    const replaced = replaceBlockText(
      match,
      'Die Mietvelos sind häufig an ihre Grenze gekommen, erklärt die Stadt Bern.'
    );

    expect(editor.getHTML()).toBe(
      '<p>Die Mietvelos sind <strong>häufig</strong> an <em>ihre Grenze</em> gekommen, erklärt die <strong>Stadt Bern</strong>.</p>'
    );
    expect(replaced?.undo()).toBe(true);
    expect(editor.getHTML()).toBe(before);
  });

  it('brings formatting back that a change took away', () => {
    const before = '<p>Das ist <strong>sehr</strong> gut.</p>';
    const editor = richTextBlock('body', before);
    const [match] = locateBlockText('Das ist sehr gut.');
    const replaced = replaceBlockText(match, 'Das ist gut.');

    expect(editor.getHTML()).toBe('<p>Das ist gut.</p>');
    expect(replaced?.undo()).toBe(true);
    expect(editor.getHTML()).toBe(before);
  });

  it('takes a deletion back in both kinds of text', () => {
    const field = textBlock('title', 'Die Stadt geht sehr weit.');
    const editor = richTextBlock('body', '<p>Der Weg ist ganz lang.</p>');
    const [inField] = locateBlockText('sehr');
    const [inContent] = locateBlockText('ganz');
    const replaced = [
      replaceBlockText(inField, ''),
      replaceBlockText(inContent, ''),
    ];

    expect(field.value).toBe('Die Stadt geht  weit.');
    expect(editor.getHTML()).toBe('<p>Der Weg ist  lang.</p>');
    expect(replaced.map(each => each?.undo())).toEqual([true, true]);
    expect(field.value).toBe('Die Stadt geht sehr weit.');
    expect(editor.getHTML()).toBe('<p>Der Weg ist ganz lang.</p>');
  });

  it('puts nothing back into the middle of what was written since a deletion', () => {
    const field = textBlock('title', 'Die Stadt geht sehr weit.');
    const editor = richTextBlock('body', '<p>Der Weg ist ganz lang.</p>');
    const [inField] = locateBlockText('sehr');
    const [inContent] = locateBlockText('ganz');
    const replaced = [
      replaceBlockText(inField, ''),
      replaceBlockText(inContent, ''),
    ];

    field.value = 'Heute geht die ganze Stadt weit.';
    editor.commands.setContent('<p>Heute ist der ganze Weg lang.</p>');

    expect(replaced.map(each => each?.undo())).toEqual([false, false]);
    expect(field.value).toBe('Heute geht die ganze Stadt weit.');
    expect(editor.getHTML()).toBe('<p>Heute ist der ganze Weg lang.</p>');
  });

  it('takes nothing back in a block that is gone', () => {
    const field = textBlock('title', 'Die Stadt geht zurük.');
    const [match] = locateBlockText('zurük');
    const replaced = replaceBlockText(match, 'zurück');

    field.closest('[data-block-key]')?.remove();

    expect(replaced?.undo()).toBe(false);
  });
});

describe('readBlockText', () => {
  it('reads what an author wrote in a block, paragraph by paragraph', () => {
    textBlock('title', 'Bern spart');
    richTextBlock('body', '<p>Eins <strong>zwei</strong>.</p><p>Drei.</p>');

    expect(readBlockText('title')).toBe('Bern spart');
    expect(readBlockText('body')).toBe('Eins zwei.\nDrei.');
  });

  it('leaves out addresses, hidden twins and blocks that are not there', () => {
    const element = block(
      'image',
      '<textarea></textarea><textarea aria-hidden="true"></textarea><input type="text">'
    );
    const [caption, twin] = element.querySelectorAll('textarea');
    caption.value = 'Ein Velo.';
    twin.value = 'Ein Velo.';
    (element.querySelector('input') as HTMLInputElement).value =
      'https://example.com/velo';

    expect(readBlockText('image')).toBe('Ein Velo.');
    expect(readBlockText('nope')).toBe('');
  });
});
