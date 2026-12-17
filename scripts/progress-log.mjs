#!/usr/bin/env node
/**
 * HANYYM progress logger.
 *
 * Usage:
 *   node scripts/progress-log.mjs log --agent builder --scope "..." --status DONE --summary "..."
 *   node scripts/progress-log.mjs check
 *
 * Writes:
 *   Hanym-Vault/06-AGENT-MEMORY/01-EXECUTION-LOG.md   (append-only)
 *   Hanym-Vault/06-AGENT-MEMORY/00-CURRENT-STATE.md      (dashboard, markers)
 */

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const VAULT = process.env.HANYYM_VAULT || path.join(ROOT, 'Hanym-Vault');
const PROGRESS = process.env.HANYYM_PROGRESS_DIR || path.join(VAULT, '06-AGENT-MEMORY');
const STATE_FILE = path.join(PROGRESS, '00-CURRENT-STATE.md');
const EXEC_LOG = path.join(PROGRESS, '01-EXECUTION-LOG.md');

const STATUSES = new Set([
  'PLANNED', 'IN_PROGRESS', 'BLOCKED', 'DONE', 'FAILED', 'ROLLED_BACK', 'CANCELLED',
]);

const REQUIRED_FM = [
  'id', 'title', 'category', 'status', 'depends_on',
  'feeds_into', 'tables_owned', 'roles_access',
];

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        out[key] = true;
      } else {
        out[key] = next;
        i += 1;
      }
    } else {
      out._.push(token);
    }
  }
  return out;
}

function jakartaNow(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const pick = (type) => parts.find((p) => p.type === type)?.value ?? '00';
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const hour = pick('hour');
  const minute = pick('minute');
  const second = pick('second');
  return {
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}`,
    timeFull: `${hour}:${minute}:${second}`,
    stamp: `${year}${month}${day}-${hour}${minute}${second}`,
  };
}

function cleanCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim();
}

function bullets(value) {
  if (!value || value === true) return '- —';
  const items = String(value).split(',').map((s) => s.trim()).filter(Boolean);
  return items.length ? items.map((s) => `- \`${s}\``).join('\n') : '- —';
}

function wikilinks(value) {
  if (!value || value === true) return '- —';
  const items = String(value).split(',').map((s) => s.trim()).filter(Boolean);
  return items.length ? items.map((s) => `- [[${s}]]`).join('\n') : '- —';
}

function executionFrontmatter() {
  return `---
id: "01-execution-log"
title: "01 — Execution Log (Append-Only)"
category: "PROGRESS"
status: "living"
depends_on:
  - "00-MEMORY-INDEX"
  - "04-PROTOKOL-LOG-PROGRESS"
feeds_into:
  - "00-CURRENT-STATE"
tables_owned: []
roles_access:
  - OWNER
  - ADMIN
---

# Execution Log

> Append-only. Setiap run agen menambahkan satu bagian. Jangan menghapus entri lama.
`;
}

async function ensureExecutionLog() {
  try {
    const existing = await readFile(EXEC_LOG, 'utf8');
    return { file: EXEC_LOG, content: existing };
  } catch {
    const content = executionFrontmatter();
    await writeFile(EXEC_LOG, content, 'utf8');
    return { file: EXEC_LOG, content };
  }
}

function buildEntry(opts, now) {
  const runId = opts.run && opts.run !== true
    ? String(opts.run)
    : `RUN-${now.stamp}`;
  const agent = opts.agent && opts.agent !== true ? opts.agent : (process.env.HANYYM_AGENT_NAME || 'agent');
  const phase = opts.phase && opts.phase !== true ? String(opts.phase).toUpperCase() : 'EXECUTE';
  const status = opts.status && opts.status !== true ? String(opts.status).toUpperCase() : 'DONE';
  const scope = opts.scope && opts.scope !== true ? opts.scope : (opts.summary && opts.summary !== true ? opts.summary : '—');
  const summary = opts.summary && opts.summary !== true ? opts.summary : '—';

  return {
    runId,
    status,
    markdown: `
## ${runId} — ${agent}

| Field | Nilai |
|---|---|
| Run ID | \`${runId}\` |
| Agent | \`${agent}\` |
| Phase | \`${phase}\` |
| Status | \`${status}\` |
| Waktu | ${now.date} ${now.time} WIB |
| Scope | ${cleanCell(scope)} |

### Ringkasan
${cleanCell(summary)}

### File Berubah
${bullets(opts.files)}

### Validasi
${bullets(opts.tests)}

### Keputusan
${opts.decision && opts.decision !== true ? `- ${cleanCell(opts.decision)}` : '- —'}

### Berikutnya
${opts.next && opts.next !== true ? `- ${cleanCell(opts.next)}` : '- —'}

### Tautan
${wikilinks(opts.links)}

---
`,
  };
}

async function collectRuns(limit = 10) {
  let text;
  try {
    text = await readFile(EXEC_LOG, 'utf8');
  } catch {
    return [];
  }

  const runs = [];
  const blocks = text.split(/^## (?=RUN-)/m).slice(1).reverse();
  for (const block of blocks) {
    const head = block.match(/^(RUN-\d{8}-\d{6}) — ([^\n]+)/);
    if (!head) continue;
    const status = block.match(/\| Status \| `([A-Z_]+)` \|/)?.[1] ?? 'UNKNOWN';
    const scope = block.match(/\| Scope \| ([^\n|]+) \|/)?.[1]?.trim()
      ?? block.split('### Ringkasan')[1]?.split('\n')[1]?.trim()
      ?? '—';
    const id = head[1];
    const time = `${id.slice(4, 8)}-${id.slice(8, 10)}-${id.slice(10, 12)} ${id.slice(13, 15)}:${id.slice(15, 17)}`;
    runs.push({ id, agent: head[2].trim(), status, scope, time });
    if (runs.length >= limit) return runs;
  }
  return runs;
}

function latestBlock(runs) {
  const rows = runs.map((r) =>
    `| ${r.time} | \`${r.id}\` | ${cleanCell(r.agent)} | \`${r.status}\` | ${cleanCell(r.scope)} |`);
  return [
    '| Waktu | Run | Agent | Status | Ringkasan |',
    '|---|---|---|---|---|',
    ...rows,
  ].join('\n');
}

async function updateState(runs, now) {
  let text;
  try {
    text = await readFile(STATE_FILE, 'utf8');
  } catch {
    text = `---
id: "00-current-state"
title: "STATE — Kondisi Kerja Agen"
category: "PROGRESS"
status: "living"
depends_on:
  - "00-MEMORY-INDEX"
  - "04-PROTOKOL-LOG-PROGRESS"
feeds_into:
  - "01-EXECUTION-LOG"
tables_owned: []
roles_access:
  - OWNER
  - ADMIN
---

# STATE — Kondisi Kerja Agen

## Run Terakhir

<!-- LATEST:START -->
<!-- LATEST:END -->
`;
  }

  const block = latestBlock(runs);
  if (text.includes('<!-- LATEST:START -->') && text.includes('<!-- LATEST:END -->')) {
    text = text.replace(
      /<!-- LATEST:START -->[\s\S]*?<!-- LATEST:END -->/,
      `<!-- LATEST:START -->\n${block}\n<!-- LATEST:END -->`,
    );
  } else {
    text += `\n\n<!-- LATEST:START -->\n${block}\n<!-- LATEST:END -->\n`;
  }

  text = text.replace(
    /^\| Terakhir diperbarui \|.*\|$/m,
    `| Terakhir diperbarui | ${now.date} ${now.time} WIB |`,
  );

  await writeFile(STATE_FILE, text, 'utf8');
}

async function walk(dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.obsidian') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

function stripCode(text) {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '');
}

async function check() {
  const problems = [];
  const files = await walk(VAULT);
  const stems = new Set(files.map((f) => path.basename(f, '.md')));
  const inbound = new Map(files.map((f) => [path.basename(f, '.md'), 0]));

  for (const file of files) {
    const text = await readFile(file, 'utf8');
    if (!text.startsWith('---')) {
      problems.push(`${path.relative(VAULT, file)}: tidak ada frontmatter`);
    } else {
      const fm = text.split('---', 3)[1] ?? '';
      const missing = REQUIRED_FM.filter((key) => !new RegExp(`^${key}:`, 'm').test(fm));
      if (missing.length) problems.push(`${path.relative(VAULT, file)}: frontmatter kurang ${missing.join(', ')}`);
    }

    const self = path.basename(file, '.md');
    const linkText = stripCode(text);
    for (const match of linkText.matchAll(/\[\[([^\]|#]+)/g)) {
      const target = match[1].trim();
      if (!stems.has(target)) {
        problems.push(`${path.relative(VAULT, file)}: broken link [[${target}]]`);
      } else if (target !== self) {
        inbound.set(target, (inbound.get(target) ?? 0) + 1);
      }
    }
  }

  const orphans = [...inbound.entries()].filter(([, count]) => count === 0).map(([name]) => name);

  const formula = path.join(VAULT, '03-DATABASE-DAN-FORMULA', '02-KONTRAK-FORMULA-FINANSIAL.md');
  const expected = ['170.880.000', '17.942.400', '76.500.000', '8.032.500', '−4.296.100', '17.949.900'];
  try {
    const text = await readFile(formula, 'utf8');
    for (const value of expected) {
      if (!text.includes(value)) problems.push(`benchmark hilang: ${value}`);
    }
  } catch {
    problems.push('kontrak formula tidak ditemukan');
  }

  console.log('HANYYM vault check');
  console.log(`- vault        : ${VAULT}`);
  console.log(`- notes        : ${files.length}`);
  console.log(`- orphans      : ${orphans.length}${orphans.length ? ` (${orphans.join(', ')})` : ''}`);
  console.log(`- problems     : ${problems.length}`);
  for (const problem of problems) console.log(`  ! ${problem}`);

  if (problems.length) process.exitCode = 1;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0] ?? 'log';

  if (command === 'check') {
    await check();
    return;
  }

  if (command !== 'log') {
    console.error(`Perintah tidak dikenal: ${command}. Gunakan 'log' atau 'check'.`);
    process.exitCode = 2;
    return;
  }

  const status = args.status && args.status !== true ? String(args.status).toUpperCase() : 'DONE';
  if (!STATUSES.has(status)) {
    console.error(`Status tidak valid: ${status}. Pilihan: ${[...STATUSES].join(', ')}`);
    process.exitCode = 2;
    return;
  }
  if (!args.summary || args.summary === true) {
    console.error('--summary wajib diisi.');
    process.exitCode = 2;
    return;
  }

  const now = jakartaNow();
  await mkdir(PROGRESS, { recursive: true });

  const { file, content } = await ensureExecutionLog();
  const entry = buildEntry({ ...args, status }, now);
  const separator = content.endsWith('\n') ? '\n' : '\n\n';
  await writeFile(file, content + separator + entry.markdown, 'utf8');

  const runs = await collectRuns();
  await updateState(runs, now);

  console.log(`Logged ${entry.runId} -> ${path.relative(ROOT, file)}`);
  console.log(`State updated -> ${path.relative(ROOT, STATE_FILE)}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
