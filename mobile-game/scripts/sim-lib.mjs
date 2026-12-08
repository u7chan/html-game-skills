/* 自動プレイの本体（CLI は sim.mjs）。bot から import しても循環しないよう分けてある。
 *
 * 前提（スキルの契約）: script.js が makeState(seed) / update(state, input, dt) を公開し、
 * 開始時の state.phase が 'playing' であること。ここに無いブラウザ API を boot が触ると
 * 例外として出るので、それ自体が検証になる。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

export const DT = 1 / 60;

export function neutralInput() {
  return { move: { x: 0, y: 0 }, aim: null, release: null, joy: null, actionHeld: false, actionOn: false };
}

// 雛形の demo ゲーム（orbs を集める）用の素朴な bot。
// ゲームを変えたら --bot でゲーム固有の bot を渡す（verification.md に例がある）。
export function demoBot(s) {
  const input = neutralInput();
  if (!Array.isArray(s.orbs) || !s.player) return input;
  let best = null;
  let bd = Infinity;
  for (const o of s.orbs) {
    if (o.got) continue;
    const d = (o.x - s.player.x) ** 2 + (o.y - s.player.y) ** 2;
    if (d < bd) { bd = d; best = o; }
  }
  if (!best) return input;
  const dx = best.x - s.player.x;
  const dy = best.y - s.player.y;
  const len = Math.hypot(dx, dy) || 1;
  const near = len < 70;
  input.move = near ? { x: 0, y: 0 } : { x: dx / len, y: dy / len };
  input.aim = { active: true, mode: 'point', px: best.x, py: best.y };
  input.release = near ? input.aim : null;
  input.actionHeld = near;
  return input;
}

function createSandbox(vw, vh) {
  const noopCtx = () => new Proxy({}, { get: (t, p) => (p === 'canvas' ? null : () => undefined), set: () => true });
  const stubEl = () => ({
    getContext: () => noopCtx(), addEventListener() {}, style: {},
    classList: { add() {}, remove() {}, toggle() {} }, textContent: '',
  });
  const sandbox = {
    console,
    performance: { now: () => 0 },
    location: { search: '' },
    window: {
      innerWidth: vw, innerHeight: vh, devicePixelRatio: 3,
      addEventListener() {}, visualViewport: null,
      AudioContext: undefined, webkitAudioContext: undefined,
    },
    document: {
      readyState: 'complete',
      documentElement: { dataset: {}, getAttribute: () => null },
      body: { classList: { add() {}, remove() {}, toggle() {} } },
      getElementById: stubEl,
      createElement: () => ({ width: 0, height: 0, getContext: () => noopCtx() }),
      addEventListener() {},
    },
    requestAnimationFrame() {},
    setTimeout() {},
    clearTimeout() {},
    localStorage: { getItem: () => null, setItem() {} },
  };
  sandbox.globalThis = sandbox;
  return sandbox;
}

export function loadProject(projectDir, viewport = [390, 844]) {
  const code = readFileSync(resolve(projectDir, 'script.js'), 'utf8');
  const sandbox = createSandbox(viewport[0], viewport[1]);
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'script.js' });
  const api = vm.runInContext('({ makeState, update, CFG })', sandbox);
  if (typeof api.makeState !== 'function' || typeof api.update !== 'function') {
    throw new Error('script.js が makeState / update を公開していません');
  }
  return api;
}

function scanNaN(v, path, depth, out, seen) {
  if (out.length >= 5) return;
  if (typeof v === 'number') { if (!Number.isFinite(v)) out.push(`${path}=${v}`); return; }
  if (v === null || typeof v !== 'object' || depth >= 5 || seen.has(v)) return;
  seen.add(v);
  if (Array.isArray(v)) {
    for (let i = 0; i < Math.min(v.length, 300); i++) scanNaN(v[i], `${path}[${i}]`, depth + 1, out, seen);
  } else {
    for (const k of Object.keys(v)) {
      if (typeof v[k] === 'function') continue;
      scanNaN(v[k], `${path}.${k}`, depth + 1, out, seen);
    }
  }
}

export function runSession(api, bot, { seed = 1, seconds = 200 } = {}) {
  const errors = [];
  let s = null;
  try { s = api.makeState(seed); } catch (e) { errors.push('makeState: ' + e.message); }
  if (!s) return { phase: 'error', reason: null, stats: null, left: null, steps: 0, elapsed: 0, nan: [], errors };

  const maxSteps = Math.round(seconds * 60);
  let steps = 0;
  while (s.phase === 'playing' && steps < maxSteps) {
    let input = null;
    try { input = bot(s) || neutralInput(); } catch (e) { errors.push('bot: ' + e.message); break; }
    try { s = api.update(s, input, DT); } catch (e) { errors.push('update: ' + e.message); break; }
    if (!s || typeof s !== 'object') { errors.push('update が state を返していません'); s = null; break; }
    steps++;
  }

  const nan = [];
  if (s) scanNaN(s, 'state', 0, nan, new Set());
  return {
    phase: s ? s.phase : 'error',
    reason: s && s.reason !== undefined ? s.reason : null,
    stats: s && s.stats ? { ...s.stats } : null,
    left: s && typeof s.t === 'number' ? Number(s.t.toFixed(1)) : null,
    steps,
    elapsed: Number((steps * DT).toFixed(1)),
    nan,
    errors,
  };
}
