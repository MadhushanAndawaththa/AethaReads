import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '..');
const IMPORT = /import\s+(?!type\s)([^;'"]*?)\s+from\s+['"]([^'"]+)['"]/g;

const read = (file: string) => readFileSync(file, 'utf8');
const forBrowser = (file: string) => /^\s*['"]use client['"]/.test(read(file));

function find(from: string, name: string): string | undefined {
  if (!/^(@\/|\.)/.test(name)) return undefined;
  const base = name.startsWith('@/') ? path.join(SRC, name.slice(2)) : path.resolve(path.dirname(from), name);
  return ['.ts', '.tsx'].map((ending) => base + ending).find(existsSync);
}

// A page on the server may show a component from a 'use client' file, but when it calls a function
// from one, the page breaks for everybody who opens it. TypeScript and the build do not notice.
it('pages take only components from files for the browser', () => {
  const waiting = readdirSync(path.join(SRC, 'app'), { recursive: true, encoding: 'utf8' })
    .map((name) => path.join(SRC, 'app', name))
    .filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.') && !forBrowser(file));
  const seen = new Set(waiting);
  const wrong: string[] = [];
  for (const file of waiting) {
    for (const [, names, name] of read(file).matchAll(IMPORT)) {
      const target = find(file, name);
      if (!target) continue;
      if (forBrowser(target)) {
        const taken = names.replace(/[{}]/g, '').split(',').map((part) => part.trim());
        wrong.push(...taken.filter((part) => /^[a-z]/.test(part) && !part.startsWith('type ')).map((part) => `${path.relative(SRC, file)}: ${part}`));
      } else if (!seen.has(target)) {
        seen.add(target);
        waiting.push(target);
      }
    }
  }
  expect(seen.size).toBeGreaterThan(30);
  expect(wrong).toEqual([]);
});
