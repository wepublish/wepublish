import { describe, expect, it } from 'vitest';
import {
  localDevServers,
  resolveTarget,
  subscribePlanOf,
  websiteApps,
} from './targets';

describe('subscribePlanOf', () => {
  it('takes the fixture plan of the example seed by default', () => {
    expect(subscribePlanOf('website-example')).toBe('test-abo-chf');
  });

  // Its subscribe page only offers the nw-* plans.
  it('takes a plan the Neue Wege subscribe page offers', () => {
    expect(subscribePlanOf('neuewege')).toBe('nw-jahresabo');
  });
});

describe('localDevServers', () => {
  it('starts nothing for an overridden website URL when only the website is selected', () => {
    const target = resolveTarget({
      E2E_APP: 'tsri',
      BASE_URL: 'http://localhost:4299',
    } as NodeJS.ProcessEnv);

    expect(
      localDevServers(target, {
        E2E_PROJECTS: 'website',
        BASE_URL: 'http://localhost:4299',
      } as NodeJS.ProcessEnv)
    ).toEqual([]);
  });
});

describe('TanStack Start tenants', () => {
  it('are website apps like the Next ones', () => {
    expect(websiteApps()).toEqual(
      expect.arrayContaining(['website-example', 'gruppetto', 'tsri'])
    );
  });

  it('take their local port from the vite dev command', () => {
    expect(
      resolveTarget({ E2E_APP: 'website-example' } as NodeJS.ProcessEnv)
        .websiteUrl
    ).toBe('http://localhost:5200');
  });

  it('run the built nitro server', () => {
    const target = resolveTarget({
      E2E_APP: 'website-example',
    } as NodeJS.ProcessEnv);

    const server = localDevServers(target, {
      E2E_PROJECTS: 'website',
    } as NodeJS.ProcessEnv).find(({ name }) => name === 'website-example');

    expect(server?.command).toBe(
      'pnpm nx build website-example --skip-nx-cache && node --import ./dist/apps/website-example/.output/server/instrument.server.mjs dist/apps/website-example/.output/server/index.mjs'
    );
    expect(server?.env.PORT).toBe('5200');
  });

  it('run vite dev on the shifted port with --dev', () => {
    const target = resolveTarget({
      E2E_APP: 'website-example',
    } as NodeJS.ProcessEnv);

    const server = localDevServers(target, {
      E2E_PROJECTS: 'website',
      E2E_DEV: 'true',
    } as NodeJS.ProcessEnv).find(({ name }) => name === 'website-example');

    expect(server?.command).toBe(
      'cd apps/website-example && pnpm exec vite dev --port 5200'
    );
  });
});

describe('the local editor', () => {
  it('lives under /editor of a TanStack tenant', () => {
    expect(
      resolveTarget({ E2E_APP: 'website-example' } as NodeJS.ProcessEnv)
        .editorUrl
    ).toBe('http://localhost:5200/editor');
  });

  it('follows an overridden website URL', () => {
    expect(
      resolveTarget({
        E2E_APP: 'website-example',
        BASE_URL: 'http://localhost:4299/',
      } as NodeJS.ProcessEnv).editorUrl
    ).toBe('http://localhost:4299/editor');
  });

  it('is served by the website, also when only the editor is selected', () => {
    const target = resolveTarget({
      E2E_APP: 'website-example',
    } as NodeJS.ProcessEnv);
    const servers = localDevServers(target, {
      E2E_PROJECTS: 'editor',
    } as NodeJS.ProcessEnv);

    expect(servers.map(({ name }) => name)).toEqual([
      'api-example',
      'website-example',
    ]);
    expect(servers[0].env.EDITOR_URL).toBe('http://localhost:5200/editor');
  });

  it('starts nothing for an overridden editor URL', () => {
    const target = resolveTarget({
      E2E_APP: 'website-example',
      E2E_EDITOR_URL: 'http://localhost:3999',
    } as NodeJS.ProcessEnv);

    expect(
      localDevServers(target, {
        E2E_PROJECTS: 'editor',
        E2E_EDITOR_URL: 'http://localhost:3999',
      } as NodeJS.ProcessEnv)
    ).toEqual([]);
  });

  // reflekt is still Next.js and does not mount the editor.
  it('is apps/editor for a Next tenant', () => {
    const target = resolveTarget({ E2E_APP: 'reflekt' } as NodeJS.ProcessEnv);

    expect(target.editorUrl).toBe('http://localhost:3010');
    expect(
      localDevServers(target, {
        E2E_PROJECTS: 'editor',
      } as NodeJS.ProcessEnv).map(({ name }) => name)
    ).toEqual(['api-example', 'editor']);
  });
});
