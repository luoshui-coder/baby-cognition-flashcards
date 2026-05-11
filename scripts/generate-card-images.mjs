#!/usr/bin/env node

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const rootDir = process.cwd();
const manifestPath = path.join(rootDir, 'generated-images-manifest.json');
const maxAttempts = 3;
const retryDelayMs = 3000;

async function loadLocalEnv() {
  for (const filename of ['.env.local', '.env']) {
    const envPath = path.join(rootDir, filename);
    if (!existsSync(envPath)) continue;

    const raw = await readFile(envPath, 'utf8');
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const separator = trimmed.indexOf('=');
      if (separator === -1) continue;
      const key = trimmed.slice(0, separator).trim();
      const value = trimmed.slice(separator + 1).trim().replace(/^['"]|['"]$/g, '');
      if (key && process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}

function parseArgs(argv) {
  const args = {
    category: null,
    limit: null,
    force: false,
    dryRun: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--category') {
      args.category = argv[i + 1];
      i += 1;
    } else if (arg === '--limit') {
      args.limit = Number(argv[i + 1]);
      i += 1;
    } else if (arg === '--force') {
      args.force = true;
    } else if (arg === '--dry-run') {
      args.dryRun = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (args.limit !== null && (!Number.isInteger(args.limit) || args.limit < 1)) {
    throw new Error('--limit must be a positive integer.');
  }

  return args;
}

async function loadManifest() {
  const raw = await readFile(manifestPath, 'utf8');
  return JSON.parse(raw);
}

async function saveManifest(manifest) {
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

function selectItems(manifest, args) {
  let items = manifest.items;
  if (args.category) {
    items = items.filter((item) => item.category === args.category);
  }

  items = items.filter((item) => {
    const targetPath = path.join(rootDir, item.file);
    if (args.force) return true;
    return !existsSync(targetPath) && item.status !== 'generated';
  });

  if (args.limit !== null) {
    items = items.slice(0, args.limit);
  }

  return items;
}

async function generateImage(item, manifest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not set.');
  }

  const response = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: manifest.model,
      prompt: item.prompt,
      size: manifest.size,
      quality: manifest.quality,
      output_format: manifest.output_format,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`OpenAI image generation failed: ${response.status} ${body}`);
  }

  const result = await response.json();
  const image = result.data?.[0];
  if (!image) {
    throw new Error('OpenAI image generation returned no image data.');
  }

  let imageBuffer;
  if (image.b64_json) {
    imageBuffer = Buffer.from(image.b64_json, 'base64');
  } else if (image.url) {
    const imageResponse = await fetch(image.url);
    if (!imageResponse.ok) {
      throw new Error(`Failed to download generated image: ${imageResponse.status}`);
    }
    imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
  } else {
    throw new Error('OpenAI image generation response has neither b64_json nor url.');
  }

  const targetPath = path.join(rootDir, item.file);
  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, imageBuffer);

  item.status = 'generated';
  item.generatedAt = new Date().toISOString();
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function generateImageWithRetry(item, manifest) {
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await generateImage(item, manifest);
      return;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (attempt === maxAttempts || message.includes('OPENAI_API_KEY is not set')) {
        throw error;
      }

      console.warn(`[retry] ${item.categoryName} / ${item.word}: attempt ${attempt} failed, retrying in ${retryDelayMs / 1000}s`);
      await wait(retryDelayMs);
    }
  }

  throw lastError;
}

async function main() {
  await loadLocalEnv();
  const args = parseArgs(process.argv.slice(2));
  const manifest = await loadManifest();
  const items = selectItems(manifest, args);

  console.log(`Selected ${items.length} image(s).`);
  if (args.dryRun) {
    for (const item of items) {
      console.log(`[dry-run] ${item.categoryName} / ${item.word} -> ${item.file}`);
    }
    return;
  }

  for (const item of items) {
    const targetPath = path.join(rootDir, item.file);
    if (!args.force && existsSync(targetPath)) {
      item.status = 'generated';
      item.generatedAt = item.generatedAt || new Date().toISOString();
      console.log(`[skip] ${item.file}`);
      continue;
    }

    try {
      console.log(`[generate] ${item.categoryName} / ${item.word}`);
      await generateImageWithRetry(item, manifest);
      await saveManifest(manifest);
      console.log(`[done] ${item.file}`);
    } catch (error) {
      item.status = 'failed';
      item.error = error instanceof Error ? error.message : String(error);
      item.failedAt = new Date().toISOString();
      await saveManifest(manifest);
      throw error;
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
