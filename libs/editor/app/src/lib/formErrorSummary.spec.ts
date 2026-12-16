import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const root = resolve(__dirname, '../../../../..');

const appDir = 'libs/editor/app/src';

const sourceDirs = [
  appDir,
  ...readdirSync(join(root, 'libs'))
    .filter(lib => lib !== 'form')
    .map(lib => `libs/${lib}/editor/src`),
];

const rendersForm = /<(?:editorForm\.Form|FormRoot|FormPage|FormDrawerPanel)\b/;
const rendersSummary =
  /<(?:FormErrorSummary|FormBody|FormPage|FormDrawerPanel)\b/;
const relativeImport = /from\s+['"](\.{1,2}\/[^'"]+)['"]/g;
const extensions = ['.tsx', '.ts', '/index.tsx', '/index.ts'];

type Read = (file: string) => string | undefined;

function importsOf(file: string, source: string, read: Read): string[] {
  return [...source.matchAll(relativeImport)].flatMap(([, path]) => {
    const base = join(dirname(file), path);
    const found = extensions
      .map(extension => `${base}${extension}`)
      .find(candidate => read(candidate) !== undefined);

    return found === undefined ? [] : [found];
  });
}

function reachesSummary(file: string, read: Read): boolean {
  const seen = new Set<string>();
  const queue = [file];

  while (queue.length > 0) {
    const next = queue.shift() as string;
    const source = read(next);

    if (seen.has(next) || source === undefined) {
      continue;
    }

    seen.add(next);

    if (rendersSummary.test(source)) {
      return true;
    }

    queue.push(...importsOf(next, source, read));
  }

  return false;
}

function checkForms(files: string[], read: Read) {
  const forms = files.filter(file => rendersForm.test(read(file) ?? ''));

  return {
    forms,
    withoutSummary: forms.filter(file => !reachesSummary(file, read)),
  };
}

function sourceFiles(): string[] {
  return sourceDirs
    .map(dir => join(root, dir))
    .filter(dir => existsSync(dir))
    .flatMap(dir =>
      (readdirSync(dir, { recursive: true }) as string[])
        .filter(
          file =>
            /\.tsx?$/.test(file) && !/\.(spec|test|stories)\.tsx?$/.test(file)
        )
        .map(file => join(dir, file))
    );
}

const readSource: Read = file =>
  existsSync(file) ? readFileSync(file, 'utf8') : undefined;

describe('FormErrorSummary', () => {
  it('scans the editor app sources', () => {
    expect(
      sourceFiles().filter(file => file.startsWith(join(root, appDir)))
    ).not.toEqual([]);
  });

  it('reports a form whose layout renders no summary, directly or through a local import', () => {
    const sources: Record<string, string> = {
      '/lib/a-view.tsx': `import { AForm } from './a-form';\n<editorForm.Form form={a}><AForm /></editorForm.Form>`,
      '/lib/a-form.tsx': `export const AForm = () => <><FormErrorSummary /><AutoFields /></>;`,
      '/lib/b-view.tsx': `import {\n  BForm,\n} from './b-form';\n<editorForm.Form form={b}><BForm /></editorForm.Form>`,
      '/lib/b-form.tsx': `export const BForm = () => <AutoFields />;`,
      '/lib/c-view.tsx': `<editorForm.Form form={c}><FormErrorSummary /></editorForm.Form>`,
      '/lib/d-list.tsx': `export const DList = () => <table />;`,
      '/lib/e-view.tsx': `<FormRoot controller={c}><Header /></FormRoot>`,
      '/lib/f-view.tsx': `<FormPage controller={c} />`,
      '/lib/g-view.tsx': `<FormDrawer><FormDrawerPanel controller={c} /></FormDrawer>`,
      '/lib/h-view.tsx': `<FormRoot controller={c}><FormBody /></FormRoot>`,
    };

    expect(checkForms(Object.keys(sources), file => sources[file])).toEqual({
      forms: [
        '/lib/a-view.tsx',
        '/lib/b-view.tsx',
        '/lib/c-view.tsx',
        '/lib/e-view.tsx',
        '/lib/f-view.tsx',
        '/lib/g-view.tsx',
        '/lib/h-view.tsx',
      ],
      withoutSummary: ['/lib/b-view.tsx', '/lib/e-view.tsx'],
    });
  });

  it('is rendered by every editor form, since errors off screen have nowhere else to go', () => {
    const { forms, withoutSummary } = checkForms(sourceFiles(), readSource);
    const relativeTo = (files: string[]) =>
      files.map(file => relative(root, file)).sort();

    expect(relativeTo(forms)).toEqual(
      expect.arrayContaining([
        'libs/editor/app/src/lib/routes/authors/authorDrawer.tsx',
        'libs/editor/app/src/lib/routes/events/eventCreateView.tsx',
        'libs/editor/app/src/lib/routes/events/eventEditView.tsx',
        'libs/editor/app/src/lib/routes/navigations/navigationDrawer.tsx',
        'libs/editor/app/src/lib/routes/paywall/paywallCreateView.tsx',
        'libs/editor/app/src/lib/routes/paywall/paywallEditView.tsx',
        'libs/editor/app/src/lib/routes/tags/tagCreateView.tsx',
        'libs/editor/app/src/lib/routes/tags/tagEditView.tsx',
        'libs/editor/app/src/lib/routes/users/userCreateView.tsx',
        'libs/editor/app/src/lib/routes/users/userEditView.tsx',
        'libs/editor/app/src/lib/routes/website-settings/website-ads.tsx',
        'libs/editor/app/src/lib/routes/website-settings/website-analytics.tsx',
        'libs/editor/app/src/lib/routes/website-settings/website-fonts.tsx',
        'libs/editor/app/src/lib/routes/website-settings/website-theme.tsx',
        'libs/banner/editor/src/lib/create-banner-form.tsx',
        'libs/banner/editor/src/lib/edit-banner-form.tsx',
        'libs/consent/editor/src/lib/consent-create-view.tsx',
        'libs/consent/editor/src/lib/consent-edit-view.tsx',
        'libs/consent/editor/src/lib/user-consent-create-view.tsx',
        'libs/consent/editor/src/lib/user-consent-edit-view.tsx',
        'libs/settings/editor/src/lib/settings-page.tsx',
      ])
    );
    expect(relativeTo(withoutSummary)).toEqual([]);
  });
});
