# ビューポートぴったりのスケーリング

「スクロールも余白も無し」「ドットが滲まない」「どの端末でも同じ見え方」を
同時に満たす方法。**キャンバスのバッキングストアを小さく作り、CSS で拡大する**。

コードの正本は `./assets/template/script.js` の `resize()` / `render()` / `updateCamera()`。
ここは式と理由の説明を置く。

## 目次

- 考え方
- 向きと設計エリア
- 描画のたびに transform をリセットする
- カメラ
- 地形を焼く
- 落とし穴

## 考え方

- 1ゲームピクセル = **整数個のデバイスピクセル**。これが「滲まない」条件。
- バッキングストアのサイズ = `表示サイズ(デバイスpx) / k`。つまり `k` 倍に拡大して表示される。
- CSS 側は `width: 100%; height: 100%`（`inset: 0`）。JS で `canvas.style.width` は**書かない**
  （書くと `env(safe-area)` や回転時にズレる）。
- 設計エリア（見せたいゲーム内の広さ）を縦横比ごとに決め、`k` をその比から求める。
  縦 170x340、横 340x210 くらいが、スマホ1画面の情報量として扱いやすい。
  **ゲームの主向き（既定は縦）の決め方は後半の「向きの扱い」を見る。**

```js
const view = { vw: 1, vh: 1, dpr: 1, worldW: 200, worldH: 300, cssPerWorld: 1, k: 3 };

// 設計エリアは縦横で2種類だけ。主向き（ゲームの設計）と、使うエリア（今の端末）は別物。
const DESIGN = {
  portrait:  { w: 170, h: 340 },
  landscape: { w: 340, h: 210 },
};

function resize() {
  const vw = Math.max(1, Math.round(window.innerWidth));
  const vh = Math.max(1, Math.round(window.innerHeight));
  const dpr = Math.min(3, window.devicePixelRatio || 1);   // 3 で頭打ち（メモリ対策）

  const portrait = vh >= vw;
  const d = portrait ? DESIGN.portrait : DESIGN.landscape;

  // この画面いっぱいに d.w x d.h を映すのに必要な倍率（デバイスpx/ゲームpx）
  const need = Math.max(vw / d.w, vh / d.h) * dpr;
  const k = Math.max(2, Math.min(portrait ? 14 : 9, Math.round(need)));

  view.vw = vw; view.vh = vh; view.dpr = dpr; view.k = k;
  view.worldW = Math.max(100, Math.round((vw * dpr) / k));   // 見えているゲーム内の幅
  view.worldH = Math.max(100, Math.round((vh * dpr) / k));
  view.cssPerWorld = vw / view.worldW;                        // 1ゲームpx が何 CSS px か

  if (canvas.width !== view.worldW || canvas.height !== view.worldH) {
    canvas.width = view.worldW;
    canvas.height = view.worldH;
  }
  ctx.imageSmoothingEnabled = false;
}

window.addEventListener('resize', () => { resize(); snapCamera(state); });
window.addEventListener('orientationchange', () => {
  setTimeout(() => { resize(); snapCamera(state); }, 250);   // iOS は確定が遅れる
});
// URL バーの伸縮で resize が来ない端末の補完
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { resize(); snapCamera(state); });
```

`Math.round` を使う理由：`Math.ceil` だと画面が大きい端末で過剰に引いた絵になり、
世界が狭く見える。`round` は「設計より少し広く見える」側にも少し狭い側にも転ぶが、
体感のぶれが小さい。**`k` は必ず整数**（端数だと1ゲームピクセルが2px幅になったり3px幅になったりする）。

## 向きと設計エリア

主向きの決め方・縦横の差分・回転促しは `./references/orientation.md`。
ここはスケーリングに関わる部分だけ。

- `resize()` が端末の向きから変えるのは「使う設計エリア」と k だけ。**回転してもゲームの向きは変えない**。
- 縦のゲームを横にしても、世界が横長に映るだけで操作系は成立する（逆の向きは「崩れない」が目標）。
- 正方形に近い画面は `vh >= vw` で縦側に倒れる。気になるなら比率で切り分ける。

倍率の目安（丸め前の `need` も添える）:

| 端末 (CSS px) | dpr | 設計エリア | need | k | 見える世界 |
| --- | --- | --- | --- | --- | --- |
| 390x844（縦の主） | 3 | 170x340 | 7.45 | 7 | 167x362 |
| 844x390（横の主） | 3 | 340x210 | 7.45 | 7 | 362x167 |
| 1280x720（PC） | 1 | 340x210 | 3.76 | 4 | 320x180 |

`vh >= vw` は CSS px で見ているので、ブラウザ UI が出ていても
実際に見えている高さ基準になる（そのぶん世界が少し広く見えるだけで済む）。

## 描画のたびに transform をリセットする

```js
function render(state) {
  const g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0);       // 前フレームの translate を引きずらない
  g.imageSmoothingEnabled = false;
  g.globalAlpha = 1;                       // alpha の戻し忘れが一番多い
  g.fillStyle = '#25401c';
  g.fillRect(0, 0, view.worldW, view.worldH);

  g.save();
  g.translate(-Math.round(cam.x), -Math.round(cam.y));   // 端数はドットを滲ませる
  drawTerrain(g, state);
  drawEntities(g, state);
  g.restore();

  drawOverlay(g, state);   // 画面全体に掛けるもの（夜の色味・警告枠）
  drawUI(g, state);        // 画面に貼り付くもの（スティック・レティクル）
}
```

- 画面に貼り付く UI は `cam` の translate の**外**で描く。ワールド座標で描きたいときは
  `cam.x + screenX / view.cssPerWorld` で変換する。
- ワールド外を参照するときは `Math.round` した整数座標で描画する。
- 背景は「毎フレーム全画面塗り直し」でよい（ベース色 → 地形画像のブリット）。

## カメラ

```js
const cam = { x: 0, y: 0 };

function updateCamera(s, dt) {
  const lead = 18;   // 進行方向に少し先を見せる
  const fx = s.player.dir === 1 ? -1 : s.player.dir === 2 ? 1 : 0;
  const fy = s.player.dir === 3 ? -1 : s.player.dir === 0 ? 1 : 0;
  const k = 1 - Math.exp(-6 * dt);                 // 指数補間（フレームレート非依存）
  cam.x += (s.player.x + fx * lead - view.worldW / 2 - cam.x) * k;
  cam.y += (s.player.y + fy * lead - view.worldH / 2 - cam.y) * k;
  cam.x = view.worldW >= s.W ? (s.W - view.worldW) / 2 : clamp(cam.x, 0, s.W - view.worldW);
  cam.y = view.worldH >= s.H ? (s.H - view.worldH) / 2 : clamp(cam.y, 0, s.H - view.worldH);
}
```

ワールドが画面より狭いときは中央に固定する（左に寄ると「見切れている」ように見える）。

## 地形を焼く

広い地形は毎フレーム描かない。**1枚のオフスクリーンキャンバスに焼いてブリットする**。

```js
let SCENE = { day: -1, terrain: null };

function ensureTerrain(s) {
  if (SCENE.day === s.stageId && SCENE.terrain) return;
  SCENE.day = s.stageId;
  const cv = document.createElement('canvas');
  cv.width = s.W; cv.height = s.H;
  const g = cv.getContext('2d');
  paintTerrain(g, s);              // 草・池・道・茂みなどを一度だけ描く
  SCENE.terrain = cv;
}

// render 内
g.drawImage(SCENE.terrain, 0, 0);
```

- ステージ（面）が変わったら作り直す。**動的に消すオブジェクト（岩・敵・宝）は焼かない**。
  焼くと消せなくなる。焼くのは「動かない背景」だけ。
- 手続き描画はシード付き乱数 (`mulberry32`) を使う。同じ面なら毎回同じ地形になる。

## 落とし穴

| 症状 | 原因 |
| --- | --- |
| ドットが1px幅と2px幅で混ざる（滲む） | `k` が非整数、または `translate` が端数 |
| 画面端に白い帯 | `canvas { width:100%; height:100% }` が効いていない（親が `inset:0` でない） |
| 回転後に間延びする | `orientationchange` の直後に測ってまだ古いサイズ。`setTimeout` 250ms を入れる |
| 横画面で板がはみ出す・スクロールする | 低い高さに `vw` 基準の余白と文字が効いている。`vh` の `clamp()` にし、板を2カラムにする |
| 横画面でボタンに指が届かない | 右下固定のまま。`bottom` を `calc(safe-area + clamp(18px, 9vh, 48px))` にして右端の中央寄りへ上げる |
| タブレット・PCで異常に拡大される | `k` の上限が無い。`clamp` で天井を付ける |
| 拡大時にキャラだけ滲む | スプライトを `drawImage` で非整数座標・非整数サイズに描いている |
