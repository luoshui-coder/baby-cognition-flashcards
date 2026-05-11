#!/usr/bin/env node

import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';

const rootDir = process.cwd();
const manifestPath = path.join(rootDir, 'generated-images-manifest.json');

function usage() {
  console.error('Usage: node scripts/import-generated-image.mjs <word> <source_png>');
  process.exit(1);
}

const [word, sourcePath] = process.argv.slice(2);
if (!word || !sourcePath) usage();

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const item = manifest.items.find((candidate) => candidate.word === word);
if (!item) {
  throw new Error(`No manifest item found for word: ${word}`);
}

if (!existsSync(sourcePath)) {
  throw new Error(`Source image does not exist: ${sourcePath}`);
}

const targetPath = path.join(rootDir, item.file);
await copyFile(sourcePath, targetPath);
execFileSync('sips', ['-z', '1024', '1024', targetPath], { stdio: 'ignore' });

item.status = 'generated';
item.generatedAt = new Date().toISOString();
item.source = 'codex-imagegen';
delete item.error;
delete item.failedAt;

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`${word} -> ${item.file}`);
