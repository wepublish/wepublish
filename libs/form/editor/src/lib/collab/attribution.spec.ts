import * as Y from 'yjs';
import {
  CHANGED_BY,
  coEditorsOf,
  CONTRIBUTORS,
  createChangeStore,
  forgetChanges,
  trackChanges,
} from './attribution';
import { SHARED } from './seed';

const ADA = { id: 'ada', name: 'Ada Lovelace' };

const setup = () => {
  const doc = new Y.Doc();
  const stop = trackChanges(doc, ADA);
  const changedBy = doc.getMap<string>(CHANGED_BY);
  const contributors = doc.getMap<string>(CONTRIBUTORS);

  return { doc, stop, changedBy, contributors };
};

const fromElsewhere = (doc: Y.Doc, change: (other: Y.Doc) => void) => {
  const other = new Y.Doc();
  Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
  const before = Y.encodeStateVector(other);
  change(other);
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(other, before));
};

describe('trackChanges', () => {
  it('notes who changed a field and that they edited along', () => {
    const { doc, changedBy, contributors } = setup();

    doc.getMap('draft').set('title', '"Hello"');

    expect(changedBy.toJSON()).toEqual({ title: 'ada' });
    expect(contributors.toJSON()).toEqual({ ada: 'Ada Lovelace' });
  });

  it('notes a change inside a shared text or rich text under its path', () => {
    const { doc, changedBy } = setup();
    fromElsewhere(doc, other => {
      const shared = other.getMap(SHARED);
      shared.set('body', new Y.Text('Hello'));
      const lead = new Y.XmlFragment();
      shared.set('lead', lead);
      const paragraph = new Y.XmlElement('paragraph');
      lead.insert(0, [paragraph]);
      paragraph.insert(0, [new Y.XmlText('Hi')]);
    });
    const shared = doc.getMap<Y.Text | Y.XmlFragment>(SHARED);

    expect(changedBy.size).toBe(0);

    (shared.get('body') as Y.Text).insert(5, ' world');
    (
      ((shared.get('lead') as Y.XmlFragment).get(0) as Y.XmlElement).get(
        0
      ) as Y.XmlText
    ).insert(2, '!');

    expect(changedBy.toJSON()).toEqual({ body: 'ada', lead: 'ada' });
  });

  it('leaves changes by others and removed drafts to whoever made them', () => {
    const { doc, changedBy, contributors } = setup();
    const draft = doc.getMap('draft');

    fromElsewhere(doc, other => {
      other.getMap('draft').set('title', '"Theirs"');
      other.getMap(CHANGED_BY).set('title', 'bob');
      other.getMap(CONTRIBUTORS).set('bob', 'Bob');
    });
    draft.delete('title');

    expect(changedBy.toJSON()).toEqual({ title: 'bob' });
    expect(contributors.toJSON()).toEqual({ bob: 'Bob' });
  });

  it('takes a field over from whoever changed it before', () => {
    const { doc, changedBy } = setup();
    fromElsewhere(doc, other => other.getMap(CHANGED_BY).set('title', 'bob'));

    doc.getMap('draft').set('title', '"Mine"');

    expect(changedBy.get('title')).toBe('ada');
  });

  it('writes a person down once while they keep typing', () => {
    const { doc, changedBy } = setup();
    const text = doc.getMap(SHARED).set('body', new Y.Text());
    const writes = vi.fn();
    changedBy.observe(writes);

    for (const letter of 'Hello') {
      text.insert(text.length, letter);
    }

    expect(writes).toHaveBeenCalledTimes(1);
  });

  it('stops when told', () => {
    const { doc, stop, changedBy } = setup();

    stop();
    doc.getMap('draft').set('title', '"Hello"');

    expect(changedBy.size).toBe(0);
  });
});

describe('coEditorsOf', () => {
  it('names everyone but oneself who changed something since the last save', () => {
    const { doc } = setup();
    fromElsewhere(doc, other => {
      other.getMap(CONTRIBUTORS).set('bob', 'Bob');
      other.getMap(CONTRIBUTORS).set('cy', 'Cy');
    });
    doc.getMap('draft').set('title', '"Hello"');

    expect(coEditorsOf(doc, 'ada').sort()).toEqual(['bob', 'cy']);
  });

  it('forgets every change once saved', () => {
    const { doc, changedBy } = setup();
    doc.getMap('draft').set('title', '"Hello"');

    doc.transact(() => forgetChanges(doc));

    expect(changedBy.size).toBe(0);
    expect(coEditorsOf(doc, undefined)).toEqual([]);
  });
});

describe('createChangeStore', () => {
  it('hands out one snapshot until something changes', () => {
    const { doc } = setup();
    const store = createChangeStore(doc);
    const listener = vi.fn();
    store.subscribe(listener);
    const first = store.snapshot();

    expect(store.snapshot()).toBe(first);

    doc.getMap('draft').set('title', '"Hello"');

    expect(listener).toHaveBeenCalled();
    expect(store.snapshot()).not.toBe(first);
    expect(store.snapshot().changedBy.get('title')).toBe('ada');
    expect(store.snapshot().names.get('ada')).toBe('Ada Lovelace');
  });
});
