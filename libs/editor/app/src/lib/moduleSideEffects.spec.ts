import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const browserGlobals = new Set([
  'window',
  'document',
  'localStorage',
  'sessionStorage',
  'navigator',
  'history',
  'location',
]);

const browserCalls = new Set([
  'captureWepublishLoginResult',
  'createBrowserRouter',
  'getApiClientV2',
  'getSettings',
  'initI18N',
  'registerLocale',
]);

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) {
      return entry.name === 'testing' ? [] : sourceFiles(path);
    }

    const isSource =
      /\.tsx?$/.test(entry.name) && !/\.(spec|test)\.tsx?$/.test(entry.name);

    return isSource ? [path] : [];
  });

const isDeclarationName = (node: ts.Identifier) => {
  const { parent } = node;

  return (
    (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
    (ts.isPropertyAssignment(parent) && parent.name === node) ||
    ts.isVariableDeclaration(parent) ||
    ts.isParameter(parent) ||
    ts.isBindingElement(parent) ||
    ts.isImportSpecifier(parent) ||
    ts.isShorthandPropertyAssignment(parent) ||
    ts.isJsxAttribute(parent) ||
    ts.isTypeOfExpression(parent)
  );
};

const topLevelBrowserAccess = (file: string) => {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const found: string[] = [];

  const visit = (node: ts.Node): void => {
    if (
      ts.isFunctionLike(node) ||
      ts.isTypeNode(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isImportDeclaration(node) ||
      (ts.isPropertyDeclaration(node) &&
        !node.modifiers?.some(
          modifier => modifier.kind === ts.SyntaxKind.StaticKeyword
        ))
    ) {
      return;
    }

    const name =
      ts.isIdentifier(node) && browserGlobals.has(node.text) ?
        isDeclarationName(node) ? undefined
        : node.text
      : (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        browserCalls.has(node.expression.text)
      ) ?
        `${node.expression.text}()`
      : undefined;

    if (name) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart());

      found.push(`${relative(__dirname, file)}:${line + 1} ${name}`);
    }

    ts.forEachChild(node, visit);
  };

  visit(source);

  return found;
};

describe('importing the editor', () => {
  const files = sourceFiles(join(__dirname, '..'));

  it('scans the editor sources', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('touches no browser api until something renders', () => {
    expect(files.flatMap(topLevelBrowserAccess)).toEqual([]);
  });
});
