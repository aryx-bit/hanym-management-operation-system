#!/usr/bin/env node
/**
 * CI Gate: lint:no-ai (DEC-006 & 01-AI-CODING-GUARDRAILS.md)
 * Memastikan tidak ada SDK AI, route /ai, prompt sistem, OCR LLM, atau tabel AI di aplikasi.
 */

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FORBIDDEN_PACKAGES = [
  'openai',
  '@anthropic-ai/sdk',
  '@google/generative-ai',
  '@google/genai',
  'ai',
  '@ai-sdk/openai',
  '@ai-sdk/anthropic',
  'langchain',
  '@langchain/core',
  'llamaindex',
  'ollama',
  'groq-sdk',
  '@openrouter/ai-sdk-provider',
  'chromadb',
  '@pinecone-database/pinecone',
  '@qdrant/js-client-rest',
  'tesseract.js',
];

const FORBIDDEN_CODE_PATTERNS = [
  { regex: /\bfrom\s+['"](openai|@anthropic-ai\/sdk|ai|langchain|llamaindex|ollama|groq-sdk)['"]/, reason: 'Import SDK AI terlarang' },
  { regex: /\b(ai_call_log|prompt_log|embedding_store)\b/, reason: 'Tabel/entitas AI terlarang' },
  { regex: /\/api\/ai(\/|$|['"])/, reason: 'Route /api/ai terlarang di aplikasi' },
];

async function walk(dir, files = []) {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    if (['node_modules', '.next', 'dist', '.git', 'HANYYM-Vault', 'docs'].includes(entry.name)) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, files);
    } else {
      files.push(full);
    }
  }
  return files;
}

async function main() {
  const violations = [];
  const targets = [
    path.join(ROOT, 'package.json'),
    ...(await walk(path.join(ROOT, 'apps'))),
    ...(await walk(path.join(ROOT, 'packages'))),
  ];

  for (const file of targets) {
    const rel = path.relative(ROOT, file);
    if (rel.replace(/\\/g, '/').match(/(^|\/)app\/(api\/)?ai(\/|$)/)) {
      violations.push(`${rel}: Direktori route /ai terlarang`);
    }

    if (file.endsWith('package.json')) {
      const pkg = JSON.parse(await readFile(file, 'utf8'));
      const deps = {
        ...(pkg.dependencies ?? {}),
        ...(pkg.devDependencies ?? {}),
        ...(pkg.peerDependencies ?? {}),
      };
      for (const name of Object.keys(deps)) {
        if (FORBIDDEN_PACKAGES.includes(name) || name.startsWith('@ai-sdk/') || name.startsWith('@langchain/')) {
          violations.push(`${rel}: Dependency AI terlarang "${name}"`);
        }
      }
      continue;
    }

    if (/\.(ts|tsx|js|mjs|sql)$/.test(file)) {
      const content = await readFile(file, 'utf8');
      for (const rule of FORBIDDEN_CODE_PATTERNS) {
        if (rule.regex.test(content)) {
          violations.push(`${rel}: ${rule.reason}`);
        }
      }
    }
  }

  if (violations.length > 0) {
    console.error('GAGAL lint:no-ai — Ditemukan pelanggaran DEC-006 (Nol AI Runtime):');
    for (const v of violations) console.error(`  - ${v}`);
    process.exitCode = 1;
    return;
  }

  console.log(`LULUS lint:no-ai — ${targets.length} file diperiksa, 0 dependency/route AI ditemukan.`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
