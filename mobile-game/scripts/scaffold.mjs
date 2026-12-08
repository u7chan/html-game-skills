#!/usr/bin/env node
/* モバイルゲームの雛形をカレントディレクトリへ展開する
 *
 *   node <skill-dir>/scripts/scaffold.mjs --title "タイトル"
 *   node <skill-dir>/scripts/scaffold.mjs --dir ./my-game --title "T" --force
 *   node <skill-dir>/scripts/scaffold.mjs --orientation landscape --title "T"
 *
 * index.html / styles.css / script.js / assets/ を作る。既存があれば --force 以外では中断する。
 * 向きは既定で portrait（縦）。landscape（横）は明示指示があるときだけ使う。
 * 雛形の正本は assets/template/（コードの単一の出所。references は説明だけを持つ）。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const templateDir = join(here, '..', 'assets', 'template');

const ORIENTATIONS = new Set(['portrait', 'landscape']);

function parseArgs(argv) {
  const out = { dir: '.', title: 'MY GAME', orientation: 'portrait', force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dir') out.dir = argv[++i] ?? out.dir;
    else if (a === '--title') out.title = argv[++i] ?? out.title;
    else if (a === '--orientation' || a === '--orient') out.orientation = argv[++i] ?? out.orientation;
    else if (a === '--portrait') out.orientation = 'portrait';
    else if (a === '--landscape') out.orientation = 'landscape';
    else if (a === '--force') out.force = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else out.dir = a;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log('使い方: node scaffold.mjs [--dir <出力先>] [--title "<タイトル>"]');
  console.log('                     [--orientation portrait|landscape] [--force]');
  console.log('向きの既定は portrait（縦）。指示が無ければ portrait のまま、');
  console.log('横画面の指示があるときだけ --orientation landscape を使う。');
  process.exit(0);
}
if (!ORIENTATIONS.has(args.orientation)) {
  console.error(`--orientation は portrait か landscape を指定してください: ${args.orientation}`);
  process.exit(2);
}

const outDir = resolve(process.cwd(), args.dir);
const files = ['index.html', 'styles.css', 'script.js'];

if (!existsSync(templateDir)) {
  console.error(`テンプレートが見つかりません: ${templateDir}`);
  process.exit(2);
}

mkdirSync(outDir, { recursive: true });
mkdirSync(join(outDir, 'assets'), { recursive: true });

const conflicts = files.filter((f) => existsSync(join(outDir, f)));
if (conflicts.length && !args.force) {
  console.error(`既存ファイルがあるため中断しました: ${conflicts.join(', ')}\n上書きするなら --force を付けてください。`);
  process.exit(1);
}

for (const name of files) {
  const src = readFileSync(join(templateDir, name), 'utf8');
  const body = src.replaceAll('__ORIENTATION__', args.orientation).replaceAll('__TITLE__', args.title);
  writeFileSync(join(outDir, name), body);
}

console.log(`雛形を作成: ${outDir}`);
console.log(`  index.html / styles.css / script.js / assets/ （向き: ${args.orientation}）`);
if (args.orientation === 'landscape') {
  console.log('  横画面: 主ビューポートは 844x390。低い画面高さに合わせ、パネルは vh 基準で組む。');
} else {
  console.log('  縦画面（既定）: 主ビューポートは 390x844。');
}
const mainViewport = args.orientation === 'landscape' ? '844x390' : '390x844';
console.log(`次の手順: 1) node --check script.js  2) ローカルで開いて ${mainViewport} 相当で確認  3) 遊びを実装`);
console.log('注意: 開いただけで動くよう、モジュール分割と fetch は使わないでください。');
