import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export interface WorkspaceSnapshot {
  root: string;
  files: string[];
  skipped: number;
  characters: number;
  content: string;
}
const MAX_FILES = 60;
const MAX_FILE_BYTES = 48_000;
const MAX_TOTAL_CHARS = 250_000;
const EXCLUDED_DIRS = new Set([
  '.git', '.hg', '.svn', '.scimem', 'node_modules', '.next', '.cache', '.output',
  'dist', 'build', 'out', 'coverage', '.turbo', '.venv', 'venv',
  'vendor', 'target', '.pnpm-store', '.idea', '.vscode',
]);
const TEXT_EXTENSIONS = new Set([
  '.md', '.mdx', '.txt', '.rst', '.adoc', '.json', '.jsonc', '.yaml', '.yml',
  '.toml', '.ini', '.cfg', '.conf', '.ts', '.tsx', '.js', '.jsx', '.mjs',
  '.cjs', '.py', '.go', '.rs', '.java', '.kt', '.swift', '.c', '.h', '.cpp',
  '.hpp', '.cs', '.php', '.rb', '.sh', '.ps1', '.bat', '.html', '.htm',
  '.css', '.scss', '.sass', '.less', '.sql', '.graphql', '.gql', '.proto',
  '.xml', '.csv', '.ipynb', '.vue', '.svelte', '.astro',
]);
const EXCLUDED_NAMES = new Set(['.npmrc', '.mcp.json', 'mcp.json', 'settings.local.json', 'config.local.json', 'auth.json', 'credentials.json', 'secrets.json', 'cookies.json']);
const KNOWN_TEXT_NAMES = new Set([
  'README', 'README.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md',
  'Dockerfile', 'Makefile', 'Justfile', 'Procfile', 'LICENSE', 'NOTICE',
  'CODEOWNERS', '.gitignore', '.nvmrc', '.editorconfig',
]);
const SECRET_NAME = /(^|[._-])(secret|secrets|credential|credentials|token|tokens|password|private|private-key|keys?|api[-_.]?key|id_rsa|id_ed25519)([._-]|$)/i;
const PRIORITY = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'README.md', 'package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod'];

function excludedPath(path: string): boolean {
  const parts = path.split(/[\\/]/);
  if (parts.some(part => EXCLUDED_DIRS.has(part))) return true;
  const name = basename(path);
  if (EXCLUDED_NAMES.has(name) || name.startsWith('.env') || SECRET_NAME.test(name)) return true;
  if (/\.(pem|key|p12|pfx|crt|cer|sqlite|db|log|wasm|zip|gz|tar|7z|png|jpe?g|gif|webp|mp4|mp3|pdf|docx?|xlsx?|pptx?)$/i.test(name)) return true;
  return false;
}

function listWithGit(root: string): string[] | null {
  try {
    const output = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
      cwd: root, encoding: 'buffer', maxBuffer: 2_000_000, timeout: 2_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return output.toString('utf8').split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

function walk(root: string, current = ''): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(join(root, current), { withFileTypes: true })) {
    const path = current ? current + '/' + entry.name : entry.name;
    if (entry.isSymbolicLink() || excludedPath(path)) continue;
    if (entry.isDirectory()) result.push(...walk(root, path));
    else if (entry.isFile()) result.push(path);
  }
  return result;
}

function languageFor(path: string): string {
  const ext = extname(path).slice(1).toLowerCase();
  return ext === 'mdx' ? 'md' : ext === 'yml' ? 'yaml' : ext || 'text';
}

function priority(path: string): number {
  const index = PRIORITY.indexOf(path);
  if (index >= 0) return index;
  if (path.endsWith('/AGENTS.md') || path.endsWith('/CLAUDE.md')) return 1;
  if (path.startsWith('docs/')) return 10;
  if (path.startsWith('src/')) return 20;
  return 30;
}

/**
 * Capture a bounded, text-only workspace snapshot. Never follows symlinks,
 * never executes project files, and excludes credentials, generated output,
 * dependency trees and binary assets before reading content.
 */
export function collectWorkspace(inputRoot = process.cwd()): WorkspaceSnapshot {
  if (!inputRoot || !isAbsolute(inputRoot)) throw new Error('Workspace directory must be an absolute path');
  let root: string;
  try {
    root = realpathSync(resolve(inputRoot));
    if (!existsSync(root) || !lstatSync(root).isDirectory()) throw new Error();
  } catch {
    throw new Error('SCIMEM workspace directory does not exist or is not a directory');
  }

  const gitFiles = listWithGit(root);
  const candidates = gitFiles ?? walk(root);
  const ordered = [...new Set(candidates)]
    .filter(path => !excludedPath(path))
    .sort((a, b) => priority(a) - priority(b) || a.localeCompare(b));

  const files: string[] = [];
  const sections: string[] = [];
  let skipped = Math.max(0, candidates.length - ordered.length);
  let characters = 0;
  for (const path of ordered) {
    if (files.length >= MAX_FILES || characters >= MAX_TOTAL_CHARS) {
      skipped++;
      continue;
    }
    const extension = extname(path).toLowerCase();
    if (!TEXT_EXTENSIONS.has(extension) && !KNOWN_TEXT_NAMES.has(basename(path))) {
      skipped++;
      continue;
    }
    const absolute = resolve(root, path);
    const rel = relative(root, absolute);
    if (!rel || rel.startsWith('..' + sep) || isAbsolute(rel)) {
      skipped++;
      continue;
    }
    try {
      const info = lstatSync(absolute);
      if (!info.isFile() || info.isSymbolicLink() || info.size === 0 || info.size > MAX_FILE_BYTES) {
        skipped++;
        continue;
      }
      const real = realpathSync(absolute);
      const realRel = relative(root, real);
      if (!realRel || realRel.startsWith('..' + sep) || isAbsolute(realRel)) {
        skipped++;
        continue;
      }
      const buffer = readFileSync(real);
      if (buffer.includes(0)) {
        skipped++;
        continue;
      }
      let text = buffer.toString('utf8').replace(/\u0000/g, '').trim();
      if (!text) {
        skipped++;
        continue;
      }
      const remaining = MAX_TOTAL_CHARS - characters;
      if (text.length > remaining) text = text.slice(0, remaining);
      const section = '## ' + path + '\n\n```' + languageFor(path) + '\n' + text + '\n```';
      sections.push(section);
      files.push(path);
      characters += section.length;
    } catch {
      skipped++;
    }
  }
  const content = [
    '# SCIMEM workspace snapshot',
    'Root: ' + root,
    'Captured: ' + new Date().toISOString(),
    'Files: ' + files.length + ' · Skipped: ' + skipped,
    '',
    ...sections,
  ].join('\n\n').slice(0, MAX_TOTAL_CHARS);
  return { root, files, skipped, characters: content.length, content };
}
