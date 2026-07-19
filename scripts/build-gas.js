// clasp push 前に実行するビルドスクリプト。
// GAS の V8 ランタイムは TypeScript 構文 (interface, 型注釈等) を解釈できないため、
// esbuild で src/Code.ts の型を除去して dist/Code.js に出力し、
// clasp にはこの dist/ を push させる (.clasp.json の rootDir を参照)。
const fs = require('fs');
const path = require('path');
const { transformSync } = require('esbuild');

const SRC_DIR = path.join(__dirname, '..', 'src');
const DIST_DIR = path.join(__dirname, '..', 'dist');

fs.mkdirSync(DIST_DIR, { recursive: true });

const source = fs.readFileSync(path.join(SRC_DIR, 'Code.ts'), 'utf8');
const { code } = transformSync(source, { loader: 'ts', target: 'es2019' });
fs.writeFileSync(path.join(DIST_DIR, 'Code.js'), code);

fs.copyFileSync(path.join(SRC_DIR, 'appsscript.json'), path.join(DIST_DIR, 'appsscript.json'));

console.log('Built dist/Code.js and dist/appsscript.json');
