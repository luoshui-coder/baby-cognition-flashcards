import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

const rootDir = process.cwd();
const cardsPath = path.join(rootDir, 'data', 'cards.ts');
const manifestPath = path.join(rootDir, 'data', 'audio-manifest.json');
const audioDir = path.join(rootDir, 'public', 'audio');
const welcomeText = '欢迎来到宝宝认知世界！';
const requestTimeoutMs = 30000;
const maxRetries = 3;

const audioConfig = {
  model: 'mimo-v2.5-tts',
  voice: '冰糖',
  stylePrompt: [
    '请用柔和、亲切、富有童趣的中文普通话朗读。',
    '语速自然偏轻快，停顿自然，不要刻意拖长尾音，像正常人说话一样流畅。',
    '像幼儿园老师面对宝宝认知闪卡一样，温暖、清楚、轻快。',
    '只朗读目标文本，不添加额外说明。',
  ].join(''),
  format: 'wav',
};

async function main() {
  const apiKey = process.env.MIMO_API_KEY;
  if (!apiKey) {
    throw new Error('MIMO_API_KEY 未配置，无法生成音频。');
  }

  const texts = [welcomeText, ...await loadCardWords()];
  const uniqueTexts = Array.from(new Set(texts));

  await mkdir(audioDir, { recursive: true });

  const previousManifest = await loadManifest();
  const previousEntries = new Map(Object.entries(previousManifest.entries ?? {}));
  const nextEntries = {};

  let generated = 0;
  let reused = 0;

  for (const text of uniqueTexts) {
    const fingerprint = createFingerprint(text);
    const fileName = `${fingerprint}.${audioConfig.format}`;
    const relativePath = `/audio/${fileName}`;
    const absolutePath = path.join(audioDir, fileName);
    const targetExists = await fileExists(absolutePath);
    const canReuse = targetExists;

    if (!canReuse) {
      const audioBuffer = await synthesizeAudio(text, apiKey);
      await writeFile(absolutePath, audioBuffer);
      generated += 1;
      console.log(`generated ${text} -> ${relativePath}`);
    } else {
      reused += 1;
    }

    nextEntries[text] = {
      fingerprint,
      path: relativePath,
    };
  }

  const nextManifest = {
    generatedAt: new Date().toISOString(),
    config: audioConfig,
    entries: nextEntries,
  };

  await writeFile(manifestPath, `${JSON.stringify(nextManifest, null, 2)}\n`);
  console.log(`audio manifest updated: generated=${generated}, reused=${reused}, total=${uniqueTexts.length}`);
}

async function loadCardWords() {
  const source = await readFile(cardsPath, 'utf8');
  const sourceFile = ts.createSourceFile(cardsPath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const words = [];

  function visit(node) {
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === 'word') {
      if (ts.isStringLiteral(node.initializer)) {
        words.push(node.initializer.text);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return words;
}

async function loadManifest() {
  try {
    return JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch {
    return { entries: {} };
  }
}

function createFingerprint(text) {
  return createHash('sha256')
    .update(JSON.stringify({ text, ...audioConfig }))
    .digest('hex')
    .slice(0, 16);
}

async function fileExists(targetPath) {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function synthesizeAudio(text, apiKey) {
  let lastError;

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);

    try {
      const response = await fetch('https://api.xiaomimimo.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: audioConfig.model,
          messages: [
            {
              role: 'user',
              content: audioConfig.stylePrompt,
            },
            {
              role: 'assistant',
              content: text,
            },
          ],
          audio: {
            format: audioConfig.format,
            voice: audioConfig.voice,
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`小米语音合成失败：${response.status}`);
      }

      const payload = await response.json();
      const audioData = payload.choices?.[0]?.message?.audio?.data;

      if (!audioData) {
        throw new Error(`小米语音合成未返回音频：${text}`);
      }

      return Buffer.from(audioData, 'base64');
    } catch (error) {
      lastError = error;
      console.warn(`retry ${attempt}/${maxRetries} for ${text}`);
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`小米语音合成失败：${text}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
