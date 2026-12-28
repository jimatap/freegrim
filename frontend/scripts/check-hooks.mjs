import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultSrcDir = path.resolve(__dirname, '../src');

const HOOK_NAME_RE = /^use[A-Z0-9_]/;
const COMPONENT_NAME_RE = /^[A-Z][A-Za-z0-9_]*$/;

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

function getHookCallName(node) {
  if (!ts.isCallExpression(node)) return null;
  const expr = node.expression;
  if (ts.isIdentifier(expr) && HOOK_NAME_RE.test(expr.text)) {
    return expr.text;
  }
  if (
    ts.isPropertyAccessExpression(expr) &&
    ts.isIdentifier(expr.expression) &&
    expr.expression.text === 'React' &&
    HOOK_NAME_RE.test(expr.name.text)
  ) {
    return `React.${expr.name.text}`;
  }
  return null;
}

function getEnclosingFunctionName(fnNode) {
  if ((ts.isFunctionDeclaration(fnNode) || ts.isFunctionExpression(fnNode)) && fnNode.name) {
    return fnNode.name.text;
  }
  const parent = fnNode.parent;
  if (parent && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
    return parent.name.text;
  }
  // Handle React.memo(...) / React.forwardRef(...)
  if (parent && ts.isCallExpression(parent) && parent.parent && ts.isVariableDeclaration(parent.parent) && ts.isIdentifier(parent.parent.name)) {
    return parent.parent.text || parent.parent.name.text;
  }
  return null;
}

function isFunctionLike(node) {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node)
  );
}

/**
 * Checks whether a statement (at the component's own scope, not inside nested functions)
 * contains a ReturnStatement or ThrowStatement that could exit the component early.
 */
function statementMayExitComponent(stmt) {
  let exits = false;
  function visit(node) {
    if (exits) return;
    if (isFunctionLike(node)) return; // Do not descend into nested functions
    if (ts.isReturnStatement(node) || ts.isThrowStatement(node)) {
      exits = true;
      return;
    }
    ts.forEachChild(node, visit);
  }
  visit(stmt);
  return exits;
}

/**
 * Analyzes a React component or custom hook body block for Rules of Hooks violations
 * that cause React Error #310 ("Rendered more/fewer hooks than during the previous render").
 */
function checkComponentBlock(sourceFile, filePath, fnName, block, violations) {
  let firstEarlyExitLine = null;

  function report(node, hookName, reason) {
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    violations.push({
      file: filePath,
      line: line + 1,
      column: character + 1,
      component: fnName,
      hook: hookName,
      reason,
    });
  }

  function scanExprForHooks(node, conditionalContext) {
    if (isFunctionLike(node)) {
      // Nested function inside a component (event handler, effect callback, render helper).
      // Hooks must not be called inside nested callbacks unless the nested function itself is a
      // named PascalCase component or custom hook.
      const nestedName = getEnclosingFunctionName(node);
      if (nestedName && (COMPONENT_NAME_RE.test(nestedName) || HOOK_NAME_RE.test(nestedName))) {
        return; // Will be checked as its own component/hook by the outer AST walk
      }
      // Check if a hook is accidentally called directly inside a nested callback
      function scanNested(child) {
        if (isFunctionLike(child)) return;
        const hookName = getHookCallName(child);
        if (hookName) {
          report(child, hookName, 'called inside a nested callback/function');
        }
        ts.forEachChild(child, scanNested);
      }
      if (node.body) {
        ts.forEachChild(node.body, scanNested);
      }
      return;
    }

    const hookName = getHookCallName(node);
    if (hookName) {
      if (conditionalContext) {
        report(node, hookName, `called conditionally (${conditionalContext})`);
      } else if (firstEarlyExitLine !== null) {
        report(node, hookName, `called after early return on line ${firstEarlyExitLine}`);
      }
    }

    // Track conditional/loop/branching contexts
    if (ts.isIfStatement(node)) {
      scanExprForHooks(node.expression, conditionalContext);
      scanExprForHooks(node.thenStatement, conditionalContext || 'inside if statement');
      if (node.elseStatement) {
        scanExprForHooks(node.elseStatement, conditionalContext || 'inside else branch');
      }
      return;
    }
    if (ts.isConditionalExpression(node)) {
      scanExprForHooks(node.condition, conditionalContext);
      scanExprForHooks(node.whenTrue, conditionalContext || 'inside ternary branch');
      scanExprForHooks(node.whenFalse, conditionalContext || 'inside ternary branch');
      return;
    }
    if (
      ts.isBinaryExpression(node) &&
      (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
        node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
        node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
    ) {
      scanExprForHooks(node.left, conditionalContext);
      scanExprForHooks(node.right, conditionalContext || 'inside short-circuit expression');
      return;
    }
    if (
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node)
    ) {
      ts.forEachChild(node, (child) => scanExprForHooks(child, conditionalContext || 'inside loop'));
      return;
    }
    if (ts.isSwitchStatement(node)) {
      scanExprForHooks(node.expression, conditionalContext);
      scanExprForHooks(node.caseBlock, conditionalContext || 'inside switch case');
      return;
    }
    if (ts.isTryStatement(node)) {
      scanExprForHooks(node.tryBlock, conditionalContext || 'inside try/catch');
      if (node.catchClause) {
        scanExprForHooks(node.catchClause, conditionalContext || 'inside catch block');
      }
      if (node.finallyBlock) {
        scanExprForHooks(node.finallyBlock, conditionalContext || 'inside finally block');
      }
      return;
    }

    ts.forEachChild(node, (child) => scanExprForHooks(child, conditionalContext));
  }

  for (const stmt of block.statements) {
    scanExprForHooks(stmt, null);
    if (firstEarlyExitLine === null && statementMayExitComponent(stmt)) {
      const { line } = sourceFile.getLineAndCharacterOfPosition(stmt.getStart(sourceFile));
      firstEarlyExitLine = line + 1;
    }
  }
}

export function checkRulesOfHooks(srcDir = defaultSrcDir) {
  const files = walkFiles(srcDir);
  const violations = [];

  for (const filePath of files) {
    const code = fs.readFileSync(filePath, 'utf8');
    const scriptKind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sourceFile = ts.createSourceFile(filePath, code, ts.ScriptTarget.Latest, true, scriptKind);

    function visit(node) {
      if (
        (ts.isFunctionDeclaration(node) ||
          ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node)) &&
        node.body &&
        ts.isBlock(node.body)
      ) {
        const name = getEnclosingFunctionName(node);
        if (name && (COMPONENT_NAME_RE.test(name) || HOOK_NAME_RE.test(name))) {
          checkComponentBlock(sourceFile, filePath, name, node.body, violations);
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(sourceFile);
  }

  return violations;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const targetDir = process.argv[2] ? path.resolve(process.argv[2]) : defaultSrcDir;
  const violations = checkRulesOfHooks(targetDir);
  if (violations.length > 0) {
    console.error(`Found ${violations.length} React Rules of Hooks violation(s) (risk of React Error #310):`);
    for (const v of violations) {
      const rel = path.relative(process.cwd(), v.file);
      console.error(`  ${rel}:${v.line}:${v.column} - ${v.hook} in ${v.component}: ${v.reason}`);
    }
    process.exit(1);
  }
  console.log(`Rules of Hooks check passed (${walkFiles(targetDir).length} files scanned).`);
}
