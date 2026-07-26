#!/usr/bin/env node

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const rootDir = process.cwd();
const manifestPath = path.join(rootDir, 'generated-images-manifest.json');
const maxAttempts = 3;
const retryDelayMs = 3000;
const requiredModel = 'gpt-image-2';
const requiredSize = '1024x1024';
const requiredOutputFormat = 'png';
const generatedSource = `openai:${requiredModel}`;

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
    onlyNonGptImage2: false,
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
    } else if (arg === '--only-non-gpt-image-2') {
      args.onlyNonGptImage2 = true;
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

  if (args.onlyNonGptImage2) {
    items = items.filter((item) => item.model !== requiredModel || item.source !== generatedSource);
  }

  items = items.filter((item) => {
    const targetPath = path.join(rootDir, item.file);
    if (args.force) return true;
    if (args.onlyNonGptImage2) return true;
    return !existsSync(targetPath) || item.status !== 'generated';
  });

  if (args.limit !== null) {
    items = items.slice(0, args.limit);
  }

  return items;
}

function assertManifestConfig(manifest) {
  const errors = [];
  if (manifest.model !== requiredModel) {
    errors.push(`manifest.model must be ${requiredModel}, found ${manifest.model}`);
  }
  if (manifest.size !== requiredSize) {
    errors.push(`manifest.size must be ${requiredSize}, found ${manifest.size}`);
  }
  if (manifest.output_format !== requiredOutputFormat) {
    errors.push(`manifest.output_format must be ${requiredOutputFormat}, found ${manifest.output_format}`);
  }

  if (errors.length > 0) {
    throw new Error(errors.join('\n'));
  }
}

function readPngDimensions(buffer) {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(pngSignature)) {
    throw new Error('Generated image is not a PNG file.');
  }

  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function assertGeneratedImage(buffer, item) {
  const { width, height } = readPngDimensions(buffer);
  if (width !== 1024 || height !== 1024) {
    throw new Error(`Generated image for ${item.categoryName} / ${item.word} must be 1024x1024, found ${width}x${height}.`);
  }

  return { width, height };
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

  const { width, height } = assertGeneratedImage(imageBuffer, item);

  const targetPath = path.join(rootDir, item.file);
  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, imageBuffer);

  item.status = 'generated';
  item.generatedAt = new Date().toISOString();
  item.source = generatedSource;
  item.model = manifest.model;
  item.width = width;
  item.height = height;
  item.outputFormat = manifest.output_format;
  delete item.error;
  delete item.failedAt;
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
  assertManifestConfig(manifest);
  const items = selectItems(manifest, args);

  console.log(`Selected ${items.length} image(s).`);
  if (args.dryRun) {
    for (const item of items) {
      console.log(`[dry-run] ${item.categoryName} / ${item.word} -> ${item.file}`);
    }
    return;
  }

  if (items.length > 0 && !process.env.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is not set. Refusing to modify image files or manifest.');
  }

  for (const item of items) {
    const targetPath = path.join(rootDir, item.file);
    if (!args.force && !args.onlyNonGptImage2 && existsSync(targetPath)) {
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
