#!/usr/bin/env node
/**
 * HANYYM agent context pack.
 *
 * Builds a compact, deterministic context bundle for an agent task from the
 * Obsidian vault: structural rules + live progress memory.
 *
 * Usage:
 *   node scripts/agent-context.mjs --task "implement payroll lock"
 *   node scripts/agent-context.mjs --task "cn minref" --budget 12000
 *   node scripts/agent-context.mjs --task "rls" --json
 */

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const VAULT = process.env.HANYYM_VAULT || path.join(ROOT, 'Hanym-Vault');
const PROGRESS = process.env.HANYYM_PROGRESS_DIR || path.join(VAULT, '06-AGENT-MEMORY');

const ENTRYPOINT = path.join(VAULT, '00-MOC', '00-INDEX-HANYYM.md');
const STATE = path.join(PROGRESS, '00-CURRENT-STATE.md');

const ALWAYS = [
  '00-INDEX-HANYYM',
  '00-CURRENT-STATE',
  '02-KONTRAK-FORMULA-FINANSIAL',
  '01-ERD-DAN-RELASI-TABEL',
  '03-PROTOKOL-BACA-OBSIDIAN',
  '04-PROTOKOL-LOG-PROGRESS',
  '01-AI-CODING-GUARDRAILS',
];

const KEYWORDS = {
  sp: ['02-ALUR-SLOT-DEMO-DAN-SP', '01-MODUL-PENJUALAN-VALUE', '03-STATE-MACHINE-STATUS'],
  slot: ['02-ALUR-SLOT-DEMO-DAN-SP', '02-MODUL-GUDANG-STOK-3-WARNA'],
  demo: ['02-ALUR-SLOT-DEMO-DAN-SP', '01-MATRIKS-6-PERAN-RBAC'],
  omzet: ['01-MODUL-PENJUALAN-VALUE', '02-KONTRAK-FORMULA-FINANSIAL'],
  value: ['01-MODUL-PENJUALAN-VALUE', '01-MAPPING-EXCEL-NOVEMBER'],
  harga: ['01-MODUL-PENJUALAN-VALUE'],
  stok: ['02-MODUL-GUDANG-STOK-3-WARNA', '01-ERD-DAN-RELASI-TABEL'],
  gudang: ['02-MODUL-GUDANG-STOK-3-WARNA', '01-MATRIKS-6-PERAN-RBAC'],
  warehouse: ['02-MODUL-GUDANG-STOK-3-WARNA', '01-MATRIKS-6-PERAN-RBAC'],
  rls: ['01-MATRIKS-6-PERAN-RBAC', '01-ERD-DAN-RELASI-TABEL', '01-AI-CODING-GUARDRAILS'],
  penagihan: ['03-MODUL-PENAGIHAN-PJT', '03-STATE-MACHINE-STATUS'],
  pjt: ['03-MODUL-PENAGIHAN-PJT', '03-STATE-MACHINE-STATUS'],
  angsuran: ['03-MODUL-PENAGIHAN-PJT'],
  cn: ['04-MODUL-CN-DAN-MINREF', '02-KONTRAK-FORMULA-FINANSIAL'],
  minref: ['04-MODUL-CN-DAN-MINREF', '05-MODUL-KASBON-3-LAJUR'],
  kasbon: ['05-MODUL-KASBON-3-LAJUR', '01-ERD-DAN-RELASI-TABEL'],
  payroll: ['06-MODUL-PAYROLL-DAN-CARRYOVER', '03-ALUR-CLOSING-2-MINGGUAN'],
  gaji: ['06-MODUL-PAYROLL-DAN-CARRYOVER'],
  carry: ['06-MODUL-PAYROLL-DAN-CARRYOVER', '03-ALUR-CLOSING-2-MINGGUAN'],
  closing: ['03-ALUR-CLOSING-2-MINGGUAN', '03-STATE-MACHINE-STATUS'],
  preclosing: ['03-ALUR-CLOSING-2-MINGGUAN', '04-MODUL-CN-DAN-MINREF', '05-MODUL-KASBON-3-LAJUR'],
  validasi: ['03-ALUR-CLOSING-2-MINGGUAN', '01-AI-CODING-GUARDRAILS'],
  jb: ['01-MODUL-PENJUALAN-VALUE', '02-MODUL-GUDANG-STOK-3-WARNA'],
  pending: ['01-MODUL-PENJUALAN-VALUE', '03-ALUR-CLOSING-2-MINGGUAN'],
  lock: ['03-ALUR-CLOSING-2-MINGGUAN', '03-STATE-MACHINE-STATUS'],
  arsip: ['07-MODUL-ARSIP-DRIVE', '01-ARSITEKTUR-TECH-STACK'],
  file: ['07-MODUL-ARSIP-DRIVE', '01-ARSITEKTUR-TECH-STACK'],
  ai: ['01-AI-CODING-GUARDRAILS', '00-ARSITEKTUR-AGENTIC-AI'],
  'no-ai': ['01-AI-CODING-GUARDRAILS', '01-ARSITEKTUR-TECH-STACK'],
  copilot: ['01-AI-CODING-GUARDRAILS', '01-ARSITEKTUR-TECH-STACK'],
  agent: ['00-ARSITEKTUR-AGENTIC-AI', '01-REGISTRY-AGEN-DAN-TANGGUNG-JAWAB'],
  agen: ['00-ARSITEKTUR-AGENTIC-AI', '01-REGISTRY-AGEN-DAN-TANGGUNG-JAWAB'],
  migrasi: ['01-MAPPING-EXCEL-NOVEMBER', '01-ERD-DAN-RELASI-TABEL'],
  excel: ['01-MAPPING-EXCEL-NOVEMBER'],
  import: ['01-MAPPING-EXCEL-NOVEMBER'],
  rbac: ['01-MATRIKS-6-PERAN-RBAC', '03-STATE-MACHINE-STATUS'],
  peran: ['01-MATRIKS-6-PERAN-RBAC'],
  status: ['03-STATE-MACHINE-STATUS'],
  audit: ['01-AI-CODING-GUARDRAILS', '03-STATE-MACHINE-STATUS'],
  guardrail: ['01-AI-CODING-GUARDRAILS'],
  kontrak: ['06-KONTRAK-KONTEKS-AGEN-LINTAS-TOOL'],
  progress: ['00-MEMORY-INDEX', '04-PROTOKOL-LOG-PROGRESS'],
  handoff: ['TEMPLATE-HANDOFF', '02-ORCHESTRASI-DAN-WORKFLOW'],
  assignment: ['TEMPLATE-ASSIGNMENT', '02-ORCHESTRASI-DAN-WORKFLOW'],
};

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else {
        out[key] = next;
        i += 1;
      }
    } else out._.push(token);
  }
  return out;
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

function splitFrontmatter(text) {
  if (!text.startsWith('---')) return { frontmatter: '', body: text };
  const end = text.indexOf('\n---', 3);
  if (end === -1) return { frontmatter: '', body: text };
  return { frontmatter: text.slice(3, end), body: text.slice(end + 4) };
}

function getField(frontmatter, key) {
  const match = frontmatter.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
  return match ? match[1].replace(/^["']|["']$/g, '') : '';
}

function scoreNote(body, tokens) {
  const lower = body.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (!token || token.length < 3) continue;
    const hits = lower.split(token).length - 1;
    if (hits) score += Math.min(hits, 12);
  }
  return score;
}

function snippet(body, tokens, maxLines = 40) {
  const lines = body.split('\n');
  const lowered = lines.map((l) => l.toLowerCase());
  const indexes = [];
  for (let i = 0; i < lowered.length; i += 1) {
    if (tokens.some((t) => t.length >= 3 && lowered[i].includes(t))) indexes.push(i);
  }
  if (!indexes.length) {
    return lines.filter((l) => l.trim()).slice(0, maxLines).join('\n');
  }
  const selected = new Set();
  for (const i of indexes.slice(0, 8)) {
    for (let d = -2; d <= 3; d += 1) {
      if (i + d >= 0 && i + d < lines.length) selected.add(i + d);
    }
  }
  return [...selected].sort((a, b) => a - b).slice(0, maxLines).map((i) => lines[i]).join('\n');
}

async function latestLogs(limit = 3) {
  const file = path.join(PROGRESS, '01-EXECUTION-LOG.md');
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    return { file: null, runs: [] };
  }
  const runs = [];
  const blocks = text.split(/^## (?=RUN-)/m).slice(1).reverse();
  for (const block of blocks) {
    const head = block.match(/^(RUN-\d{8}-\d{6}) — ([^\n]+)/);
    if (!head) continue;
    runs.push({
      run_id: head[1],
      agent: head[2].trim(),
      status: block.match(/\| Status \| `([A-Z_]+)` \|/)?.[1] ?? 'UNKNOWN',
      scope: block.match(/\| Scope \| ([^\n|]+) \|/)?.[1]?.trim()
        ?? block.split('### Ringkasan')[1]?.split('\n')[1]?.trim()
        ?? '—',
      summary: block.split('### Ringkasan')[1]?.split('\n')[1]?.trim() ?? '—',
      file: '01-EXECUTION-LOG',
    });
    if (runs.length >= limit) return { file: '01-EXECUTION-LOG', runs };
  }
  return { file: '01-EXECUTION-LOG', runs };
}

function tokensFor(task) {
  return String(task || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

async function buildContext(task, budget) {
  const files = await walk(VAULT);
  const docs = [];
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    const { frontmatter, body } = splitFrontmatter(text);
    docs.push({
      stem: path.basename(file, '.md'),
      relative: path.relative(VAULT, file),
      title: getField(frontmatter, 'title') || path.basename(file, '.md'),
      category: getField(frontmatter, 'category'),
      body,
    });
  }

  const tokens = tokensFor(task);
  const pinned = new Set(ALWAYS);
  for (const token of tokens) {
    for (const title of KEYWORDS[token] ?? []) pinned.add(title);
  }

  const ranked = docs
    .filter((d) => !pinned.has(d.stem))
    .map((d) => ({ ...d, score: scoreNote(d.body, tokens) }))
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score);

  const ordered = [
    ...docs.filter((d) => pinned.has(d.stem)),
    ...ranked,
  ];

  const logs = await latestLogs(3);
  const sections = [];
  let used = 0;

  for (const doc of ordered) {
    const excerpt = snippet(doc.body, tokens, 36);
    const block = [
      `## NOTE: ${doc.stem}`,
      `path: HANYYM-Vault/${doc.relative}`,
      `category: ${doc.category}`,
      '',
      excerpt,
      '',
    ].join('\n');
    if (used + block.length > budget) break;
    used += block.length;
    sections.push(block);
  }

  const header = [
    '# HANYYM CONTEXT PACK',
    `task: ${task}`,
    `generated_for: ${process.env.HANYYM_AGENT_NAME || 'agent'}`,
    '',
    '## MANDATORY RULES (summary)',
    '- No Base44 / no-code. Custom full-stack.',
    '- Money is integer rupiah (bigint) / NUMERIC(15,2); never float.',
    '- Every query filters warehouse_id (OWNER excepted).',
    '- Financial mutations run inside ACID transaction + row lock.',
    '- CN unique per (closing_id, sp_id); MINREF split 50:50.',
    '- Carry-over deficit is never deleted; LOCKED payroll is immutable.',
    '- No AI runtime in the app: no LLM/OCR/embedding/copilot SDK or route; validations are deterministic TS + SQL.',
    '- Pre-closing gate: CN duplicate, MINREF 50:50 split, PENDING_SP past JB date, cross-month kasbon.',
    '- Every run writes a progress log.',
    '',
    '## AUTHORITY ORDER',
    '02-KONTRAK-FORMULA-FINANSIAL > 01-ERD-DAN-RELASI-TABEL > modul operasional > alur > arsitektur > log',
    '',
    '## BENCHMARK 30 NOVEMBER',
    'C1: gross 188.800.000 - CN 17.920.000 = 170.880.000; incentive 17.942.400',
    'C2: gross 77.200.000 - CN 700.000 = 76.500.000; incentive 8.032.500',
    'Asep C1 -10.517.600 | Bu Sri C1 10.512.400',
    'Asep combined -4.296.100 | Bu Sri combined 17.949.900',
    'CN correction (SP 6870): CN 16.660.000 -> Asep -4.163.800 | Bu Sri 18.082.200',
    '',
    '## RECENT RUNS',
    ...(logs.runs.length
      ? logs.runs.map((r) => `- ${r.run_id} [${r.status}] ${r.agent}: ${r.scope}`)
      : ['- belum ada log']),
    '',
    '## REQUIRED NEXT STEPS',
    '1. State the "Konteks Dipahami" (notes read + key rules) before editing.',
    '2. Respect scope.files; stop if the task needs files outside it.',
    '3. Verify: typecheck, lint, unit, benchmark, RLS as relevant.',
    '4. Write progress log: node scripts/progress-log.mjs log ...',
    '',
    '---',
    '',
  ].join('\n');

  return {
    task,
    budget,
    notes: ordered.map((d) => d.stem),
    used_bytes: used,
    markdown: header + sections.join('\n'),
    logs: logs.runs,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const task = args.task && args.task !== true ? String(args.task) : args._.join(' ');
  if (!task) {
    console.error('Gunakan: node scripts/agent-context.mjs --task "<deskripsi tugas>"');
    process.exitCode = 2;
    return;
  }
  const budget = Number(args.budget && args.budget !== true ? args.budget : 16000);

  try {
    await readFile(ENTRYPOINT, 'utf8');
    await readFile(STATE, 'utf8');
  } catch (error) {
    console.error('Boot gagal: index atau 00-CURRENT-STATE tidak ditemukan. Berhenti, jangan mengarang konteks.');
    console.error(String(error.message || error));
    process.exitCode = 1;
    return;
  }

  const context = await buildContext(task, budget);

  if (args.json) {
    console.log(JSON.stringify(context, null, 2));
    return;
  }

  console.log(context.markdown);
  console.log(`<!-- notes=${context.notes.length} bytes=${context.used_bytes}/${context.budget} -->`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
