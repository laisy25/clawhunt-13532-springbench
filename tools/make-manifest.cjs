#!/usr/bin/env node
/*
 * Write MANIFEST.sha256 for the package (relative paths, SHA-256).
 * Excludes the manifest itself, .git, node_modules and temporary files.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'MANIFEST.sha256');
const skipDirs = new Set(['.git', 'node_modules', '.idea', '.vscode']);
const skipNames = new Set(['MANIFEST.sha256', 'Thumbs.db', '.DS_Store']);

function walk(dir, rel, files) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipNames.has(entry.name)) continue;
    const abs = path.join(dir, entry.name);
    const r = rel ? rel + '/' + entry.name : entry.name;
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      walk(abs, r, files);
    } else if (entry.isFile()) {
      if (entry.name.endsWith('.pyc')) continue;
      files.push({ abs, rel: r });
    }
  }
}

const files = [];
walk(root, '', files);
files.sort((a, b) => a.rel.localeCompare(b.rel));
const lines = [];
for (const f of files) {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(f.abs)).digest('hex');
  lines.push(hash + '  ' + f.rel);
}
fs.writeFileSync(out, lines.join('\n') + '\n', 'utf8');
console.log('wrote ' + out + ' (' + lines.length + ' files)');
