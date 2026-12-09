const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const read = file => readFileSync(join(root, file), 'utf8');

const DOCKERFILE = read('Dockerfile');
const WORKFLOWS = '.github/workflows';
const PUBLISH = read(`${WORKFLOWS}/on-demand-publish-docker-image.yml`);

const workspaceApps = read('pnpm-workspace.yaml')
  .split('\n')
  .map(line => line.match(/^\s+-\s+apps\/([\w-]+)\s*$/)?.[1])
  .filter(Boolean);

const nodeServers = workspaceApps.filter(app => app !== 'editor');

describe('the Dockerfile', () => {
  it('knows every workspace app', () => {
    expect(workspaceApps).toEqual(
      expect.arrayContaining(['api-example', 'collab', 'editor', 'media'])
    );
  });

  it.each(workspaceApps)(
    'installs with the %s manifest, which --frozen-lockfile needs',
    app => {
      expect(DOCKERFILE).toContain(
        `COPY ./apps/${app}/package.json ./apps/${app}/package.json`
      );
    }
  );

  it.each(workspaceApps)(
    'checks the %s bundle against its runtime manifest',
    app => {
      expect(DOCKERFILE).toContain(
        `node docker/check-runtime-deps.js dist/apps/${app} apps/${app}/package.json`
      );
    }
  );

  it.each(nodeServers)('has a runnable stage for %s', app => {
    const target = app === 'api-example' ? 'api' : app;

    expect(DOCKERFILE).toMatch(
      new RegExp(`^FROM \\$\\{RUNTIME_IMAGE\\} AS ${target}\\n[\\s\\S]*?CMD \\["node", "main.js"\\]`, 'm')
    );
  });
});

describe('the backend publish workflow', () => {
  it('builds the collab target when given collab_tags', () => {
    expect(PUBLISH).toMatch(/^\s{6}collab_tags:/m);
    expect(PUBLISH).toContain("if: inputs.collab_tags != ''");
    expect(PUBLISH).toMatch(/target: collab\n/);
    expect(PUBLISH).toContain('${{ inputs.collab_tags }}');
  });

  it('is asked for the shared collab image on master', () => {
    const caller = read(`${WORKFLOWS}/on-master-publish-master-artifacts.yml`);

    expect(caller).toMatch(/collab_tags: \|\n\s+ghcr\.io\/wepublish\/collab:/);
  });

  it.each(['on-pr-label-deploy-review.yml', 'on-tag-deploy-production.yml'])(
    'is not asked for a per-tenant collab image in %s',
    file => {
      expect(read(`${WORKFLOWS}/${file}`)).not.toContain('collab_tags');
    }
  );
});
