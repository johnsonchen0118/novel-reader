#!/usr/bin/env node
/**
 * 自动递增 package.json 的 patch 版本号
 * 例: 1.0.3 → 1.0.4
 */
const fs = require('fs');
const path = require('path');

const pkgPath = path.join(__dirname, '..', 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));

const parts = pkg.version.split('.').map(Number);
parts[2] = (parts[2] || 0) + 1;
pkg.version = parts.join('.');

fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');
console.log(`📦 版本号: ${pkg.version}`);
