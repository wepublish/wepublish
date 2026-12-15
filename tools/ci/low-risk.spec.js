const { execFileSync } = require('node:child_process');
const {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { blockers } = require('./low-risk');

const TEASER = 'libs/tenants/tsri/src/components/teaser.tsx';
const STYLE = 'export const Teaser = styled("div")`color: red;`;\n';

let repo;

const git = (...args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
    {
      cwd: repo,
      stdio: 'pipe',
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    }
  );

const write = (path, content) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), content);
};

const commit = () => {
  git('add', '-A');
  git('commit', '-qm', 'change');
};

const blockersFor = files => {
  Object.entries(files).forEach(([path, content]) => write(path, content));
  commit();
  return blockers('main...feature', repo);
};

const outputFor = files => {
  Object.entries(files).forEach(([path, content]) => write(path, content));
  commit();
  const output = join(repo, '.git', 'output');
  execFileSync(
    process.execPath,
    [join(__dirname, 'low-risk.js'), 'main...feature'],
    {
      cwd: repo,
      stdio: 'pipe',
      env: { ...process.env, GITHUB_OUTPUT: output },
    }
  );

  return readFileSync(output, 'utf8');
};

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'low-risk-'));
  git('init', '-qb', 'main');
  write(TEASER, STYLE);
  write('libs/session/api/src/guard.ts', 'export const guard = true;\n');
  commit();
  git('checkout', '-qb', 'feature');
});

afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe('low-risk', () => {
  it.each([
    [TEASER, STYLE.replace('red', 'blue')],
    ['libs/tenants/factuel/src/brand-tokens.ts', 'export const gap = 8;\n'],
    ['libs/author/website/src/lib/author.tsx', STYLE],
    ['apps/editor/src/app/routes/peers/peerList.tsx', STYLE],
    ['apps/tsri/public/logo.png', Buffer.from([137, 80, 0, 1])],
    [
      'apps/tsri/public/logo.svg',
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>\n',
    ],
    ['libs/api/changelogs/20261215_teaser/changelog.de.md', '# Teaser\n'],
    ['libs/website/translations/src/lib/de.json', '{ "login.title": "Hoi" }\n'],
    ['libs/tenants/tsri/src/locales/deOverriden.json', '{ "a": "Hoi" }\n'],
    [
      'apps/editor/src/app/locales/en.json',
      '{ "a": "The browser blocked the window." }\n',
    ],
    [
      'libs/author/website/src/lib/author-list.tsx',
      'const wide = useMediaQuery(theme.breakpoints.up("md"));\n',
    ],
  ])('lets %s through', (path, content) => {
    expect(blockersFor({ [path]: content })).toEqual([]);
  });

  it.each([
    'libs/session/api/src/guard.ts',
    'libs/api/prisma/schema.prisma',
    '.github/workflows/auto-review.yml',
    'tools/ci/low-risk.js',
    'package.json',
    'pnpm-lock.yaml',
    'CLAUDE.md',
    'REVIEW.md',
    'apps/tsri/next.config.js',
    'apps/tsri/pages/_app.tsx',
    'apps/tsri/pages/api/revalidate.tsx',
    'apps/factuel/src/routes/__root.tsx',
    'apps/editor/src/app/routes/apiTokens/apiTokenList.tsx',
    'libs/authentication/website/src/lib/login-form.tsx',
    'libs/tenants/tsri/src/components/authorize.tsx',
    'libs/authorization/website/src/lib/gate.tsx',
    'libs/tenants/tsri/src/components/authority.tsx',
    'libs/utils/website/src/lib/website-token.ts',
    'apps/editor/src/app/routes/tokens/tokenList.tsx',
    'apps/editor/src/app/ui/totpQrCode.tsx',
    'apps/tsri/pages/signup.tsx',
    'apps/tsri/pages/profile/index.tsx',
    'libs/payment/website/src/lib/payment-method.tsx',
    'libs/tenants/tsri/src/components/membership/subscribe.tsx',
    'libs/tenants/tsri/src/use-visitor.ts',
    'libs/tenants/tsri/src/config.json',
    'libs/website/translations/package.json',
  ])('keeps %s for a person', path => {
    expect(blockersFor({ [path]: 'export const a = 1;\n' })).toEqual([path]);
  });

  it.each([
    '<div dangerouslySetInnerHTML={{ __html: text }} />',
    '<button onClick={submit}>x</button>',
    'const a = useMutation(Delete);',
    'const a = process.env.SECRET;',
    'const a = window.name;',
    "background: url('https://example.com/a.png');",
    'background: url(//example.com/a.png);',
    "background: url( '//example.com/a.png');",
    '<img src="//example.com/a.png" />',
    '<img src={`//${host}/a.png`} />',
    '<img src="\\\\example.com/a.png" />',
    'fetch(target);',
    '<a {...{ onClick: steal }}>x</a>',
    'const a = await client.mutate({ mutation: Delete });',
    'const a = await client.query({ query: List });',
    'const client = getApiClient(url);',
    'const client = useApolloClient();',
    'const { data } = useArticleQuery({ variables });',
    'const load = createServerFn().handler(run);',
    'loader: async () => load(),',
    "location.href = '/logout';",
    'window?.open(target);',
    "window['open'](target);",
    'navigator.clipboard.writeText(text);',
    "router.push('/a');",
    '<a href="/elsewhere">x</a>',
    '<Link to="/elsewhere">x</Link>',
    "const a = 'h\\x74tps:/' + '/example.com';",
    "const a = '\\u0068ttps:';",
  ])('keeps a changed line with %s for a person', line => {
    expect(blockersFor({ [TEASER]: `${STYLE}${line}\n` })).toEqual([
      `${TEASER}: ${line}`,
    ]);
  });

  it.each([
    '{ "a": "<a href=\\"https://example.com\\">Hoi</a>" }',
    '{ "a": "<img src=x onerror=run()>" }',
    '{ "a": "\\u003cimg src=x \\u006fnerror=run()\\u003e" }',
    '{ "a": "\\u0068ttps:\\/\\/example.com" }',
    '{ "a": "x:\\/\\/example.com" }',
  ])('keeps a translation with %s for a person', line => {
    const path = 'libs/website/translations/src/lib/de.json';

    expect(blockersFor({ [path]: `${line}\n` })).toEqual([`${path}: ${line}`]);
  });

  it.each([
    'libs/session/api/src/guard.spec.ts',
    'libs/payment/website/src/lib/__snapshots__/payment.spec.tsx.snap',
    'apps/eenews/src/integration/login.spec.ts',
    'apps/editor/src/app/routes/pages/pageList.spec.tsx',
  ])('lets the test file %s through, whatever it calls', path => {
    expect(
      blockersFor({ [path]: 'fetch(process.env.URL); onChange={vi.fn()}\n' })
    ).toEqual([]);
  });

  it('keeps a deleted test file for a person', () => {
    const path = 'libs/author/website/src/lib/author.spec.tsx';
    git('checkout', '-q', 'main');
    write(path, 'it("works", () => {});\n');
    commit();
    git('checkout', '-qB', 'feature');
    git('rm', '-q', path);

    expect(blockersFor({})).toEqual([path]);
  });

  it.each([
    'apps/tsri/pages/promo.spec.tsx',
    'apps/factuel/src/routes/promo.spec.tsx',
  ])('treats %s as a page, because the router serves it', path => {
    expect(blockersFor({ [path]: 'fetch(target);\n' })).toEqual([
      `${path}: fetch(target);`,
    ]);
  });

  it.each(["import './promo.spec';", "import { a } from './promo.test.tsx';"])(
    'keeps shipped code with %s for a person',
    line => {
      expect(
        blockersFor({
          [TEASER]: `${STYLE}${line}\n`,
          'libs/tenants/tsri/src/components/promo.spec.tsx': 'fetch(target);\n',
        })
      ).toEqual([`${TEASER}: ${line}`]);
    }
  );

  it('still checks the shipped files next to a test', () => {
    expect(
      blockersFor({
        'libs/session/api/src/guard.spec.ts': 'it("works", () => {});\n',
        'libs/session/api/src/guard.ts': 'export const guard = false;\n',
      })
    ).toEqual(['libs/session/api/src/guard.ts']);
  });

  it('reports a risky line that was removed', () => {
    git('checkout', '-q', 'main');
    write(TEASER, `${STYLE}const a = sanitizeHtml(text);\n`);
    commit();
    git('checkout', '-qB', 'feature');

    expect(blockersFor({ [TEASER]: STYLE })).toHaveLength(1);
  });

  it('reads a text file that a null byte makes look binary', () => {
    expect(
      blockersFor({ [TEASER]: `${STYLE}\0\nfetch(target);\n` })
    ).toHaveLength(1);
  });

  it.each(['\r', '\u2028', '\u2029'])(
    'reads past %j in the middle of a line',
    end => {
      expect(
        blockersFor({
          [TEASER]: `${STYLE}const a = 1; /*${end}@@ */ fetch(target);\n`,
        })
      ).toHaveLength(1);
    }
  );

  it('keeps an image with a script under another name for a person', () => {
    expect(
      blockersFor({
        'apps/tsri/public/logo.svg':
          '<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/2000/svg"><x:script>run()</x:script></svg>\n',
      })
    ).toHaveLength(1);
  });

  it('sees where a moved file came from', () => {
    mkdirSync(join(repo, 'libs/tenants/tsri/src'), { recursive: true });
    git(
      'mv',
      'libs/session/api/src/guard.ts',
      'libs/tenants/tsri/src/theme.ts'
    );

    expect(blockersFor({})).toEqual(['libs/session/api/src/guard.ts']);
  });

  it('keeps a symlink for a person', () => {
    mkdirSync(join(repo, 'apps/tsri/public'), { recursive: true });
    symlinkSync('/etc/passwd', join(repo, 'apps/tsri/public/logo.png'));

    expect(blockersFor({})).toEqual(['apps/tsri/public/logo.png']);
  });

  it('does not count what landed on main in the meantime', () => {
    git('checkout', '-q', 'main');
    write('libs/session/api/src/guard.ts', 'export const guard = false;\n');
    commit();
    git('checkout', '-q', 'feature');

    expect(blockersFor({ [TEASER]: STYLE.replace('red', 'blue') })).toEqual([]);
  });

  it.each([
    'const a = 1; // the gap',
    '// the gap',
    'const a = b(/* the gap */);',
  ])('does not mistake the comment in %s for a link', line => {
    expect(blockersFor({ [TEASER]: `${STYLE}${line}\n` })).toEqual([]);
  });

  it('tells the workflow nothing when only low-risk files change', () => {
    expect(outputFor({ [TEASER]: STYLE.replace('red', 'blue') })).toBe(
      'blocker=\n'
    );
  });

  it('tells the workflow the first file a person has to check', () => {
    expect(outputFor({ 'package.json': '{}\n' })).toBe('blocker=package.json\n');
  });

  it.each(['\n', '\r\n', '`', ' ', '\t', '`\n` '])(
    'still blocks when the first file is named %j',
    name => {
      expect(outputFor({ [name]: 'x\n', 'package.json': '{}\n' })).toMatch(
        /^blocker=\S.*\n$/
      );
    }
  );

  it('keeps a file name from writing a second output', () => {
    expect(
      outputFor({ 'a\nblocker=': 'x\n' }).trimEnd().split('\n')
    ).toHaveLength(1);
  });

  it('never calls an empty diff low risk', () => {
    expect(blockers('main...feature', repo)).toEqual(['no changed files']);
  });
});
