#!/usr/bin/env node

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const rootDir = process.cwd();
const cardsPath = path.join(rootDir, 'data/cards.ts');
const manifestPath = path.join(rootDir, 'generated-images-manifest.json');
const requiredSize = '1024x1024';
const requiredOutputFormat = 'png';
const allowedGeneratedSources = new Set(['codex-imagegen', 'codex-imagegen-builtin']);

function parseArgs(argv) {
  return {
    allowPending: argv.includes('--allow-pending'),
    strictImages: argv.includes('--strict-images'),
    requireGptImage2: argv.includes('--require-gpt-image-2'),
    requireGeneratedImages: argv.includes('--require-generated-images') || argv.includes('--require-gpt-image-2'),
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

function readPngDimensions(buffer) {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(pngSignature)) {
    return null;
  }

  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cardsSource = await readFile(cardsPath, 'utf8');
  const categories = parseCards(cardsSource);
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const manifestItemsByFile = new Map(manifest.items.map((item) => [item.file.replace(/^public/, ''), item]));
  const manifestFiles = new Set(manifestItemsByFile.keys());
  const expectedCards = Number.isInteger(manifest.expectedCards) ? manifest.expectedCards : null;

  const errors = [];
  const warnings = [];
  let total = 0;

  const allSeenWords = new Set();

  if (args.requireGeneratedImages) {
    if (manifest.size !== requiredSize) {
      errors.push(`Image manifest size must be ${requiredSize}, found ${manifest.size}.`);
    }
    if (manifest.output_format !== requiredOutputFormat) {
      errors.push(`Image manifest output_format must be ${requiredOutputFormat}, found ${manifest.output_format}.`);
    }
  }

  for (const category of categories) {
    const categorySeenWords = new Set();
    for (const item of category.items) {
      total += 1;
      if (categorySeenWords.has(item.word)) {
        errors.push(`Duplicate word in ${category.name}: ${item.word}`);
      }
      categorySeenWords.add(item.word);

      if (allSeenWords.has(item.word)) {
        errors.push(`Duplicate word across categories: ${item.word}`);
      }
      allSeenWords.add(item.word);

      if (!item.image.startsWith('/images/')) {
        errors.push(`Invalid image path for ${item.word}: ${item.image}`);
        continue;
      }

      const relativePublicFile = item.image.replace('/images/', '/images/');
      const absolutePath = path.join(rootDir, 'public', relativePublicFile);
      const manifestItem = manifestItemsByFile.get(relativePublicFile);
      if (!manifestItem) {
        errors.push(`Missing image manifest item for ${category.name} / ${item.word}: public${relativePublicFile}`);
      }

      if (!existsSync(absolutePath)) {
        const isPlanned = manifestFiles.has(relativePublicFile);
        const message = `Missing image for ${category.name} / ${item.word}: public${relativePublicFile}`;
        if (args.allowPending && isPlanned) {
          warnings.push(message);
        } else {
          errors.push(message);
        }
        continue;
      }

      if (args.strictImages) {
        const imageBuffer = await readFile(absolutePath);
        const dimensions = readPngDimensions(imageBuffer);
        if (!dimensions) {
          errors.push(`Image is not a PNG file: public${relativePublicFile}`);
        } else if (dimensions.width !== 1024 || dimensions.height !== 1024) {
          errors.push(`Image must be 1024x1024: public${relativePublicFile} is ${dimensions.width}x${dimensions.height}`);
        }
      }

      if (args.requireGeneratedImages && manifestItem) {
        if (manifestItem.status !== 'generated') {
          errors.push(`Image is not marked generated: ${category.name} / ${item.word}`);
        }
        if (!allowedGeneratedSources.has(manifestItem.source)) {
          errors.push(`Image source must be codex imagegen: ${category.name} / ${item.word} has source=${manifestItem.source || 'missing'}`);
        }
        if (manifestItem.source === 'codex-local-svg-fallback') {
          errors.push(`Image is still a local SVG fallback: ${category.name} / ${item.word}`);
        }
        if (
          (manifestItem.width !== undefined || manifestItem.height !== undefined)
          && (manifestItem.width !== 1024 || manifestItem.height !== 1024)
        ) {
          errors.push(`Image manifest dimensions must be 1024x1024 when present: ${category.name} / ${item.word} has ${manifestItem.width || 'missing'}x${manifestItem.height || 'missing'}`);
        }
        if (manifestItem.outputFormat !== undefined && manifestItem.outputFormat !== 'png') {
          errors.push(`Image manifest outputFormat must be png when present: ${category.name} / ${item.word} has ${manifestItem.outputFormat || 'missing'}`);
        }
      }
    }
  }

  if (expectedCards !== null && total !== expectedCards) {
    errors.push(`Expected ${expectedCards} cards, found ${total}.`);
  }

  console.log(`Categories: ${categories.length}`);
  console.log(`Cards: ${total}`);
  console.log(`Planned generated images: ${manifest.items.length}`);
  if (args.strictImages) {
    console.log('Strict image checks: PNG 1024x1024.');
  }
  if (args.requireGeneratedImages) {
    console.log(`Required image sources: ${[...allowedGeneratedSources].join(', ')}.`);
  }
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
