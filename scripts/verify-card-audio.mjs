#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const rootDir = process.cwd();
const cardsPath = path.join(rootDir, 'data', 'cards.ts');
const manifestPath = path.join(rootDir, 'data', 'audio-manifest.json');
const welcomeText = '欢迎来到宝宝认知世界！';
const fixedPrompts = [welcomeText, '找一找', '找到了', '再看看'];

function parseCards(source) {
  return [...source.matchAll(/\{ word: '([^']+)', image: '[^']+' \}/g)].map((match) => match[1]);
}

function createFingerprint(text, config) {
  return createHash('sha256')
    .update(JSON.stringify({ text, ...config }))
    .digest('hex')
    .slice(0, 16);
}

function isWave(buffer) {
  return buffer.length >= 44
    && buffer.subarray(0, 4).toString('ascii') === 'RIFF'
    && buffer.subarray(8, 12).toString('ascii') === 'WAVE';
}

async function main() {
  const cardsSource = await readFile(cardsPath, 'utf8');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const config = manifest.config;
  const entries = manifest.entries ?? {};
  const expectedTexts = Array.from(new Set([...fixedPrompts, ...parseCards(cardsSource)]));
  const errors = [];
  const seenPaths = new Set();

  if (!config || config.format !== 'wav') {
    errors.push(`Audio manifest config.format must be wav, found ${config?.format ?? 'missing'}.`);
  }

  for (const text of expectedTexts) {
    const entry = entries[text];
    if (!entry) {
      errors.push(`Missing audio manifest entry: ${text}`);
      continue;
    }

    const expectedFingerprint = createFingerprint(text, config);
    if (entry.fingerprint !== expectedFingerprint) {
      errors.push(`Audio fingerprint mismatch for ${text}: expected ${expectedFingerprint}, found ${entry.fingerprint ?? 'missing'}.`);
    }

    if (!entry.path?.startsWith('/audio/') || !entry.path.endsWith('.wav')) {
      errors.push(`Invalid audio path for ${text}: ${entry.path ?? 'missing'}`);
      continue;
    }

    if (seenPaths.has(entry.path)) {
      errors.push(`Duplicate audio path: ${entry.path}`);
    }
    seenPaths.add(entry.path);

    const absolutePath = path.join(rootDir, 'public', entry.path);
    try {
      const fileStat = await stat(absolutePath);
      if (fileStat.size <= 44) {
        errors.push(`Audio file is too small for ${text}: public${entry.path}`);
      }

      const buffer = await readFile(absolutePath);
      if (!isWave(buffer)) {
        errors.push(`Audio file is not a WAV file for ${text}: public${entry.path}`);
      }
    } catch {
      errors.push(`Missing audio file for ${text}: public${entry.path}`);
    }
  }

  const extraEntries = Object.keys(entries).filter((text) => !expectedTexts.includes(text));
  if (extraEntries.length > 0) {
    errors.push(`Audio manifest has ${extraEntries.length} extra entr${extraEntries.length === 1 ? 'y' : 'ies'}.`);
  }

  console.log(`Expected audio entries: ${expectedTexts.length}`);
  console.log(`Audio manifest entries: ${Object.keys(entries).length}`);
  console.log(`Audio files referenced: ${seenPaths.size}`);

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`[error] ${error}`);
    }
    process.exit(1);
  }

  console.log('Audio manifest and WAV files are valid.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
