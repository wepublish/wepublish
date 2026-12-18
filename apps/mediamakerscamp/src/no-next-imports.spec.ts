import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap(entry => {
    const path = join(dir, entry);

    if (statSync(path).isDirectory()) {
      return sourceFiles(path);
    }

    return /\.tsx?$/.test(entry) && !/\.spec\.tsx?$/.test(entry) ? [path] : [];
  });

// No tenant lib, so the shell lives here; the website Vitest setup aliases next/router, so a render spec would not notice.
describe('mediamakerscamp', () => {
  it('does not import from next, next/* or next-plausible', () => {
    const offenders = sourceFiles(__dirname).filter(file =>
      /from ['"](next|next\/[^'"]+|next-plausible|@next\/[^'"]+)['"]/.test(
        readFileSync(file, 'utf8')
      )
    );

    expect(offenders.map(file => relative(__dirname, file))).toEqual([]);
  });
});
