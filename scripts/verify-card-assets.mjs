#!/usr/bin/env node

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const rootDir = process.cwd();
const cardsPath = path.join(rootDir, 'data/cards.ts');
const manifestPath = path.join(rootDir, 'generated-images-manifest.json');

function parseArgs(argv) {
  return {
    allowPending: argv.includes('--allow-pending'),
  };
}

function parseCards(source) {
  const categoryMatches = [...source.matchAll(/id: '([^']+)',\n\s+name: '([^']+)',[\s\S]*?items: \[([\s\S]*?)\n\s+\]/g)];
  return categoryMatches.map((match) => ({
    id: match[1],
    name: match[2],
    items: [...match[3].matchAll(/\{ word: '([^']+)', image: '([^']+)' \}/g)].map((itemMatch) => ({
      word: itemMatch[1],
      image: itemMatch[2],
    })),
  }));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cardsSource = await readFile(cardsPath, 'utf8');
  const categories = parseCards(cardsSource);
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const manifestFiles = new Set(manifest.items.map((item) => item.file.replace(/^public/, '')));

  const errors = [];
  const warnings = [];
  let total = 0;

  for (const category of categories) {
    const seenWords = new Set();
    for (const item of category.items) {
      total += 1;
      if (seenWords.has(item.word)) {
        errors.push(`Duplicate word in ${category.name}: ${item.word}`);
      }
      seenWords.add(item.word);

      if (!item.image.startsWith('/images/')) {
        errors.push(`Invalid image path for ${item.word}: ${item.image}`);
        continue;
      }

      const relativePublicFile = item.image.replace('/images/', '/images/');
      const absolutePath = path.join(rootDir, 'public', relativePublicFile);
      if (!existsSync(absolutePath)) {
        const isPlanned = manifestFiles.has(relativePublicFile);
        const message = `Missing image for ${category.name} / ${item.word}: public${relativePublicFile}`;
        if (args.allowPending && isPlanned) {
          warnings.push(message);
        } else {
          errors.push(message);
        }
      }
    }
  }

  if (total !== 210) {
    errors.push(`Expected 210 cards, found ${total}.`);
  }

  console.log(`Categories: ${categories.length}`);
  console.log(`Cards: ${total}`);
  console.log(`Planned generated images: ${manifest.items.length}`);
  if (warnings.length > 0) {
    console.log(`Pending images: ${warnings.length}`);
    for (const warning of warnings) {
      console.log(`[pending] ${warning}`);
    }
  }

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`[error] ${error}`);
    }
    process.exit(1);
  }

  console.log('Card data and image references are valid.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
