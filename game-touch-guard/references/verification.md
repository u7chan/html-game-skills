# 検証（入力ガード）

3層に分ける。**静的チェック → ヘッドレス → 実機**。
入力ガードは「見た目が同じ」だけでは合格にできない。計算済みスタイル・イベントの分岐・実際のタッチ相当イベントを見る。

## 目次

- 1. 静的チェック
- 2. 計算済みスタイルと画面固定
- 3. 合成イベントでガードの分岐を確認
- 4. タッチ相当イベント（CDP）で確認
- 5. 実機（iPhone Chrome / Safari）チェック
- 6. 何を「未確認」と言うか
- 7. 検証用フック

## 1. 静的チェック

```bash
node --check script.js
grep -nE '<style|<script[^>]*>[^<]' index.html && echo "インラインあり（要修正）"
```

CSS に `touch-action` / `overflow` / `overscroll-behavior` を入れたら、ファイルの括弧と参照切れも確認する。

## 2. 計算済みスタイルと画面固定

ヘッドレスブラウザで開き、`page.evaluate()` で次を確認する。期待値と違えば、その場で CSS を直す。

```js
const css = await page.evaluate(() => {
  const html = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body);
  const app = document.querySelector('.app');
  const canvas = getComputedStyle(document.querySelector('#game'));
  const panel = getComputedStyle(document.querySelector('.panel'));
  const hud = getComputedStyle(document.querySelector('.hud'));
  return {
    html: [html.overflow, html.overscrollBehavior, html.touchAction],
    body: [body.position, body.overflow, body.overscrollBehavior, body.touchAction, body.userSelect],
    appHeight: app.getBoundingClientRect().height,
    innerHeight,
    appTouch: getComputedStyle(app).touchAction,
    canvasTouch: canvas.touchAction,
    canvasSelect: canvas.userSelect,
    panelTouch: panel.touchAction,
    panelOverflowY: panel.overflowY,
    hudPointer: hud.pointerEvents,
    buttonTouch: getComputedStyle(document.querySelector('button')).touchAction,
  };
});
```

期待値の目安:

| 対象 | 期待値 |
| --- | --- |
| `html` | `overflow: hidden`, `overscroll-behavior: none`, `touch-action: pan-y` |
| `body` | `position: fixed`, `overflow: hidden`, `overscroll-behavior: none`, `touch-action: pan-y` |
| `.app` | 高さが `innerHeight` とほぼ一致（±1px）、`overflow: hidden`, `touch-action: pan-y` |
| `#game` | `touch-action: none`, `user-select: none` |
| `.panel` | `touch-action: pan-y`, `overflow-y: auto` |
| HUD・オーバーレイ外枠 | `pointer-events: none`（パネルとボタンは `auto`） |
| ボタン | `touch-action: manipulation` |
| `body` の `user-select` | 本文を選択できるなら `auto` のまま（`none` にしない） |

画面固定の確認:

```js
const lock = await page.evaluate(async () => {
  window.scrollTo(0, 300);
  document.documentElement.scrollTop = 150;
  document.body.scrollTop = 150;
  await new Promise((r) => setTimeout(r, 80));
  return {
    scrollY: window.scrollY,
    docTop: document.documentElement.scrollTop,
    bodyTop: document.body.scrollTop,
    bodyRectTop: document.body.getBoundingClientRect().top,
    scrollW: document.documentElement.scrollWidth,
    innerW: innerWidth,
  };
});
// すべて 0、横スクロールなし（scrollW <= innerW）が合格
```

幅は **主向き（390x844 など）／小さい縦（320x568）／横向き（667x375, 844x390）／PC（1280x800）** を見る。
各幅で次を確認する:

- `.app` の高さが `innerHeight` と一致し、フッターが見切れない
- `#game` の矩形が `.stage` のクライアント領域と一致する
- 表示中のパネルが `.stage` 内に収まる（収まらない場合はパネル内スクロールができる）
- ページの横スクロールが出ない

## 3. 合成イベントでガードの分岐を確認

`TouchEvent` を合成して、`preventDefault()` される／されないの分岐を直接見る。
**`touchstart` を止めるのは Canvas だけで、ボタンとパネルは止めない**ことが肝。

```js
const guard = await page.evaluate(() => {
  const canvas = document.querySelector('#game');
  const panel = document.querySelector('.panel:not([hidden])');
  const btn = panel.querySelector('button');
  const footer = document.querySelector('.telemetry') || document.querySelector('.app');

  const mk = (id, target, x = 0, y = 0) => new Touch({
    identifier: id, target, clientX: x, clientY: y, pageX: x, pageY: y,
  });
  const fire = (type, target, touches, changed = touches) => {
    const ev = new TouchEvent(type, {
      bubbles: true, cancelable: true, composed: true,
      touches, targetTouches: touches, changedTouches: changed,
    });
    target.dispatchEvent(ev);
    return ev.defaultPrevented;
  };
  const reset = () => fire('touchend', document, [], [mk(99, document)]);
  const snap = () => window.__touchGuard.snapshot();

  reset();
  const out = {};
  out.canvasStart = fire('touchstart', canvas, [mk(1, canvas)]);
  out.buttonStart = fire('touchstart', btn, [mk(2, btn)]);
  out.panelStart = fire('touchstart', panel, [mk(3, panel)]);
  reset();

  const pull0 = snap().pullBlocked;
  out.footerMove = fire('touchmove', footer, [mk(10, footer)]);
  out.pullDelta = snap().pullBlocked - pull0;
  const pull1 = snap().pullBlocked;
  out.canvasMove = fire('touchmove', canvas, [mk(11, canvas)]);
  out.canvasPullDelta = snap().pullBlocked - pull1;
  reset();

  // パネルを一時的に溢れさせて、単指スクロールだけ通ることを見る
  panel.style.maxHeight = '100px';
  out.scrollPanelMove = fire('touchmove', panel, [mk(12, panel)]);
  const pinchBefore = snap().pinchBlocked;
  const a = mk(13, panel);
  const b = mk(14, panel);
  out.panelPinch = fire('touchmove', panel, [a, b]);
  out.pinchDelta = snap().pinchBlocked - pinchBefore;
  reset();
  panel.style.maxHeight = '';

  out.gestureStart = (() => {
    const ev = new Event('gesturestart', { bubbles: true, cancelable: true });
    canvas.dispatchEvent(ev);
    return ev.defaultPrevented;
  })();
  out.contextmenu = (() => {
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    canvas.dispatchEvent(ev);
    return ev.defaultPrevented;
  })();
  return out;
});
```

合格の目安:

| チェック | 期待 |
| --- | --- |
| `canvasStart` | `true`（`touchstart` を抑止） |
| `buttonStart` / `panelStart` | `false`（標準のタップを残す） |
| `footerMove` / `canvasMove` | `true` |
| `pullDelta` | フッター等のドラッグで +1 |
| `canvasPullDelta` | 0（Canvas のドラッグは引っぱりに数えない） |
| `scrollPanelMove` | `false`（パネル内の単指スクロールは通す） |
| `panelPinch` | `true`、`pinchDelta` は 1 ジェスチャーで +1（`touchmove` の連続で増え続けない） |
| `gestureStart` | `true` |
| `contextmenu` | `true` |

- `Touch` コンストラクタは Chromium 系のヘッドレスで使える。使えない環境では CDP のタッチで代用する。
- パネルを溢れさせるために `style.maxHeight` を一時的に変えてよい（検証後に戻す）。
- `gesturechange` / `gestureend` も同様に `defaultPrevented` を確認し、`touchend` でラッチが戻ることも見る。

## 4. タッチ相当イベント（CDP）で確認

合成 `TouchEvent` はブラウザの既定動作や Pointer Events を発生させない。
**`touchstart` を `preventDefault()` しても Pointer Events が届くか**、実タッチに近いイベントで確かめる。
Chromium 系なら CDP の `Input.dispatchTouchEvent` が使える。

```js
const cdp = await context.newCDPSession(page);
await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
```

- `touchPoints` の `id` は **0〜31**。32 以上はエラーになる。
- 2本指は「1本目を `touchStart`」→「2本を `touchStart`」→ `touchMove` → `touchEnd`（空配列）の順で送る。

### 4-1. 単指タッチで Pointer Events が届くか

```js
await send('touchStart', [{ x: tx, y: ty, id: 0 }]);
await page.waitForTimeout(600);
// → snapshot().pointers === 1、長押しチャージ中
await send('touchEnd', []);
// → pointers === 0、スコアや回収数が増える
```

- これが `pointers === 0` のままなら、`touchstart` の `preventDefault()` が Pointer Events を止めている。
  実機でも同じ症状になるので、`touch-action: none` と `touchmove` の抑止だけでルーペが消えるかを含め、
  入力方式を実機で再検討する。

### 4-2. 2本指ピンチ

```js
const cx = 195, cy = 633;   // Canvas 内の点（view 座標）
await send('touchStart', [{ x: cx - 50, y: cy, id: 0 }]);
await send('touchStart', [{ x: cx - 50, y: cy, id: 0 }, { x: cx + 50, y: cy, id: 1 }]);
for (let i = 1; i <= 6; i += 1) {
  await send('touchMove', [
    { x: cx - 50 - i * 6, y: cy, id: 0 },
    { x: cx + 50 + i * 6, y: cy - i * 4, id: 1 },
  ]);
}
// → snapshot().pointers === 2、maxPointers >= 2、pinchBlocked が +1
await send('touchEnd', []);
// → pointers === 0
```

ゲーム画面の中心ではなく、**パネルに隠れていない Canvas の点**で行う。
`visualViewport.scale` と `window.scrollY` が増えないことも見る（ヘッドレスでは scale が動かないことが多い）。

### 4-3. パネル内スクロール（通すべき操作）

パネルが溢れる画面（例: 390x500）で、パネル中央から上へドラッグする。

```js
await send('touchStart', [{ x: px, y: py, id: 0 }]);
for (let i = 1; i <= 8; i += 1) {
  await send('touchMove', [{ x: px, y: py - i * 15, id: 0 }]);
}
await send('touchEnd', []);
// → panel.scrollTop > 0、window.scrollY === 0、pullBlocked は増えない
```

`scrollTop` が 0 のままなら、`document` の `touchmove` がパネル内スクロールまで止めている。
`canScrollInsidePanel()` のセレクタと `scrollHeight > clientHeight + 1` の判定を確認する。

### 4-4. 下ベゼル付近からの引っぱり（止めるべき操作）

```js
const x = 195;
const y = 838;               // innerHeight - 6 付近（パネルの外・ページ下端）
await send('touchStart', [{ x, y, id: 0 }]);
for (let i = 1; i <= 10; i += 1) {
  await send('touchMove', [{ x, y: y - i * 14, id: 0 }]);
}
await send('touchEnd', []);
// → window.scrollY === 0、document.scrollingElement.scrollTop === 0、
//    document.body.getBoundingClientRect().top === 0、pullBlocked が +1
```

- パネルの上で始めたドラッグはパネルスクロールになる。**パネル外（余白・フッター・下ベゼル付近）**で行う。
- `touchStart` の位置がボタンの上だと標準のタップになる。余白を選ぶ。

## 5. 実機（iPhone Chrome / Safari）チェック

ヘッドレスではルーペ・実際のページズーム・ラバーバンドの物理挙動は再現できない。
実機で次を確認し、結果を「実機確認済み」として報告する。

### 見る操作

1. **長押し**：Canvas の上で1〜2秒指を止める → ルーペ・選択・コンテキストメニューが出ない。
2. **ピンチ**：Canvas 上、HUD の上、余白の上で2本指ピンチ → 拡大しない。
3. **ダブルタップ**：Canvas とボタン以外の余白を素早く2回叩く → 拡大しない。
4. **下からの引っぱり**：画面下の余白・フッター付近から上へドラッグ → 画面全体が持ち上がらない・スクロールしない。
5. **パネルスクロール**：横向きや小さい画面でパネルが溢れるとき、パネル内を単指で縦スクロールできる。
6. **HTML ボタン**：スタート・ポーズ・リトライがタップで動き、`:active` の押下感がある。
7. **ゲーム操作**：タップ・ドラッグ・長押し・2本指同時操作が動き、指を離す／アプリを切り替えると止まる。
8. **セーフエリア**：ノッチ・ホームインジケータに HUD やフッターが隠れない。

### 検証カウンタで切り分ける

フッターに `touchstart 抑止` / `contextmenu 抑止` / `ピンチ抑止` / `引っぱり抑止` を出しておくと、実機で原因を切り分けられる。

| 症状 | カウンタ | 意味 |
| --- | --- | --- |
| ピンチで拡大する | ピンチ抑止が増えない | タッチがページに届く前にブラウザ UI・OS 側で処理された（ページ外・システムジェスチャ） |
| ピンチで拡大する | ピンチ抑止は増える | Safari のアクセシビリティズーム等、Web の `preventDefault` の外側。ページ側では対処不可と説明する |
| 下から引っぱると動く | 引っぱり抑止が増えない | システムのホームインジケータ／Safari のブラウザ UI 操作。Web ページからは抑止できない |
| 下から引っぱると動く | 引っぱり抑止は増える | `body` の固定や `touchmove` の停止が効いていない。CSS の `position: fixed`・`overflow: hidden` を再確認 |
| ボタンが効かない | `touchstart 抑止` がボタン押下で増える | ガードが Canvas 以外に漏れている。リスナーの対象を確認 |

- OS のホームインジケータ操作と Safari のブラウザ UI 操作は **Web ページからは抑止できない**。
  「できなかった」ではなく「対象外」として報告する。
- 実機確認は **iPhone Chrome と Safari の両方**で行う。特に Chrome iOS は WKWebView なので挙動が違うことがある。

## 6. 何を「未確認」と言うか

| 項目 | ヘッドレスで分かるか | 書き方 |
| --- | --- | --- |
| 計算済みスタイル・画面固定・レイアウト | ○ | 数値で確認したと書く |
| 合成イベントの `preventDefault` 分岐 | ○ | 分岐を確認したと書く |
| `touchstart` 抑止後の Pointer Events | ○（Chromium の CDP） | 実機は未確認、と分ける |
| CDP のピンチ・パネルスクロール | ○（Chromium 近似） | カウンタと `scrollTop` で確認。実機のズームは未確認 |
| 実際のルーペ・コールアウト | × | 実機で確認するまで「未確認」 |
| 実際のページピンチズーム | × | 実機で確認するまで「未確認」 |
| iOS のラバーバンドの手触り | × | 実機で確認するまで「未確認」 |
| OS・ブラウザ UI のジェスチャ | 対象外 | 「Web ページからは抑止できない」と明記 |

**確かめていないものを「大丈夫」と言わない。** ヘッドレスで通ったことを実機で確認したように書かない。

## 7. 検証用フック

状態を覗くフックを用意すると、ヘッドレス検証と実機の切り分けが速くなる。
本番では `location.search` に `debug` があるときだけ出す、または検証用フッターの表示だけに使う。

```js
window.__touchGuard = {
  snapshot() {
    return {
      pointers: pointers.size,
      maxPointers,
      touchstartBlocked: metrics.touchstartBlocked,
      contextmenuBlocked: metrics.contextmenuBlocked,
      pinchBlocked: metrics.pinchBlocked,
      pullBlocked: metrics.pullBlocked,
    };
  },
};
```

`maxPointers` は `pointerdown` のたびに `Math.max(maxPointers, pointers.size)` で更新する。
検証が終わったら、フックを残す場合は読み取り専用にする（状態を書き換えられる API を本番に残さない）。
