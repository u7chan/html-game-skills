# 実装コード（CSS + JS）

セレクタは `#game`（Canvas）/ `.app`（画面ルート）/ `.panel`（スクロール可能なパネル）を前提にしている。
プロジェクトの名前に読み替えて使う。**そのままコピペできる形**にしてあるので、不要な節だけ削ってよい。

## 前提の HTML

```html
<meta name="viewport"
      content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">

<div class="app">
  <main class="stage">
    <canvas id="game" aria-label="ゲーム操作領域"></canvas>

    <!-- HUD やオーバーレイの外枠は pointer-events: none -->
    <div class="hud">...</div>
    <div class="overlay">
      <section class="panel">
        ...
        <button type="button">スタート</button>
      </section>
    </div>
  </main>

  <!-- 検証用（任意） -->
  <footer class="telemetry" aria-label="入力ガードの検証値">
    <span>touchstart 抑止 <b id="stat-touch">0</b></span>
    <span>contextmenu 抑止 <b id="stat-menu">0</b></span>
    <span>ピンチ抑止 <b id="stat-pinch">0</b></span>
    <span>引っぱり抑止 <b id="stat-pull">0</b></span>
  </footer>
</div>
```

- `user-scalable=no` / `maximum-scale=1` は**保険**。iOS Safari は無視することがあるので、これだけに頼らない。
- ゲーム画面がページの一部に埋め込まれ、ページ全体はスクロールさせたい場合は、
  下の CSS の「1. 画面全体の固定」を入れない。その場合、ピンチとずり上がりはページ全体では抑止できない。

## CSS

```css
/* =========================================================
   1. 画面全体をビューポートに固定する（フルスクリーンゲームのページ）
   ========================================================= */
html {
  height: 100%;
  overflow: hidden;
  overscroll-behavior: none;
  touch-action: pan-y;          /* ピンチ・ダブルタップズームは許可しない */
}

body {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  overflow: hidden;
  overscroll-behavior: none;
  touch-action: pan-y;
}

.app {
  height: 100vh;
  height: 100dvh;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  touch-action: pan-y;
  padding:
    calc(12px + env(safe-area-inset-top, 0px))
    clamp(10px, 2.5vw, 20px)
    calc(12px + env(safe-area-inset-bottom, 0px));
}

.stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;                /* 高さ固定の親の中で潰れない・はみ出さない */
  overflow: hidden;
}

/* =========================================================
   2. ゲーム面（Canvas）だけ、ブラウザのタッチ既定動作を止める
   ========================================================= */
#game {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;              /* iOS の長押しコールアウト */
  -webkit-tap-highlight-color: transparent;
  cursor: crosshair;
}

/* =========================================================
   3. 重なる HTML UI はポインターを透かす。押すものだけ auto
   ========================================================= */
.hud,
.overlay {
  pointer-events: none;
}

.panel {
  pointer-events: auto;
}

/* =========================================================
   4. パネルは縦スクロールだけ許可（ピンチ・横パンは許可しない）
   ========================================================= */
.panel {
  max-height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;             /* パネルの端でページへスクロールを渡さない */
  touch-action: pan-y;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

/* =========================================================
   5. ボタンは標準のタップ・click・:active を残す
   ========================================================= */
button,
.btn {
  touch-action: manipulation;
  min-width: 44px;
  min-height: 44px;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}

/* =========================================================
   6. 本文として読ませたい文字だけ選択を戻す（必要なとき）
   ========================================================= */
.selectable,
.selectable * {
  -webkit-user-select: text;
  user-select: text;
  -webkit-touch-callout: default;
}
```

**考え方**

- `touch-action: pan-y` は「縦パンだけ許可、ピンチ・ダブルタップズームは許可しない」。
  パネルのスクロールを残すため、`.app` 全体には `none` ではなく `pan-y` を使う。
- `touch-action` は、タッチされた要素から**スクロールコンテナまでの祖先**の値が掛け合わされる。
  `.panel` 自体がスクロールコンテナなので、祖先の `.app` が `pan-y` でもパネルの縦スクロールは残る。
- `touch-action: none` を当てるのは Canvas だけ。ボタンに当てると `:active` の押下感が消える。
- `body` 全体の `user-select: none` は避け、ゲーム面・パネル・ボタンに限定する。
  本文を読ませる領域があるなら `.selectable` で戻す。

## JavaScript

`touch-guard.js` として1ファイルにまとめても、既存の `script.js` に節ごとに追記してもよい。

```js
'use strict';

/* =========================================================
   対象と検証用カウンタ
   ========================================================= */
const canvas = document.querySelector('#game');

// 検証用。フッターの #stat-* が無くても動く。
const metrics = {
  touchstartBlocked: 0,
  contextmenuBlocked: 0,
  pinchBlocked: 0,
  pullBlocked: 0,
};
const metricEls = {
  touch: document.querySelector('#stat-touch'),
  menu: document.querySelector('#stat-menu'),
  pinch: document.querySelector('#stat-pinch'),
  pull: document.querySelector('#stat-pull'),
};

function renderMetrics() {
  if (metricEls.touch) metricEls.touch.textContent = String(metrics.touchstartBlocked);
  if (metricEls.menu) metricEls.menu.textContent = String(metrics.contextmenuBlocked);
  if (metricEls.pinch) metricEls.pinch.textContent = String(metrics.pinchBlocked);
  if (metricEls.pull) metricEls.pull.textContent = String(metrics.pullBlocked);
}

/* =========================================================
   A. Canvas 限定：長押しルーペ・選択・ドラッグスクロールを止める
   ========================================================= */
canvas.addEventListener('touchstart', (event) => {
  if (!event.cancelable) return;
  event.preventDefault();
  metrics.touchstartBlocked += 1;
  renderMetrics();
}, { passive: false });               // passive: false を明示しないと preventDefault が無視される

canvas.addEventListener('touchmove', (event) => {
  if (event.cancelable) event.preventDefault();
}, { passive: false });

canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  metrics.contextmenuBlocked += 1;
  renderMetrics();
});

/* =========================================================
   B. 画面全体：ピンチズームとページのずり上がりを止める
   ========================================================= */
function canScrollInsidePanel(target) {
  if (!(target instanceof Element)) return false;
  const panel = target.closest('.panel');
  return !!panel && panel.scrollHeight > panel.clientHeight + 1;
}

let pinchLatched = false;
let pullLatched = false;

function notePinch() {
  if (pinchLatched) return;
  pinchLatched = true;
  metrics.pinchBlocked += 1;
  renderMetrics();
}

function notePull() {
  if (pullLatched) return;
  pullLatched = true;
  metrics.pullBlocked += 1;
  renderMetrics();
}

function resetLatches(event) {
  if (event.touches.length < 2) pinchLatched = false;
  if (event.touches.length === 0) pullLatched = false;
}
document.addEventListener('touchend', resetLatches, { passive: true });
document.addEventListener('touchcancel', resetLatches, { passive: true });

document.addEventListener('touchmove', (event) => {
  const multiTouch = event.touches.length > 1;
  const onCanvas = event.target instanceof Element && event.target.closest('#game') !== null;

  if (multiTouch) {
    notePinch();
  } else if (canScrollInsidePanel(event.target)) {
    return;                           // パネル内の単指スクロールは標準のまま
  } else if (!onCanvas) {
    notePull();
  }

  if (event.cancelable) event.preventDefault();
}, { passive: false });

// iOS Safari のページピンチ（非標準の gesture イベント）。document の capture で画面全域を拾う。
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (event) => {
    if (type === 'gesturestart') notePinch();
    if (event.cancelable) event.preventDefault();
  }, { passive: false, capture: true });
}

/* =========================================================
   C. ゲーム入力：Pointer Events（click 非依存）
   ========================================================= */
const pointers = new Map();

function toCanvas(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function capturePointer(pointerId) {
  try {
    if (!canvas.hasPointerCapture(pointerId)) canvas.setPointerCapture(pointerId);
  } catch { /* 合成イベントなどでは失敗する。タッチは暗黙キャプチャもある */ }
}

function releasePointer(pointerId) {
  try {
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  } catch { /* 無視 */ }
}

function clearPointers() {
  for (const pointerId of [...pointers.keys()]) releasePointer(pointerId);
  pointers.clear();
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  const pos = toCanvas(event);
  pointers.set(event.pointerId, {
    type: event.pointerType || 'mouse',
    x: pos.x,
    y: pos.y,
    downX: pos.x,
    downY: pos.y,
    downAt: performance.now(),
    dragging: false,
  });
  capturePointer(event.pointerId);
});

window.addEventListener('pointermove', (event) => {
  const pointer = pointers.get(event.pointerId);
  if (!pointer) return;
  const pos = toCanvas(event);
  if (!pointer.dragging && Math.hypot(pos.x - pointer.downX, pos.y - pointer.downY) > 16) {
    pointer.dragging = true;
  }
  // ここで移動・ドラッグに応じたゲーム処理（前回位置との差分など）
  pointer.x = pos.x;
  pointer.y = pos.y;
});

function finishPointer(event, cancelled) {
  const pointer = pointers.get(event.pointerId);
  if (!pointer) return;
  pointers.delete(event.pointerId);
  releasePointer(event.pointerId);

  if (!cancelled) {
    const pos = toCanvas(event);
    const holdMs = pointer.dragging ? 0 : performance.now() - pointer.downAt;
    // ここでタップ / 長押しの確定処理（click に頼らない）
    void pos;
    void holdMs;
  }
}

window.addEventListener('pointerup', (event) => finishPointer(event, false));
window.addEventListener('pointercancel', (event) => finishPointer(event, true));
canvas.addEventListener('lostpointercapture', (event) => {
  pointers.delete(event.pointerId);           // キャプチャが外れたら押下状態を残さない
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearPointers();
    // ここでゲームをポーズする
  }
});
window.addEventListener('blur', clearPointers);

/* =========================================================
   D. 非表示になるボタンにフォーカスを残さない
   ========================================================= */
function blurActive() {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) active.blur();
}
// スタート / 再開ボタンのハンドラ先頭で blurActive() を呼ぶ。
// 非表示になったボタンが Space で再クリックされるのを防ぐ。
```

## 適応のポイント

- **複数の Canvas や別セレクタ**：`#game` を実際のセレクタに置き換える。`document` 側の
  `closest('#game')` も同じに揃える。Canvas が複数あるなら、共通クラスを付けて両方を対象にする。
- **スクロールできる領域が他にもある**：`canScrollInsidePanel()` の対象に追加する
  （例: `target.closest('.panel, .scroll-area')`）。許可しない領域はページのずり上がりとして止まる。
- **Canvas の内部解像度が CSS サイズと違う**：`toCanvas()` で
  `x: ((clientX - rect.left) / rect.width) * view.w` のように拡縮してから使う。
- **`pointerdown` で `preventDefault()` は不要**：Canvas の `touchstart` で既定動作は止まっている。
  `pointerdown` を止めるとフォーカスや互換挙動まで変わるので、必要なときだけにする。
- **メニューのボタン**：`pointerdown` ではなく標準の `click` で動かす。押しっぱなしが必要なゲーム操作だけ
  Pointer Events にする。
- **既存の `mobile-game` テンプレートと併用する**：テンプレート側の `gesture*` / `contextmenu` と重複する。
  二重登録しても動くが、同じ `preventDefault()` を2か所に置かず、この実装に一本化する。
  `#app { touch-action: none }` がある場合は、`touch-action: pan-y` の扱い（パネルスクロール）と衝突しないよう
  セレクタを確認する。
- **`canScrollInsidePanel` は実際に溢れているときだけ許可**：内容が収まっているパネルで単指ドラッグを許可すると、
  その下のページがラバーバンドする余地が残る。`scrollHeight > clientHeight + 1` の判定を残す。
