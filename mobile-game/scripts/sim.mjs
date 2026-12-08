#!/usr/bin/env node
/* ゲームロジックを Node の vm で走らせ、1セッション自動プレイして結果を JSON で出す。
 * ブラウザを開かずに「クリアできる / NaN が出ない / 例外が出ない」を確かめるための道具。
 *
 *   node <skill-dir>/scripts/sim.mjs <project-dir> [options]
 *
 *   --bot <file.mjs>     bot を差し替える（default export (state) => input）
 *                        省略時は同梱の demo bot（雛形の orbs ゲーム用）
 *                        bot は独立したファイルにし、sim.mjs ではなく sim-lib.mjs を使う
 *   --viewport 390x844   ブラウザ相当の画面サイズ（既定 390x844）
 *   --seconds 200        1セッションの上限秒（既定 200）
 *   --seed 1             乱数シード（既定 1。--repeat では seed+i）
 *   --repeat 1           回数。乱数が強いゲームは 5 回ほど回して分散を見る
 *
 * 中身は sim-lib.mjs（bot からも import できる）。
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { demoBot, loadProject, runSession } from './sim-lib.mjs';

function parseArgs(argv) {
  const out = { dir: null, bot: null, viewport: [390, 844], seconds: 200, seed: 1, repeat: 1 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--bot') out.bot = argv[++i] ?? out.bot;
    else if (a === '--viewport') {
      const m = /^(\d+)x(\d+)$/.exec(argv[++i] ?? '');
      if (!m) { out.bad = '--viewport は 390x844 の形で指定する'; return out; }
      out.viewport = [Number(m[1]), Number(m[2])];
    } else if (a === '--seconds') out.seconds = Number(argv[++i]) || out.seconds;
    else if (a === '--seed') out.seed = Number(argv[++i]) || out.seed;
    else if (a === '--repeat') out.repeat = Math.max(1, Number(argv[++i]) || 1);
    else if (a === '--help' || a === '-h') out.help = true;
    else out.dir = a;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.dir) {
  console.log('使い方: node sim.mjs <project-dir> [--bot <file.mjs>] [--viewport 390x844]');
  console.log('                          [--seconds 200] [--seed 1] [--repeat 1]');
  process.exit(args.help ? 0 : 2);
}
if (args.bad) { console.error(args.bad); process.exit(2); }

try {
  const api = loadProject(args.dir, args.viewport);
  let bot = demoBot;
  if (args.bot) {
    const mod = await import(pathToFileURL(resolve(args.bot)).href);
    bot = mod.default;
    if (typeof bot !== 'function') throw new Error(`${args.bot} に default export の bot がありません`);
  }
  let failed = false;
  for (let i = 0; i < args.repeat; i++) {
    const r = runSession(api, bot, { seed: args.seed + i, seconds: args.seconds });
    console.log(JSON.stringify({ project: args.dir, seed: args.seed + i, bot: args.bot ? 'file' : 'demo', ...r }));
    if (r.errors.length || r.nan.length) failed = true;
  }
  process.exit(failed ? 1 : 0);
} catch (e) {
  console.log(JSON.stringify({ project: args.dir, errors: [e.message] }));
  process.exit(1);
}
