import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(__dirname, '../../../../..');

const appDir = 'libs/editor/app/src';

const sourceDirs = [
  appDir,
  ...readdirSync(join(root, 'libs'))
    .filter(lib => lib !== 'form')
    .map(lib => `libs/${lib}/editor/src`),
];

const viewApi = new Set([
  'formView',
  'useCreateForm',
  'useEditForm',
  'useSingletonForm',
  'FormPage',
  'FormDrawerPanel',
  'FormRoot',
  'editorForm',
]);

const viewModule = /^\.\.?\/[\w./-]*\.view$/;

const bannedImports: Readonly<Record<string, ReadonlySet<string>>> = {
  '@mui/material': new Set([
    'Card',
    'CardContent',
    'CardHeader',
    'Grid',
    'Paper',
  ]),
  '@wepublish/ui/editor': new Set(['SingleViewTitle', 'ListViewHeader']),
};

const namedImports =
  /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;

const defaultImports =
  /import\s+(\w+)\s*(?:,\s*\{[^}]*\})?\s*from\s*['"]([^'"]+)['"]/g;

const muiDeepImport = /^@mui\/material\/(\w+)$/;

type Import = { name: string; from: string };

const normalised = ({ name, from }: Import & { index: number }): Import =>
  muiDeepImport.test(from) ? { name, from: '@mui/material' } : { name, from };

function importsOf(source: string): Import[] {
  const named = [...source.matchAll(namedImports)].flatMap(
    ({ 1: names, 2: from, index }) =>
      names
        .split(',')
        .map(
          name =>
            name
              .trim()
              .replace(/^type\s+/, '')
              .split(/\s+as\s+/)[0]
        )
        .filter(name => name !== '')
        .map(name => ({ name, from, index }))
  );
  const defaults = [...source.matchAll(defaultImports)].map(
    ({ 1: name, 2: from, index }) => ({
      name: muiDeepImport.exec(from)?.[1] ?? name,
      from,
      index,
    })
  );

  return [...named, ...defaults]
    .sort((a, b) => a.index - b.index)
    .map(normalised);
}

const usesFormViews = (imports: Import[]) =>
  imports.some(
    ({ name, from }) =>
      (from === '@wepublish/form/editor' && viewApi.has(name)) ||
      (viewModule.test(from) && /View$/.test(name))
  );

function layoutViolations(source: string): string[] {
  const imports = importsOf(source);

  if (!usesFormViews(imports)) {
    return [];
  }

  return imports
    .filter(({ name, from }) => bannedImports[from]?.has(name))
    .map(({ name, from }) => `${name} from ${from}`);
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

const checkedFiles = () =>
  sourceFiles().filter(file =>
    usesFormViews(importsOf(readFileSync(file, 'utf8')))
  );

describe('form view layout', () => {
  it('scans the editor app sources', () => {
    expect(
      sourceFiles().filter(file => file.startsWith(join(root, appDir)))
    ).not.toEqual([]);
  });

  it('reports cards, grids and legacy headers in files that use form views', () => {
    const view = `import { Card, CardContent, Stack } from '@mui/material';
import { FormPage, useEditForm } from '@wepublish/form/editor';
import { SingleViewTitle, type ListViewHeader as Header } from '@wepublish/ui/editor';
`;
    const legacy = `import { Card, Grid } from '@mui/material';
import { SingleViewTitle } from '@wepublish/ui/editor';
`;
    const clean = `import { Alert } from '@mui/material';
import {
  formView,
  uniqueConstraint,
} from '@wepublish/form/editor';
import { FormFields } from '@wepublish/ui/editor';
`;

    expect(layoutViolations(view)).toEqual([
      'Card from @mui/material',
      'CardContent from @mui/material',
      'SingleViewTitle from @wepublish/ui/editor',
      'ListViewHeader from @wepublish/ui/editor',
    ]);
    expect(layoutViolations(legacy)).toEqual([]);
    expect(layoutViolations(clean)).toEqual([]);
  });

  it('also checks item layouts and deep imports next to form views', () => {
    const itemLayout = `import Card from '@mui/material/Card';
import { Grid } from '@mui/material/Grid';
import { editorForm } from '@wepublish/form/editor';
`;
    const sectionComponent = `import { Paper } from '@mui/material';
import { demoView } from './demo.view';
`;

    expect(layoutViolations(itemLayout)).toEqual([
      'Card from @mui/material',
      'Grid from @mui/material',
    ]);
    expect(layoutViolations(sectionComponent)).toEqual([
      'Paper from @mui/material',
    ]);
  });

  it('scans the migrated forms and their item layouts', () => {
    expect(checkedFiles().map(file => relative(root, file))).toEqual(
      expect.arrayContaining([
        'libs/editor/app/src/lib/routes/authors/authorDrawer.tsx',
        'libs/editor/app/src/lib/routes/events/eventCreateView.tsx',
        'libs/editor/app/src/lib/routes/events/eventEditView.tsx',
        'libs/editor/app/src/lib/routes/integrations/paymentIntegrationForm.tsx',
        'libs/editor/app/src/lib/routes/navigations/navigationDrawer.tsx',
        'libs/editor/app/src/lib/routes/paywall/bypassTokenRow.tsx',
        'libs/editor/app/src/lib/routes/paywall/paywallCreateView.tsx',
        'libs/editor/app/src/lib/routes/paywall/paywallEditView.tsx',
        'libs/editor/app/src/lib/routes/tags/tagCreateView.tsx',
        'libs/editor/app/src/lib/routes/tags/tagEditView.tsx',
        'libs/editor/app/src/lib/routes/users/userCreateView.tsx',
        'libs/editor/app/src/lib/routes/users/userEditView.tsx',
        'libs/editor/app/src/lib/routes/users/userPropertyRow.tsx',
        'libs/editor/app/src/lib/routes/website-settings/website-ads.tsx',
        'libs/editor/app/src/lib/routes/website-settings/website-analytics.tsx',
        'libs/editor/app/src/lib/routes/website-settings/website-font-row.tsx',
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
  });

  it('keeps files that use form views free of hand-rolled cards, grids and headers', () => {
    const violations = checkedFiles().flatMap(file =>
      layoutViolations(readFileSync(file, 'utf8')).map(
        violation => `${relative(root, file)}: ${violation}`
      )
    );

    expect(violations).toEqual([]);
  });
});
