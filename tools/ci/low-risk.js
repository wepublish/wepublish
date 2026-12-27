const { execFileSync } = require('node:child_process');
const { appendFileSync } = require('node:fs');

const BINARY = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'ico', 'woff', 'woff2'];

const TEST =
  /^(libs\/.*|apps\/[^/]+\/(?!pages\/|src\/routes\/).*)\.((spec|test)\.tsx?|snap)$/;
const TEXT =
  /^(libs\/api\/changelogs\/[^/]+\/changelog(\.(de|fr))?\.md|(libs\/tenants\/[^/]+\/src|apps\/editor\/src\/app)\/locales\/[^/]+\.json|libs\/website\/translations\/src\/lib\/[^/]+\.json)$/;
const VISUAL_FOLDER =
  /^(apps\/[^/]+\/(src|pages|public)|libs\/tenants\/[^/]+\/src|libs\/[^/]+\/(website|editor)\/src|libs\/ui\/src)\//;
const VISUAL_FILE = new RegExp(
  `(\\.(tsx|css|scss|svg|${BINARY.join('|')})|(theme|tokens|colors?|palette|fonts?|styles?)\\.ts)$`
);
const SENSITIVE_PATH =
  /auth(?!or(?!i[zst]))|login|sign-?up|password|totp|token(?!s\.ts$)|session|permission|role|profile|payment|checkout|invoice|subscri|membership|paywall|consent|user|secret|api|(^|\/)(_app|_document|__root|app|router|server|middleware|proxy)\./i;
const SENSITIVE_CODE =
  /innerHTML|srcDoc|sanitize|<([\w-]+:)?(script|iframe)|foreignObject|javascript:|\bon[a-z]+\s*=|\beval\(|new Function|\bfetch\(|axios|XMLHttpRequest|sendBeacon|WebSocket|postMessage|process\.env|import\.meta|localStorage|sessionStorage|cookie|\b(window|document|globalThis|location|navigator|history|router)\s*(\?\.|\[|\.\s*\w)|use(Router|Navigate)|\b(navigate|redirect)\(|\bhref\s*[=:]|\b(action|formAction|to)\s*=|use(?!Media)\w*(Query|Mutation|Subscription)|\.(query|mutate|subscribe|refetch)\(|ApiClient|ApolloClient|createServerFn|\b(loader|beforeLoad)\s*:|\bgql\b|getServerSideProps|getStaticProps|require\(|import\(|\.(spec|test)(\.[jt]sx?)?['"]|https?:\/\/(?!www\.w3\.org\/)|['"`(=]\s*[/\\]{2}[\w[$]|\\(u[\da-f{]|x[\da-f]{2}|\/)/i;
const HANDLER = /\bon[A-Z]\w*/;

const REGULAR_FILE = ['100644', '000000'];

const isLowRisk = (path, mode) =>
  TEST.test(path) ?
    mode === '100644'
  : REGULAR_FILE.includes(mode) &&
    (TEXT.test(path) ||
      (VISUAL_FOLDER.test(path) &&
        VISUAL_FILE.test(path) &&
        !SENSITIVE_PATH.test(path)));

const blockers = (range, cwd = process.cwd()) => {
  const diff = (...args) =>
    execFileSync('git', ['diff', '--no-renames', ...args], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 1024 ** 3,
    });

  const raw = diff('--raw', '-z', range).split('\0').slice(0, -1);
  const files = raw.flatMap((entry, index) =>
    index % 2 ? [] : [{ mode: entry.split(' ')[1], path: raw[index + 1] }]
  );

  if (!files.length) {
    return ['no changed files'];
  }

  const paths = files
    .filter(({ path, mode }) => !isLowRisk(path, mode))
    .map(({ path }) => path);

  if (paths.length) {
    return paths;
  }

  return files
    .filter(
      ({ path }) => !TEST.test(path) && !BINARY.includes(path.split('.').pop())
    )
    .flatMap(({ path }) => {
      const lines = diff(
        '--text',
        '--no-ext-diff',
        '-U0',
        range,
        '--',
        `:(literal)${path}`
      ).split('\n');
      const firstHunk = lines.findIndex(line => line.startsWith('@@'));

      return firstHunk < 0 ?
          []
        : lines
            .slice(firstHunk)
            .filter(
              line =>
                !line.startsWith('@@') &&
                (SENSITIVE_CODE.test(line) || HANDLER.test(line))
            )
            .map(line => `${path}: ${line.slice(1).trim()}`);
    });
};

module.exports = { blockers };

if (require.main === module) {
  const found = blockers(process.argv[2]);
  const blocker =
    found.length ?
      found[0].replace(/[`\r\n]/g, '').trim().slice(0, 200) ||
      'a file with an unusual name'
    : '';

  console.log(found.join('\n') || 'Only low-risk files changed.');
  appendFileSync(
    process.env.GITHUB_OUTPUT || '/dev/stdout',
    `blocker=${blocker}\n`
  );
}
