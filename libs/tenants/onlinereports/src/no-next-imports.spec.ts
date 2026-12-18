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

describe('tenant-onlinereports', () => {
  // The website Vitest setup aliases next/router to a mock, so render specs cannot catch a next/* import.
  it('does not import from next/* or the Next link', () => {
    const offenders = sourceFiles(__dirname).filter(file =>
      /from ['"](next\/|next-|@wepublish\/utils\/website\/(next|link)['"/])/.test(
        readFileSync(file, 'utf8')
      )
    );

    expect(offenders.map(file => relative(__dirname, file))).toEqual([]);
  });
});
