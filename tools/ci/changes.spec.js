const { execFileSync } = require('node:child_process');
const {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const codeChanged = files => {
  const cwd = mkdtempSync(join(tmpdir(), 'changes-'));
  const output = join(cwd, 'output');

  try {
    writeFileSync(join(cwd, 'files'), files.join('\n'));
    writeFileSync(join(cwd, 'gh'), '#!/bin/bash\ncat files\n', {
      mode: 0o755,
    });

    execFileSync('bash', [join(__dirname, 'changes.sh')], {
      cwd,
      stdio: 'ignore',
      env: {
        PATH: `${cwd}:${process.env.PATH}`,
        GITHUB_OUTPUT: output,
        GITHUB_REPOSITORY: 'wepublish/wepublish',
        PR_NUMBER: '7',
        CHANGED_FILES: String(files.length),
      },
    });

    return readFileSync(output, 'utf8').trim();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
};

describe('changes', () => {
  it.each([
    [['README.md', '.claude/docs/testing.md', 'docs/a.png']],
    [['libs/api/changelogs/20261215_teaser/changelog.md']],
  ])('skips the checks when only %j change', files => {
    expect(codeChanged(files)).toBe('code=false');
  });

  it.each([
    [['README.md', 'libs/ui/src/index.ts']],
    [['REVIEW.md']],
    [['README.md', 'REVIEW.md']],
  ])('runs the checks when %j change', files => {
    expect(codeChanged(files)).toBe('code=true');
  });
});
