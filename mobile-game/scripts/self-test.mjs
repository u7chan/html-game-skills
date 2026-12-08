#!/usr/bin/env node
/* スキル自体の自己テスト。スキルを直したら回す（ゲームを作るときには使わない）。
 *
 *   node <skill-dir>/scripts/self-test.mjs
 *
 * 1) 雛形を一時ディレクトリへ生成（portrait / landscape）
 * 2) node --check と、あれば web-app の参照・CSS チェッカー
 * 3) sim.mjs の demo bot で1セッション自動プレイ（クリアできる・NaN 無し・例外無し）
 *
 * 失敗が1件でもあれば終了コード 1。
 */
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoBot, loadProject, runSession } from './sim-lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// web-app スキルのチェッカー（同じワークスペースにあるときだけ。無ければスキップ）
const checkers = [
  ['参照', join(here, '..', '..', 'web-app', 'scripts', 'check-refs.mjs')],
  ['CSS', join(here, '..', '..', 'web-app', 'scripts', 'check-css.mjs')],
];

const failures = [];
const run = (args) => spawnSync(process.execPath, args, { encoding: 'utf8' });

const root = mkdtempSync(join(tmpdir(), 'mobile-game-selftest-'));
try {
  for (const orientation of ['portrait', 'landscape']) {
    const dir = join(root, orientation);
    const viewport = orientation === 'landscape' ? [844, 390] : [390, 844];

    const scaffold = run([join(here, 'scaffold.mjs'), '--dir', dir, '--title', 'SELFTEST', '--orientation', orientation]);
    if (scaffold.status !== 0) {
      failures.push(`${orientation}: scaffold 失敗\n${scaffold.stderr.trim()}`);
      continue;
    }

    const syntax = run(['--check', join(dir, 'script.js')]);
    if (syntax.status !== 0) failures.push(`${orientation}: 構文エラー\n${syntax.stderr.trim()}`);

    for (const [name, file] of checkers) {
      if (!existsSync(file)) continue;
      const res = run([file, dir]);
      if (res.status !== 0) failures.push(`${orientation}: ${name}チェック失敗\n${(res.stdout + res.stderr).trim()}`);
    }

    try {
      const api = loadProject(dir, viewport);
      const session = runSession(api, demoBot, { seed: 1, seconds: 200 });
      if (session.errors.length) failures.push(`${orientation}: 例外 ${session.errors.join(' / ')}`);
      if (session.nan.length) failures.push(`${orientation}: NaN ${session.nan.join(' / ')}`);
      if (session.reason !== 'clear') {
        failures.push(`${orientation}: demo bot がクリアできない (${session.reason}, ${session.stats?.got}/${session.stats?.total})`);
      } else {
        console.log(`[OK] ${orientation}: 構文・参照・CSS・自動プレイ（${session.steps} steps / clear / ${session.elapsed}s）`);
      }
    } catch (e) {
      failures.push(`${orientation}: 読み込み失敗 ${e.message}`);
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}

if (failures.length) {
  console.error('self-test 失敗:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('self-test OK（portrait / landscape）');
