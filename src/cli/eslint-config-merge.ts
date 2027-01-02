import { builders, generateCode, parseModule } from 'magicast';
import { type PresetName, VALID_PRESETS } from '../configs/presets';

const PLUGIN_SPECIFIER = 'eslint-plugin-ai-guardrails';
const DEFAULT_IMPORT_NAME = 'aiGuardrails';

/** Outcome of attempting an AST-based merge on an ESLint flat config file. */
export type ConfigMergeResult =
  | { status: 'already-configured' }
  | { status: 'merged'; content: string }
  | { status: 'unsupported'; reason: string };

type AstNode = Record<string, unknown> & { type: string };

const isRecord = (value: unknown): value is AstNode =>
  typeof value === 'object' && value !== null && typeof (value as AstNode).type === 'string';

const unwrapTsExpr = (node: AstNode): AstNode => {
  let current = node;
  while (
    current.type === 'TSAsExpression' ||
    current.type === 'TSSatisfiesExpression' ||
    current.type === 'TSNonNullExpression' ||
    current.type === 'ParenthesizedExpression'
  ) {
    if (!isRecord(current.expression)) break;
    current = current.expression;
  }
  return current;
};

const isRequireCallForPlugin = (node: AstNode): boolean => {
  if (node.type !== 'CallExpression') return false;
  if (!isRecord(node.callee) || node.callee.type !== 'Identifier') return false;
  if (node.callee.name !== 'require') return false;
  const args = Array.isArray(node.arguments) ? node.arguments : [];
  const first = args[0];
  return isRecord(first) && first.type === 'StringLiteral' && first.value === PLUGIN_SPECIFIER;
};

const hasPluginReference = (node: unknown): boolean => {
  if (Array.isArray(node)) {
    return node.some((item) => hasPluginReference(item));
  }
  if (!isRecord(node)) return false;

  if (
    node.type === 'ImportDeclaration' &&
    isRecord(node.source) &&
    node.source.value === PLUGIN_SPECIFIER
  ) {
    return true;
  }
  if (isRequireCallForPlugin(node)) {
    return true;
  }
  if (node.type === 'StringLiteral' && node.value === PLUGIN_SPECIFIER) {
    return true;
  }

  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'comments') continue;
    if (hasPluginReference(value)) return true;
  }
  return false;
};

const collectTopLevelBindings = (body: AstNode[]): Set<string> => {
  const names = new Set<string>();
  for (const stmt of body) {
    if (stmt.type === 'ImportDeclaration' && Array.isArray(stmt.specifiers)) {
      for (const spec of stmt.specifiers) {
        if (isRecord(spec) && isRecord(spec.local) && typeof spec.local.name === 'string') {
          names.add(spec.local.name);
        }
      }
    } else if (stmt.type === 'VariableDeclaration' && Array.isArray(stmt.declarations)) {
      for (const decl of stmt.declarations) {
        if (isRecord(decl) && isRecord(decl.id) && typeof decl.id.name === 'string') {
          names.add(decl.id.name);
        }
      }
    } else if (
      (stmt.type === 'FunctionDeclaration' || stmt.type === 'ClassDeclaration') &&
      isRecord(stmt.id) &&
      typeof stmt.id.name === 'string'
    ) {
      names.add(stmt.id.name);
    }
  }
  return names;
};

const chooseBindingName = (used: Set<string>): string => {
  if (!used.has(DEFAULT_IMPORT_NAME)) return DEFAULT_IMPORT_NAME;
  let index = 1;
  while (used.has(`${DEFAULT_IMPORT_NAME}Plugin${index}`)) {
    index += 1;
  }
  return `${DEFAULT_IMPORT_NAME}Plugin${index}`;
};

const isSupportedWrapperCall = (node: AstNode): boolean => {
  if (node.type !== 'CallExpression' || !isRecord(node.callee)) return false;
  if (node.callee.type === 'Identifier') {
    return node.callee.name === 'defineConfig';
  }
  if (
    node.callee.type === 'MemberExpression' &&
    !node.callee.computed &&
    isRecord(node.callee.property) &&
    node.callee.property.type === 'Identifier'
  ) {
    return node.callee.property.name === 'config';
  }
  return false;
};

const findVariableInit = (body: AstNode[], name: string): AstNode | null => {
  for (const stmt of body) {
    if (stmt.type !== 'VariableDeclaration' || !Array.isArray(stmt.declarations)) continue;
    for (const decl of stmt.declarations) {
      if (
        isRecord(decl) &&
        isRecord(decl.id) &&
        decl.id.type === 'Identifier' &&
        decl.id.name === name &&
        isRecord(decl.init)
      ) {
        return decl.init;
      }
    }
  }
  return null;
};

const appendEntryToTarget = (body: AstNode[], rawExpr: AstNode, entryNode: AstNode): boolean => {
  const expr = unwrapTsExpr(rawExpr);

  if (expr.type === 'ArrayExpression' && Array.isArray(expr.elements)) {
    expr.elements.push(entryNode);
    return true;
  }

  if (isSupportedWrapperCall(expr) && Array.isArray(expr.arguments)) {
    if (expr.arguments.length === 1 && isRecord(expr.arguments[0])) {
      const firstArg = unwrapTsExpr(expr.arguments[0]);
      if (firstArg.type === 'ArrayExpression' && Array.isArray(firstArg.elements)) {
        firstArg.elements.push(entryNode);
        return true;
      }
    }
    expr.arguments.push(entryNode);
    return true;
  }

  if (expr.type === 'Identifier' && typeof expr.name === 'string') {
    const init = findVariableInit(body, expr.name);
    if (init) {
      return appendEntryToTarget(body, init, entryNode);
    }
  }

  return false;
};

const findCjsModuleExportsRight = (body: AstNode[]): AstNode | null => {
  for (const stmt of body) {
    if (stmt.type !== 'ExpressionStatement' || !isRecord(stmt.expression)) continue;
    const expr = stmt.expression;
    if (expr.type !== 'AssignmentExpression' || expr.operator !== '=') continue;
    const left = expr.left;
    if (
      isRecord(left) &&
      left.type === 'MemberExpression' &&
      !left.computed &&
      isRecord(left.object) &&
      left.object.type === 'Identifier' &&
      left.object.name === 'module' &&
      isRecord(left.property) &&
      left.property.type === 'Identifier' &&
      left.property.name === 'exports' &&
      isRecord(expr.right)
    ) {
      return expr.right;
    }
  }
  return null;
};

const findEsmExportDefaultDecl = (body: AstNode[]): AstNode | null => {
  for (const stmt of body) {
    if (stmt.type === 'ExportDefaultDeclaration' && isRecord(stmt.declaration)) {
      return stmt.declaration;
    }
  }
  return null;
};

const insertCjsRequire = (body: AstNode[], localName: string): void => {
  const reqMod = parseModule(`const ${localName} = require('${PLUGIN_SPECIFIER}');\n`);
  const reqStmt = (reqMod.$ast as unknown as { body: AstNode[] }).body[0];
  let insertIndex = 0;

  for (let i = 0; i < body.length; i += 1) {
    const stmt = body[i];
    const isUseStrict =
      stmt.type === 'ExpressionStatement' &&
      isRecord(stmt.expression) &&
      stmt.expression.type === 'StringLiteral' &&
      stmt.expression.value === 'use strict';
    const isRequireDecl =
      stmt.type === 'VariableDeclaration' &&
      Array.isArray(stmt.declarations) &&
      stmt.declarations.some(
        (d) =>
          isRecord(d) &&
          isRecord(d.init) &&
          d.init.type === 'CallExpression' &&
          isRecord(d.init.callee) &&
          d.init.callee.type === 'Identifier' &&
          d.init.callee.name === 'require'
      );

    if (isUseStrict || isRequireDecl) {
      insertIndex = i + 1;
    } else if (insertIndex > 0) {
      break;
    }
  }

  body.splice(insertIndex, 0, reqStmt);
};

/** Attempts to AST-merge the plugin import and preset into an ESLint config. */
export const mergeEslintFlatConfig = (
  source: string,
  preset: PresetName = 'recommended'
): ConfigMergeResult => {
  let mod: ReturnType<typeof parseModule>;
  try {
    mod = parseModule(source);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { status: 'unsupported', reason: `could not parse config (${msg.split('\n')[0]})` };
  }

  const program = mod.$ast as unknown as { body?: AstNode[] };
  const body = Array.isArray(program.body) ? program.body : [];

  if (hasPluginReference(program)) {
    return { status: 'already-configured' };
  }

  const localName = chooseBindingName(collectTopLevelBindings(body));
  const entryAst = builders.raw(`${localName}.flatConfigs.${preset}`).$ast as unknown as AstNode;

  const esmDefault = findEsmExportDefaultDecl(body);
  if (esmDefault) {
    if (!appendEntryToTarget(body, esmDefault, entryAst)) {
      return {
        status: 'unsupported',
        reason: 'unsupported dynamic export; manual integration required'
      };
    }
    mod.imports.$append({
      from: PLUGIN_SPECIFIER,
      imported: 'default',
      local: localName
    });
    const code = generateCode(mod).code;
    return { status: 'merged', content: code.endsWith('\n') ? code : `${code}\n` };
  }

  const cjsExports = findCjsModuleExportsRight(body);
  if (cjsExports) {
    if (!appendEntryToTarget(body, cjsExports, entryAst)) {
      return {
        status: 'unsupported',
        reason: 'unsupported CommonJS export; manual integration required'
      };
    }
    insertCjsRequire(body, localName);
    const code = generateCode(mod).code;
    return { status: 'merged', content: code.endsWith('\n') ? code : `${code}\n` };
  }

  return {
    status: 'unsupported',
    reason: 'no supported export default or module.exports found'
  };
};

/** Detects which ai-guardrails preset is referenced in an ESLint config. */
export const detectConfiguredPreset = (source: string): PresetName | null => {
  const match = /flatConfigs\.(relaxed|recommended|strict)\b/.exec(source);
  if (!match) return null;
  const candidate = match[1];
  return VALID_PRESETS.includes(candidate as PresetName) ? (candidate as PresetName) : null;
};
