import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// Native browser dialogs ignore the design system, the theme and the active language.
// Confirmations and reason prompts go through `useConfirmDialog` (ConfirmDialog) instead.

const srcDir = new URL('../src/', import.meta.url);
const srcPath = decodeURIComponent(srcDir.pathname).replace(/^\/([A-Za-z]:)/, '$1');

// A bare `confirm(` is the useConfirmDialog function, so only the window forms and bare alert/prompt are flagged.
const NATIVE_DIALOG = /\bwindow\.(?:confirm|alert|prompt)\s*\(|(?<![\w.])(?:alert|prompt)\s*\(/;

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listSourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

test('screens use the shared confirm dialog instead of native browser dialogs', () => {
  const offenders: string[] = [];

  for (const file of listSourceFiles(srcPath)) {
    const relative = file.slice(srcPath.length).replace(/\\/g, '/');
    if (relative.startsWith('mocks/')) continue;
    const lines = stripComments(readFileSync(file, 'utf8')).split(/\r?\n/);
    lines.forEach((line, index) => {
      if (NATIVE_DIALOG.test(line)) offenders.push(`${relative}:${index + 1}: ${line.trim()}`);
    });
  }

  assert.deepEqual(offenders, [], `Use useConfirmDialog instead of native dialogs:\n${offenders.join('\n')}`);
});
