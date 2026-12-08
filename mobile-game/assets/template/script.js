'use strict';
/* =============================================================================
   モバイルゲームの土台（ビルド無し・依存ゼロ）
   設定 → ビュー → 入力 → 状態 → 更新（純粋）→ 描画 → UI → ループ の順に読む
   ========================================================================== */

/* ------------------------------------------------------------- 設定 ------- */
// ゲームの主向き。scaffold の --orientation で決まる（既定は 'portrait'）。
// 端末の回転でこの値を変えないこと。回転に追従するのはスケーリング（resize）だけ。
const ORIENT = '__ORIENTATION__';    // 'portrait' | 'landscape'
// 設計エリア（見せたいゲーム内の広さ）。使う側は「端末の今の向き」で選ぶ。
const DESIGN = {
  portrait: { w: 170, h: 340 },
  landscape: { w: 340, h: 210 },
};

const CFG = {
  orientation: ORIENT,   // 主向き。UI やレベル設計の分岐に使う
  worldW: 900,
  worldH: 900,
  round: 60,          // 1ラウンドの秒数
  playerSpeed: 78,
  shotSpeed: 210,
  orbCount: 8,
  assist: 18,         // エイムアシストの吸い寄せ距離(px)
};

/* --------------------------------------------------------- 小道具 -------- */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
const easeRate = (rate, dt) => 1 - Math.exp(-rate * dt);
const TAU = Math.PI * 2;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* --------------------------------------------------------- ビュー -------- */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
const view = { vw: 1, vh: 1, dpr: 1, worldW: 200, worldH: 300, cssPerWorld: 1, k: 3 };
const cam = { x: 0, y: 0 };

function resize() {
  const vw = Math.max(1, Math.round(window.innerWidth));
  const vh = Math.max(1, Math.round(window.innerHeight));
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  // 使う設計エリアは「端末の今の向き」で決める。縦のゲームを横にしても画面を埋める
  const portrait = vh >= vw;
  const d = portrait ? DESIGN.portrait : DESIGN.landscape;
  const need = Math.max(vw / d.w, vh / d.h) * dpr;
  const k = clamp(Math.round(need), 2, portrait ? 14 : 9);
  view.vw = vw; view.vh = vh; view.dpr = dpr; view.k = k;
  view.worldW = Math.max(100, Math.round((vw * dpr) / k));
  view.worldH = Math.max(100, Math.round((vh * dpr) / k));
  view.cssPerWorld = vw / view.worldW;
  if (canvas.width !== view.worldW || canvas.height !== view.worldH) {
    canvas.width = view.worldW;
    canvas.height = view.worldH;
  }
  ctx.imageSmoothingEnabled = false;
}

/* --------------------------------------------------------- 入力 ---------- */
function createInput(canvasEl) {
  const ptrs = new Map();
  const keys = new Set();
  const st = { release: null, actionHeld: false, actionOn: false, actionTap: false, hover: null };

  const local = (e) => {
    const r = canvasEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  };
  const screenToWorld = (sx, sy) => ({ x: cam.x + sx / view.cssPerWorld, y: cam.y + sy / view.cssPerWorld });

  function aimOf(o) {
    if (o.isMouse) { const w = screenToWorld(o.x, o.y); return { active: true, mode: 'point', px: w.x, py: w.y }; }
    const dx = o.x - o.ox, dy = o.y - o.oy, len = Math.hypot(dx, dy);
    if (len < 7) return { active: false, mode: 'dir', dx: 0, dy: 0, power: 0 };
    return { active: true, mode: 'dir', dx: dx / len, dy: dy / len, power: 0.3 + 0.7 * Math.min(1, (len - 7) / 76) };
  }

  function onDown(e) {
    if (e.button !== undefined && e.button > 0) return;
    const p = local(e);
    const isMouse = e.pointerType === 'mouse';
    const side = isMouse || p.x >= p.w * 0.5 ? 'right' : 'left';
    for (const o of ptrs.values()) if (o.side === side) return;
    ptrs.set(e.pointerId, { side, ox: p.x, oy: p.y, x: p.x, y: p.y, isMouse });
    if (canvasEl.setPointerCapture) { try { canvasEl.setPointerCapture(e.pointerId); } catch (err) { /* 合成入力では失敗する */ } }
    e.preventDefault();
  }
  function onMove(e) {
    const p = local(e);
    const o = ptrs.get(e.pointerId);
    if (o) { o.x = p.x; o.y = p.y; }
    else if (e.pointerType === 'mouse') st.hover = { x: p.x, y: p.y };
    e.preventDefault();
  }
  function onUp(e) {
    const o = ptrs.get(e.pointerId);
    if (!o) return;
    ptrs.delete(e.pointerId);
    if (o.side === 'right') { const a = aimOf(o); if (a.active) st.release = a; }
    e.preventDefault();
  }
  function onKeyDown(e) {
    keys.add(e.code);
    if (e.code === 'Space') { st.actionHeld = true; st.actionOn = true; st.actionTap = true; e.preventDefault(); }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  }
  function onKeyUp(e) { keys.delete(e.code); if (e.code === 'Space') st.actionHeld = false; }
  function onBlur() { keys.clear(); ptrs.clear(); st.actionHeld = false; st.actionTap = false; }

  canvasEl.addEventListener('pointerdown', onDown);
  canvasEl.addEventListener('pointermove', onMove);
  canvasEl.addEventListener('pointerup', onUp);
  canvasEl.addEventListener('pointercancel', onUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  function poll() {
    const out = { move: { x: 0, y: 0 }, aim: null, release: null, joy: null, actionHeld: false, actionOn: false };
    let left = null, right = null;
    for (const o of ptrs.values()) (o.side === 'left' ? (left = o) : (right = o));

    if (left) {
      const dx = left.x - left.ox, dy = left.y - left.oy, len = Math.hypot(dx, dy), R = 48;
      const kk = len > R ? R / len : 1;
      out.joy = { ox: left.ox, oy: left.oy, kx: dx * kk, ky: dy * kk };
      out.move = len > 6
        ? { x: (dx / len) * Math.min(1, len / (R * 0.75)), y: (dy / len) * Math.min(1, len / (R * 0.75)) }
        : { x: 0, y: 0 };
    } else {
      let x = 0, y = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) x -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) x += 1;
      if (keys.has('ArrowUp') || keys.has('KeyW')) y -= 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) y += 1;
      if (x || y) { const l = Math.hypot(x, y); out.move = { x: x / l, y: y / l }; }
    }

    if (right) out.aim = aimOf(right);
    else if (st.hover) { const w = screenToWorld(st.hover.x, st.hover.y); out.aim = { active: true, mode: 'point', px: w.x, py: w.y }; }

    out.release = st.release;
    /* タップは押下より先に終わる。1フレーム分を必ず残す */
    out.actionHeld = st.actionHeld || st.actionTap;
    out.actionOn = st.actionOn || st.actionTap;
    st.release = null;
    st.actionOn = false;
    st.actionTap = false;
    if (out.aim && out.aim.mode === 'dir') st.hover = null;
    return out;
  }

  return {
    poll,
    actionDown() { st.actionHeld = true; st.actionOn = true; st.actionTap = true; },
    actionUp() { st.actionHeld = false; },
  };
}

/* --------------------------------------------------------- 状態 ---------- */
function makeState(seed) {
  const rand = mulberry32(seed);
  const orbs = [];
  for (let i = 0; i < CFG.orbCount; i++) {
    orbs.push({ id: i + 1, x: 90 + rand() * (CFG.worldW - 180), y: 90 + rand() * (CFG.worldH - 180), got: false });
  }
  return {
    phase: 'playing',
    seed,
    t: CFG.round,
    W: CFG.worldW,
    H: CFG.worldH,
    player: { x: CFG.worldW / 2, y: CFG.worldH / 2, vx: 0, vy: 0, dir: 2, anim: 0 },
    orbs,
    shots: [],
    fx: [],
    aim: null,
    aimTarget: null,
    joy: null,
    stats: { got: 0, total: orbs.length, score: 0 },
  };
}

const cloneState = (s) => ({
  ...s,
  player: { ...s.player },
  orbs: s.orbs.map((o) => ({ ...o })),
  shots: s.shots.map((o) => ({ ...o })),
  fx: s.fx.map((o) => ({ ...o })),
  stats: { ...s.stats },
  aim: s.aim ? { ...s.aim } : null,
  joy: s.joy ? { ...s.joy } : null,
});

/* --------------------------------------------------------- 更新 ---------- */
function update(state, input, dt) {
  if (state.phase !== 'playing') return state;
  const s = cloneState(state);
  dt = Math.min(dt, 0.05);
  s.t -= dt;

  updatePlayer(s, input, dt);
  updateShots(s, dt);
  updateFx(s, dt);
  updateCamera(s, dt);

  s.joy = input.joy;
  if (s.stats.got >= s.stats.total) finish(s, 'clear');
  else if (s.t <= 0) finish(s, 'timeup');
  return s;
}

function updatePlayer(s, input, dt) {
  const p = s.player;
  const mv = input.move || { x: 0, y: 0 };
  const mag = Math.hypot(mv.x, mv.y);
  const k = easeRate(mag > 0.12 ? 16 : 12, dt);
  p.vx += ((mv.x || 0) * CFG.playerSpeed - p.vx) * k;
  p.vy += ((mv.y || 0) * CFG.playerSpeed - p.vy) * k;
  p.x = clamp(p.x + p.vx * dt, 12, s.W - 12);
  p.y = clamp(p.y + p.vy * dt, 12, s.H - 12);
  if (mag > 0.12) {
    if (Math.abs(mv.x) > Math.abs(mv.y)) p.dir = mv.x < 0 ? 1 : 2;
    else p.dir = mv.y < 0 ? 3 : 0;
  }
  p.anim += dt * (mag > 0.12 ? 8 : 2);

  // ねらい：離した瞬間に1発 + 押しっぱなしで連射
  const aim = input.aim && input.aim.active ? input.aim : null;
  s.aim = aim;
  s.aimTarget = aim ? snapTarget(s, aimTargetOf(p, aim)) : null;
  if (input.release) {
    const t = snapTarget(s, aimTargetOf(p, input.release));
    if (t) shoot(s, t);
  }
  if (aim && input.actionHeld) {
    p.holdT = (p.holdT || 0) + dt;
    if (p.holdT > 0.34) {
      p.burstT = (p.burstT || 0) + dt;
      if (p.burstT >= 0.22) { p.burstT = 0; shoot(s, snapTarget(s, aimTargetOf(p, aim))); }
    }
  } else { p.holdT = 0; p.burstT = 0; }

  for (const o of s.orbs) {
    if (o.got) continue;
    if (dist2(o.x, o.y, p.x, p.y) < 12 * 12) {
      o.got = true;
      s.stats.got++;
      s.stats.score += 100;
      s.fx.push({ type: 'pop', x: o.x, y: o.y, t: 0, life: 0.4 });
      sfx('pick');
    }
  }
}

function aimTargetOf(p, aim) {
  if (!aim || !aim.active) return null;
  if (aim.mode === 'point') {
    const dx = aim.px - p.x, dy = aim.py - p.y, d = Math.hypot(dx, dy) || 0.001;
    const r = Math.min(d, 90);
    return { x: p.x + (dx / d) * r, y: p.y + (dy / d) * r };
  }
  const r = 22 + 68 * aim.power;
  return { x: p.x + aim.dx * r, y: p.y + aim.dy * r };
}

function snapTarget(s, raw) {
  if (!raw) return null;
  let best = null, bd = CFG.assist * CFG.assist;
  for (const o of s.orbs) {
    if (o.got) continue;
    const d = dist2(o.x, o.y, raw.x, raw.y);
    if (d < bd) { bd = d; best = o; }
  }
  return best ? { x: best.x, y: best.y } : raw;
}

function shoot(s, target) {
  if (!target) return;
  const p = s.player;
  const dx = target.x - p.x, dy = target.y - p.y, d = Math.hypot(dx, dy) || 1;
  s.shots.push({ x: p.x, y: p.y - 6, vx: (dx / d) * CFG.shotSpeed, vy: (dy / d) * CFG.shotSpeed, life: 0.6 });
  sfx('shot');
}

function updateShots(s, dt) {
  for (const sh of s.shots) {
    sh.life -= dt;
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    for (const o of s.orbs) {
      if (o.got) continue;
      if (dist2(o.x, o.y, sh.x, sh.y) < 11 * 11) {
        o.got = true;
        sh.life = 0;
        s.stats.got++;
        s.stats.score += 100;
        s.fx.push({ type: 'pop', x: o.x, y: o.y, t: 0, life: 0.4 });
        sfx('pick');
      }
    }
    if (sh.x < 0 || sh.y < 0 || sh.x > s.W || sh.y > s.H) sh.life = 0;
  }
  s.shots = s.shots.filter((sh) => sh.life > 0);
}

function updateFx(s, dt) {
  for (const f of s.fx) f.t += dt;
  s.fx = s.fx.filter((f) => f.t < f.life).slice(-40);
}

function updateCamera(s, dt) {
  const k = easeRate(6, dt);
  const tx = s.player.x - view.worldW / 2;
  const ty = s.player.y - view.worldH / 2;
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  cam.x = view.worldW >= s.W ? (s.W - view.worldW) / 2 : clamp(cam.x, 0, s.W - view.worldW);
  cam.y = view.worldH >= s.H ? (s.H - view.worldH) / 2 : clamp(cam.y, 0, s.H - view.worldH);
}

function snapCamera(s) {
  cam.x = view.worldW >= s.W ? (s.W - view.worldW) / 2 : clamp(s.player.x - view.worldW / 2, 0, s.W - view.worldW);
  cam.y = view.worldH >= s.H ? (s.H - view.worldH) / 2 : clamp(s.player.y - view.worldH / 2, 0, s.H - view.worldH);
}

function finish(s, reason) {
  if (s.phase !== 'playing') return;
  s.phase = 'result';
  s.reason = reason;
  if (reason === 'clear') s.stats.score += Math.round(s.t * 10);
  sfx(reason === 'clear' ? 'clear' : 'timeup');
}

/* --------------------------------------------------------- 描画 ---------- */
function pxRect(g, x, y, w, h, col) { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); }
function pxDisc(g, cx, cy, r, col) {
  g.fillStyle = col;
  const r2 = r * r;
  for (let y = Math.floor(-r); y <= r; y++) {
    const w = Math.sqrt(Math.max(0, r2 - y * y));
    const x0 = Math.round(cx - w), x1 = Math.round(cx + w);
    if (x1 > x0) g.fillRect(x0, Math.round(cy + y), x1 - x0, 1);
  }
}

function render(s, input) {
  const g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingEnabled = false;
  g.globalAlpha = 1;
  g.fillStyle = '#25401c';
  g.fillRect(0, 0, view.worldW, view.worldH);

  g.save();
  g.translate(-Math.round(cam.x), -Math.round(cam.y));

  // 地面（実際はここをオフスクリーンに焼いた地形の drawImage にする）
  pxRect(g, 0, 0, s.W, s.H, '#4a8f3c');

  for (const o of s.orbs) {
    if (o.got) continue;
    const bob = Math.round(Math.sin((s.t + worldT) * 3 + o.id) * 1.5);
    pxDisc(g, o.x, o.y + bob, 6, '#a8760f');
    pxDisc(g, o.x, o.y + bob, 4.5, '#ffcc4d');
    pxRect(g, o.x - 2, o.y - 3 + bob, 2, 2, '#fff0b0');
  }

  for (const sh of s.shots) {
    pxDisc(g, sh.x, sh.y, 3.5, '#ffe9b8');
    pxDisc(g, sh.x, sh.y, 2, '#ffffff');
  }

  for (const f of s.fx) {
    const u = f.t / f.life;
    g.globalAlpha = 1 - u;
    pxDisc(g, f.x, f.y, 4 + u * 10, '#ffffff');
    g.globalAlpha = 1;
  }

  // プレイヤー（足元が円の下端）
  const p = s.player;
  const bob = Math.round(Math.sin(p.anim) * 1.2);
  g.globalAlpha = 0.75;
  pxDisc(g, p.x, p.y, 7, 'rgba(20,30,12,0.35)');
  g.globalAlpha = 1;
  pxDisc(g, p.x, p.y - 8 + bob, 6, '#27448f');
  pxDisc(g, p.x, p.y - 8 + bob, 4.6, '#4a6fd0');
  pxRect(g, p.x - 3, p.y - 10 + bob, 3, 3, '#f2c9a0');
  pxRect(g, p.x + 1, p.y - 10 + bob, 3, 3, '#f2c9a0');

  drawAim(g, s);
  g.restore();

  // 残り時間で色味を変える
  const rest = clamp(s.t / CFG.round, 0, 1);
  if (rest < 0.25) {
    g.fillStyle = 'rgba(255,120,60,' + (0.06 + (0.25 - rest) * 0.4).toFixed(3) + ')';
    g.fillRect(0, 0, view.worldW, view.worldH);
  }

  if (input && input.joy && s.phase === 'playing') drawJoystick(g, input.joy);
}

function drawAim(g, s) {
  if (!s.aim || !s.aimTarget) return;
  const p = s.player, t = s.aimTarget;
  for (let i = 1; i <= 8; i++) {
    const u = i / 8;
    pxRect(g, lerp(p.x, t.x, u) - 1, lerp(p.y, t.y, u) - 1, 2, 2, i === 8 ? '#ffffff' : 'rgba(255,255,255,0.7)');
  }
  const r = 5 + (Math.floor(s.t * 8) % 2);
  const tx = Math.round(t.x), ty = Math.round(t.y);
  pxRect(g, tx - r, ty - r, r * 2, 1, '#ffe36e');
  pxRect(g, tx - r, ty + r, r * 2, 1, '#ffe36e');
  pxRect(g, tx - r, ty - r, 1, r * 2, '#ffe36e');
  pxRect(g, tx + r, ty - r, 1, r * 2, '#ffe36e');
}

function drawJoystick(g, joy) {
  const cw = view.cssPerWorld;
  const ox = cam.x + joy.ox / cw, oy = cam.y + joy.oy / cw, R = 46 / cw;
  g.globalAlpha = 0.3;
  pxDisc(g, ox, oy, R, '#12180c');
  g.globalAlpha = 0.5;
  pxDisc(g, ox, oy, R * 0.42, '#ffffff');
  g.globalAlpha = 0.9;
  pxDisc(g, ox + joy.kx / cw, oy + joy.ky / cw, R * 0.34, '#ffe9b8');
  g.globalAlpha = 1;
}

/* --------------------------------------------------------- 音 ------------ */
const TONES = {
  shot: [[520, 880, 0.07, 'square', 0.25]],
  pick: [[780, 1240, 0.09, 'triangle', 0.3]],
  clear: [[523, 523, 0.1, 'square', 0.3], [784, 784, 0.24, 'square', 0.32, 0.12]],
  timeup: [[440, 180, 0.5, 'triangle', 0.3]],
  ui: [[700, 900, 0.06, 'square', 0.18]],
};
const SND = {
  ac: null, out: null, on: true,
  init() {
    if (this.ac) return this.ac;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ac = new AC();
    this.out = this.ac.createGain();
    this.out.gain.value = 0.16;
    this.out.connect(this.ac.destination);
    return this.ac;
  },
  resume() { if (this.ac && this.ac.state === 'suspended') this.ac.resume().catch(() => {}); },
  blip(f0, f1, dur, type, vol, delay) {
    const ac = this.init();
    if (!ac || !this.on) return;
    const t0 = ac.currentTime + (delay || 0);
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.3, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.out);
    o.start(t0); o.stop(t0 + dur + 0.03);
  },
};
function sfx(name) { const l = TONES[name]; if (!l) return; for (const t of l) SND.blip(t[0], t[1], t[2], t[3], t[4], t[5]); }

/* --------------------------------------------------------- UI ------------ */
const el = {};
const uiLast = {};
let uiPhase = null;

function cacheEls() {
  for (const id of ['hud-score', 'hud-clock', 'hud-bar', 'btn-pause', 'btn-action', 'btn-start', 'btn-resume', 'btn-sound', 'btn-quit', 'btn-retry', 'btn-home', 'screen-title', 'screen-pause', 'screen-result', 'result-title', 'result-score', 'result-total', 'result-final', 'toast']) {
    el[id] = document.getElementById(id);
  }
}
function setText(node, key, v) { if (!node || uiLast[key] === v) return; uiLast[key] = v; node.textContent = v; }

function showScreen(name) {
  el['screen-title'].classList.toggle('hidden', name !== 'title');
  el['screen-pause'].classList.toggle('hidden', name !== 'pause');
  el['screen-result'].classList.toggle('hidden', name !== 'result');
  document.body.classList.toggle('modal', name !== 'none');
  // 見た目の出し分けは data-screen（CSS 側で HUD を残す／引っ込める）
  if (name === 'none') delete document.body.dataset.screen;
  else document.body.dataset.screen = name;
}

function syncUI(s) {
  if (uiPhase !== s.phase) {
    uiPhase = s.phase;
    showScreen(s.phase === 'title' ? 'title' : s.phase === 'pause' ? 'pause' : s.phase === 'result' ? 'result' : 'none');
    if (s.phase === 'result') {
      setText(el['result-title'], 'rt', s.reason === 'clear' ? 'ぜんぶ あつめた！' : '時間ぎれ');
      setText(el['result-score'], 'rs', String(s.stats.got));
      setText(el['result-total'], 'rtot', String(s.stats.total));
      setText(el['result-final'], 'rf', String(s.stats.score));
    }
  }
  setText(el['hud-score'], 'sc', s.stats.got + '/' + s.stats.total);
  setText(el['hud-clock'], 'ck', '0:' + String(Math.max(0, Math.ceil(s.t))).padStart(2, '0'));
  const pct = Math.round(clamp(s.t / CFG.round, 0, 1) * 100);
  if (uiLast.pct !== pct) {
    uiLast.pct = pct;
    el['hud-bar'].style.width = pct + '%';
    el['hud-bar'].classList.toggle('warn', pct < 25);
  }
}

/* --------------------------------------------------------- ループ -------- */
let state = null;
let input = null;
let last = 0;
let worldT = 0;   // 止まっている画面でも世界が呼吸するように、演出だけ別の時計で進める

function start(seed) {
  SND.resume();
  state = makeState(seed);
  state.phase = 'playing';
  snapCamera(state);
  uiPhase = null;
  uiLast.pct = -1;
  last = 0;
  el.toast.classList.add('show');
  window.setTimeout(() => el.toast.classList.remove('show'), 6000);
  sfx('ui');
}

function gotoTitle() {
  state = makeState(1);
  state.phase = 'title';
  snapCamera(state);
  uiPhase = null;
}

function frame(ts) {
  requestAnimationFrame(frame);
  if (!state) return;
  const dt = last ? Math.min((ts - last) / 1000, 0.05) : 0;
  last = ts;
  const inp = input.poll();
  if (state.phase === 'playing') state = update(state, inp, dt);
  else worldT += dt;
  render(state, inp);
  syncUI(state);
}

function boot() {
  cacheEls();
  resize();

  // ズーム・長押しメニューの残りを文書全体で潰す。
  // user-scalable=no は iOS 10+ のピンチに効かないので、ここが本体になる。
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  }
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('resize', () => { resize(); if (state) snapCamera(state); });
  window.addEventListener('orientationchange', () => window.setTimeout(() => { resize(); if (state) snapCamera(state); }, 250));
  // URL バーの伸縮で innerHeight が変わらない端末の補完
  if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { resize(); if (state) snapCamera(state); });

  input = createInput(canvas);
  gotoTitle();

  const press = (node, fn) => {
    node.addEventListener('click', (e) => { e.preventDefault(); fn(); });
    node.addEventListener('pointerdown', () => SND.resume());
  };
  press(el['btn-start'], () => { SND.init(); SND.resume(); start(Date.now() & 0xffff); });
  press(el['btn-retry'], () => start(Date.now() & 0xffff));
  press(el['btn-home'], () => gotoTitle());
  press(el['btn-pause'], () => { if (state.phase === 'playing') state.phase = 'pause'; });
  press(el['btn-resume'], () => { if (state.phase === 'pause') { state.phase = 'playing'; last = 0; } });
  press(el['btn-quit'], () => gotoTitle());
  press(el['btn-sound'], () => {
    SND.on = !SND.on;
    el['btn-sound'].textContent = '音：' + (SND.on ? 'ON' : 'OFF');
  });
  el['btn-action'].addEventListener('pointerdown', (e) => { e.preventDefault(); input.actionDown(); });
  el['btn-action'].addEventListener('pointerup', () => input.actionUp());
  el['btn-action'].addEventListener('pointerleave', () => input.actionUp());
  el['btn-action'].addEventListener('pointercancel', () => input.actionUp());

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (state.phase === 'playing') state.phase = 'pause';
      else if (state.phase === 'pause') { state.phase = 'playing'; last = 0; }
    }
    if (e.code === 'Enter' && state.phase === 'title') start(Date.now() & 0xffff);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.phase === 'playing') state.phase = 'pause';
  });

  // 動作確認用（?debug=1 のときだけ）
  if (/[?&]debug/.test(location.search)) {
    window.__dbg = { get: () => state, set: (v) => { state = v; }, cam, view, CFG };
  }

  requestAnimationFrame(frame);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}
