const { execFileSync } = require('node:child_process');
const {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');

const schema = join('apps', 'api-example', 'schema-v2.graphql');
const pollResolver = 'libs/poll/api/src/poll.resolver.ts';
const mcpSpec = 'libs/mcp/api/src/lib/schema-filter.spec.ts';

const roots = {
  workspace: '.',
  'api-example': 'apps/api-example',
  'changelog-api': 'libs/changelog/api',
  mcp: 'libs/mcp',
  'mcp-api': 'libs/mcp/api',
  'media-transform-guard-api': 'libs/media-transform-guard/api',
  mediamakerscamp: 'apps/mediamakerscamp',
  'poll-api': 'libs/poll/api',
};

const everyTest = [
  'api-example',
  'changelog-api',
  'mcp',
  'mcp-api',
  'media-transform-guard-api',
  'mediamakerscamp',
  'poll-api',
];

const targets = {
  test: everyTest,
  lint: ['api-example', 'changelog-api', 'poll-api'],
};

const files = {
  [schema]: 'type Query {\n  poll: Int\n}\n',
  [pollResolver]: 'export const poll = 1;\n',
  [mcpSpec]: `readFileSync('../../../../../${schema}');\n`,
  'libs/changelog/api/src/generate.ts': `readFileSync('${schema}');\n`,
};

const pnpm = [
  '#!/bin/bash',
  'cd "$(dirname "$0")/../fixtures"',
  'shift 2',
  'case "$1" in',
  '  graph) cp graph.json "${2#--file=}" ;;',
  '  show)',
  '    list=projects filter=projects',
  '    while [[ $# -gt 0 ]]; do',
  '      case "$1" in',
  '        --affected) list=affected ;;',
  '        -t) filter="$2" ;;',
  '      esac',
  '      shift',
  '    done',
  '    [[ $list == affected && $filter != projects && -f fail ]] && exit 1',
  '    grep -xFf "$list" "$filter" | jq -R . | jq -s .',
  '    ;;',
  '  run-many) echo "$@" >run ;;',
  'esac',
  '',
].join('\n');

const scoped = ({
  mode = 'affected',
  filters = ['-t', 'test'],
  changed,
  affected,
  locale,
  nxFails = false,
  gitGrepFails = false,
}) => {
  const dir = mkdtempSync(join(tmpdir(), 'nx-scoped-'));
  const bin = join(dir, 'bin');
  const fixtures = join(dir, 'fixtures');
  const repo = join(dir, 'repo');
  const env = {
    PATH: `${bin}:${process.env.PATH}`,
    HOME: dir,
    TMPDIR: dir,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'ci',
    GIT_AUTHOR_EMAIL: 'ci@example.com',
    GIT_COMMITTER_NAME: 'ci',
    GIT_COMMITTER_EMAIL: 'ci@example.com',
  };
  const git = (...args) =>
    execFileSync('git', args, { cwd: repo, env, encoding: 'utf8' }).trim();
  const fixture = (name, content) =>
    writeFileSync(join(fixtures, name), content);

  try {
    [bin, fixtures, repo].forEach(path => mkdirSync(path));
    writeFileSync(join(bin, 'pnpm'), pnpm, { mode: 0o755 });
    if (gitGrepFails) {
      const realGit = execFileSync('sh', ['-c', 'command -v git'], {
        encoding: 'utf8',
      }).trim();

      writeFileSync(
        join(bin, 'git'),
        `#!/bin/bash\n[[ $1 == grep ]] && exit 128\nexec ${realGit} "$@"\n`,
        { mode: 0o755 }
      );
    }
    fixture(
      'graph.json',
      JSON.stringify({
        graph: {
          nodes: Object.fromEntries(
            Object.entries(roots).map(([name, root]) => [
              name,
              { data: { root } },
            ])
          ),
        },
      })
    );
    fixture('projects', Object.keys(roots).join('\n'));
    fixture('affected', affected.join('\n'));
    if (nxFails) {
      fixture('fail', '');
    }
    Object.entries(targets).forEach(([target, projects]) =>
      fixture(target, projects.join('\n'))
    );

    git('init', '-q', '-b', 'main');
    Object.entries(files).forEach(([path, content]) => {
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), content);
    });
    git('add', '-A');
    git('commit', '-qm', 'base');
    const base = git('rev-parse', 'HEAD');
    changed.forEach(path => appendFileSync(join(repo, path), 'changed\n'));
    git('commit', '-qam', 'head');

    execFileSync(
      'bash',
      [join(__dirname, 'nx-scoped.sh'), ...filters, '--', ...filters],
      {
        cwd: repo,
        stdio: 'ignore',
        env: {
          ...env,
          NX_SCOPE: mode,
          NX_BASE: base,
          NX_HEAD: 'HEAD',
          GITHUB_STEP_SUMMARY: join(dir, 'summary'),
          ...(locale && { LANG: locale, LC_ALL: locale }),
        },
      }
    );

    return {
      projects: readFileSync(join(fixtures, 'run'), 'utf8')
        .match(/--projects=(\S+)/)[1]
        .split(','),
      summary: readFileSync(join(dir, 'summary'), 'utf8'),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe('nx-scoped', () => {
  it('runs the projects whose specs read the schema when the schema changes', () => {
    const { projects, summary } = scoped({
      changed: [schema, pollResolver],
      affected: ['api-example', 'poll-api'],
    });

    expect(projects).toEqual(['api-example', 'mcp-api', 'poll-api']);
    expect(summary).toContain('| Affected | 3 |');
    expect(summary).toContain(`Added because \`${schema}\` changed: mcp-api`);
  });

  it('leaves the schema readers out when the schema does not change', () => {
    const { projects, summary } = scoped({
      changed: [pollResolver],
      affected: ['poll-api'],
    });

    expect(projects).toEqual(['poll-api']);
    expect(summary).not.toContain('Added because');
  });

  it('leaves a schema reader out when the filters do not select it', () => {
    const { projects, summary } = scoped({
      filters: ['-t', 'lint'],
      changed: [schema],
      affected: ['api-example'],
    });

    expect(projects).toEqual(['api-example']);
    expect(summary).not.toContain('Added because');
  });

  it('does not list a schema reader that Nx already marked affected', () => {
    const { projects, summary } = scoped({
      changed: [schema, mcpSpec],
      affected: ['api-example', 'mcp-api'],
    });

    expect(projects).toEqual(['api-example', 'mcp-api']);
    expect(summary).not.toContain('Added because');
  });

  it('runs every project in full mode', () => {
    const { projects, summary } = scoped({
      mode: 'full',
      changed: [schema],
      affected: ['api-example'],
    });

    expect(projects).toEqual(everyTest);
    expect(summary).not.toContain('Affected');
    expect(summary).not.toContain('Added because');
  });

  it('runs every project in shadow mode and counts the schema readers as affected', () => {
    const { projects, summary } = scoped({
      mode: 'shadow',
      changed: [schema],
      affected: ['api-example'],
    });

    expect(projects).toEqual(everyTest);
    expect(summary).toContain('| Affected | 2 |');
  });

  it('adds the schema readers in a locale whose sort order ignores dashes', () => {
    const { projects, summary } = scoped({
      changed: [schema, pollResolver],
      affected: ['api-example', 'poll-api'],
      locale: 'en_US.UTF-8',
    });

    expect(projects).toEqual(['api-example', 'mcp-api', 'poll-api']);
    expect(summary).not.toContain('fell back');
  });

  it('runs every project when Nx cannot list the affected projects', () => {
    const { projects, summary } = scoped({
      changed: [schema, pollResolver],
      affected: ['api-example', 'poll-api'],
      nxFails: true,
    });

    expect(projects).toEqual(everyTest);
    expect(summary).toContain('fell back to the full set');
    expect(summary).not.toContain('Added because');
  });

  it('runs every project when git cannot list the schema readers', () => {
    const { projects, summary } = scoped({
      changed: [schema, pollResolver],
      affected: ['api-example', 'poll-api'],
      gitGrepFails: true,
    });

    expect(projects).toEqual(everyTest);
    expect(summary).toContain('fell back to the full set');
  });
});
