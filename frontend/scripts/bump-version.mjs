#!/usr/bin/env node
/**
 * Semantic version bumper for FreeGrim.
 *
 * Usage (from frontend/):
 *   npm run version:bump -- patch
 *   npm run version:bump -- minor
 *   npm run version:bump -- major
 *   npm run version:bump -- 1.2.3
 *
 * Keeps VERSION, frontend/package.json, frontend/package-lock.json,
 * backend/internal/version/version.go, and CHANGELOG.md in sync.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(frontendDir, '..');

const versionFile = path.join(repoRoot, 'VERSION');
const changelogFile = path.join(repoRoot, 'CHANGELOG.md');
const pkgFile = path.join(frontendDir, 'package.json');
const lockFile = path.join(frontendDir, 'package-lock.json');
const goVersionFile = path.join(repoRoot, 'backend/internal/version/version.go');

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

const arg = (process.argv[2] || '').trim();
if (!arg) {
  console.error('Usage: npm run version:bump -- <patch|minor|major|X.Y.Z>');
  process.exit(1);
}

const currentVersion = fs.readFileSync(versionFile, 'utf8').trim();
const match = currentVersion.match(/^(\d+)\.(\d+)\.(\d+)/);
if (!match) {
  console.error(`Invalid current VERSION: "${currentVersion}"`);
  process.exit(1);
}

let [, maj, min, pat] = match.map(Number);
let nextVersion = arg;
if (arg === 'major') {
  nextVersion = `${maj + 1}.0.0`;
} else if (arg === 'minor') {
  nextVersion = `${maj}.${min + 1}.0`;
} else if (arg === 'patch') {
  nextVersion = `${maj}.${min}.${pat + 1}`;
} else if (!SEMVER_RE.test(arg)) {
  console.error(`Invalid target version "${arg}". Use patch, minor, major, or a valid SemVer like 0.2.0.`);
  process.exit(1);
}

// 1. Update root VERSION
fs.writeFileSync(versionFile, `${nextVersion}\n`, 'utf8');

// 2. Update frontend/package.json
const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
pkg.version = nextVersion;
fs.writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

// 3. Update frontend/package-lock.json root version if present
if (fs.existsSync(lockFile)) {
  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  lock.version = nextVersion;
  if (lock.packages && lock.packages['']) {
    lock.packages[''].version = nextVersion;
  }
  fs.writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
}

// 4. Update backend/internal/version/version.go
if (fs.existsSync(goVersionFile)) {
  const goSrc = fs.readFileSync(goVersionFile, 'utf8');
  const updatedGo = goSrc.replace(/var Version = "[^"]*"/, `var Version = "${nextVersion}"`);
  fs.writeFileSync(goVersionFile, updatedGo, 'utf8');
}

// 5. Promote [Unreleased] in CHANGELOG.md to [nextVersion] - YYYY-MM-DD
if (fs.existsSync(changelogFile)) {
  const today = new Date().toISOString().slice(0, 10);
  const changelog = fs.readFileSync(changelogFile, 'utf8');
  const marker = '## [Unreleased]';
  if (changelog.includes(marker) && !changelog.includes(`## [${nextVersion}]`)) {
    const updated = changelog.replace(
      marker,
      `${marker}\n\n## [${nextVersion}] - ${today}`
    );
    fs.writeFileSync(changelogFile, updated, 'utf8');
  }
}

console.log(`Bumped FreeGrim version: ${currentVersion} -> ${nextVersion}`);
console.log('Updated: VERSION, frontend/package.json, frontend/package-lock.json, backend/internal/version/version.go, CHANGELOG.md');
console.log(`Next step: review CHANGELOG.md, commit, and tag with: git tag -a v${nextVersion} -m "Release v${nextVersion}"`);
