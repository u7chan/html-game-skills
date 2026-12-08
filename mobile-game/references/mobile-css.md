# モバイル向けCSS（誤爆防止つき）

外せない規則と、テンプレートに無い差分だけ。**一式の正本は `./assets/template/styles.css`**。
コメントの「なぜ」を消さずに残すと、後で緩めたときに理由が分かる。

## 目次

- リセットと誤爆防止（必ず入れる）
- 押せる要素（要点）
- レイヤ構造（要点）
- 縦と横（既定は縦、`data-orient` で切替）
- 文字サイズ
- 避けたい書き方

## リセットと誤爆防止（必ず入れる）

```css
:root {
  --cream: #ffeecb;
  --ink: #12180c;
  --line: rgba(255, 238, 203, .34);
  --safe-t: env(safe-area-inset-top, 0px);
  --safe-b: env(safe-area-inset-bottom, 0px);
  --safe-l: env(safe-area-inset-left, 0px);
  --safe-r: env(safe-area-inset-right, 0px);
}

* { box-sizing: border-box; }

html, body {
  margin: 0;
  padding: 0;
  height: 100%;
  overflow: hidden;          /* スクロールバーを出さない */
  overscroll-behavior: none; /* 引っぱって更新・バウンドを止める */
  background: #0d1409;
}

body {
  font-family: "Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif;
  color: var(--cream);
  -webkit-font-smoothing: antialiased;
  /* iOS のダブルタップ拡大を止める（touch-action: manipulation と併用） */
  touch-action: manipulation;
}

/* ゲーム面は「触るもの」。選択・コピー・コールアウト・タップハイライトを全部切る */
#app {
  position: fixed;
  inset: 0;                 /* 100dvh より確実。URLバーの伸縮でも追従する */
  overflow: hidden;
  touch-action: none;       /* ブラウザのジェスチャを全部もらう */
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;          /* iOS の長押しメニュー */
  -webkit-tap-highlight-color: transparent;
}

/* どうしても読み物として選択させたい領域だけ opt-in する */
#app .selectable,
#app .selectable * {
  -webkit-user-select: text;
  user-select: text;
  -webkit-touch-callout: default;
}

canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;   /* 拡大はブラウザに任せる */
  image-rendering: crisp-edges;
  -webkit-user-drag: none;
}

img { -webkit-user-drag: none; }
```

### ズームを止める（CSS + JS）

`user-scalable=no` / `maximum-scale=1` は iOS 10+ のピンチには効かない。止めているのは次の仕組み。

- ゲーム面: `#app { touch-action: none }`。
- 画面（HUB）: `.screen { touch-action: pan-y }`。**スクロールコンテナ自身の値が効く**ので、
  祖先の `none` があっても縦スクロールは残り、ピンチとダブルタップだけを禁められる。
- ボタン: `touch-action: manipulation`（`:active` を残す）。
- JS: iOS のピンチは `gesture*` を止める（`touch-action` だけでは足りない端末がある）。

```js
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener('contextmenu', (e) => e.preventDefault());
```

## 押せる要素（要点）

- ヒットエリアは **44px 以上**。HUD の中の小さいボタンも例外にしない。
- `touch-action: manipulation`（`none` にすると `:active` の押下感が消える）。
- `:active` の見た目は `transform` / `box-shadow` で動かす（`display` を変えるとレイアウトが跳ねる）。
- `:focus-visible` の枠は残す（キーボード操作）。
- メニューのボタンは `min-height: 54px` を目安に。定義は `./assets/template/styles.css` の
  「HUD」「コントロール」「画面」節をそのまま使う。

## レイヤ構造（要点）

```css
#hud      { position: absolute; inset: 0 0 auto 0; pointer-events: none; }
#controls { position: absolute; inset: 0; pointer-events: none; }  /* 子だけ auto */
.screen   { position: absolute; inset: 0; display: flex; align-items: flex-end;
            justify-content: center; z-index: 10; overflow: auto;
            touch-action: pan-y; }   /* 縦スクロールは残し、ズームは禁める。
                                        中央寄せはカードに見えるので使わない */
.screen.hidden { display: none; }   /* DOM から消さない。focus 順が壊れる */

/* 画面が開いている間はゲームの操作系を止める。世界（canvas）は隠さない */
body.modal #controls,
body.modal #toast { display: none; }
body[data-screen="title"] #hud,
body[data-screen="result"] #hud { display: none; }
body[data-screen="pause"] #btn-pause { visibility: hidden; }
```

- `#controls` は全画面の透過レイヤにし、ボタンにだけ `pointer-events: auto` を与える。
  こうすると**ボタンの上のタッチはキャンバスに届かない**ので、入力側の除外処理が要らない。
- `.screen` に背景色を置かない。世界を暗幕で覆うと、それだけで Web のモーダルになる。
  暗くするのは足元のグラデだけ（`hub-screens.md`）。
- HUD は画面ごとに出す／引っ込めるを決める。ポーズは数字を残すと「止まっている」ことが伝わる。
  ただし開いている画面を呼ぶボタンは `visibility: hidden` で消す。
- セーフエリアは `padding` で避ける。`top: 12px` の固定はノッチで隠れる。
  実例は `./assets/template/styles.css` の `#hud` / `.ctrl-round`。

## 縦と横（既定は縦、`data-orient` で切替）

既定は縦。横は scaffold の `--orientation landscape` を明示されたときだけ作る。
切替は `@media (orientation: ...)` ではなく **`html[data-orient]`** で行う。
メディアクエリは「端末の向き」で発火するので、端末を回しただけでレイアウトが別物になる。
ゲームの主向きは文書に固定し、回転で変えるのはスケーリングだけにする。

```css
/* 横画面プリセット: html[data-orient="landscape"] のときだけ効く。縦のゲームには無影響 */
html[data-orient="landscape"] .ctrl-round {
  right: calc(var(--safe-r) + clamp(16px, 4vw, 34px));
  bottom: calc(var(--safe-b) + clamp(18px, 9vh, 48px));   /* 画面が低い。下に寄せすぎない */
  width: clamp(64px, 22vh, 96px);
}
html[data-orient="landscape"] .screen {
  padding: calc(var(--safe-t) + 10px) calc(var(--safe-r) + 18px)
           calc(var(--safe-b) + 10px) calc(var(--safe-l) + 18px);
}
/* 横は高さが足りない。板を2カラムにして、縦に伸びる要素（howto）を左に寄せる */
html[data-orient="landscape"] .board { width: min(720px, 100%); }
html[data-orient="landscape"] .board-compact { width: min(560px, 100%); }
html[data-orient="landscape"] .board-compact .board-main { align-self: center; }
html[data-orient="landscape"] .board-face {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(190px, 270px);
  gap: 0 18px;
  align-items: start;
  padding: 20px 16px 14px;
  text-align: left;
}
html[data-orient="landscape"] .board-kicker { font-size: clamp(10px, 2.6vh, 11px); }
html[data-orient="landscape"] .board-title { margin-bottom: 5px; font-size: clamp(20px, 6.2vh, 28px); }
html[data-orient="landscape"] .board-lead { margin-bottom: 7px; font-size: clamp(12px, 3.2vh, 14px); }
html[data-orient="landscape"] .howto { gap: 2px; margin-bottom: 0; }
html[data-orient="landscape"] .howto li { padding: 3px 0; font-size: clamp(12px, 3.1vh, 13px); }
html[data-orient="landscape"] .plaque { min-height: 46px; padding: 8px 12px; margin-bottom: 7px; font-size: clamp(15px, 3.8vh, 17px); }
html[data-orient="landscape"] .board-note { font-size: clamp(10px, 2.6vh, 11px); }
html[data-orient="landscape"] .record-sheet { margin-top: 6px; margin-bottom: 0; padding: 8px 10px; }
html[data-orient="landscape"] .stats { font-size: clamp(12px, 3.2vh, 14px); }
```

- 横の敵は**高さ**（844x390）。余白と文字は `vh` の `clamp()` にする。
  横で `vw` 基準のままだと、板が縦に伸びて `.screen` がスクロールする。
- アクションボタンは下すぎると親指を曲げることになる。`bottom` を `vh` で調整し、
  右端の中央寄りに置く。ノッチは横に来るので `--safe-l` / `--safe-r` を必ず足す。
- 逆の向き（横ゲームの縦持ち）は「崩れない」だけを目標にし、主向きだけ詰める。
- 回転促し（横ゲームで縦持ちを弾く案内）の実装は `./references/orientation.md`。

## 文字サイズ

階層を決めておくと迷わない。**本文は 16px を目標の下限、HUD の数字は 14px、注記は 12px**。
それ未満は使わない。

```css
/* HUD の数字は 14px を下限に（clamp の下限がそのまま下限） */
.chip  { font-size: clamp(14px, 3.6vw, 18px); }

/* 見出しと説明文。板の中は 13px まで許容（横画面の高さを優先） */
.board-title { font-size: clamp(26px, 8vw, 42px); }
.board-lead  { font-size: clamp(13px, 3.5vw, 15px); line-height: 1.6; }
.howto li    { font-size: clamp(13px, 3.4vw, 14px); }

/* 注記（PC 操作説明など）は 12px まで */
.board-note  { font-size: clamp(12px, 3vw, 13px); }

/* 数字が動く HUD は等幅数字にするとガタつかない */
.chip b { font-variant-numeric: tabular-nums; }
```

`vw` 基準の `clamp` は横画面で文字が大きくなりすぎる。横は `vh` に差し替える
（上の横プリセットを参照）。

## 避けたい書き方

| 書き方 | 起きること |
| --- | --- |
| `height: 100vh` | URLバー表示時に下が隠れる。`height: 100%`＋`position: fixed` にする |
| `body { user-select: none }` だけ | iOS の長押しメニューは消えない。`-webkit-touch-callout` も要る |
| `touch-action: none` をボタンに | `:active` の押下感が消える。`manipulation` を使う |
| `:active` の見た目に `display` 変更 | レイアウトが跳ねる。`transform` / `box-shadow` にする |
| ループ内での `classList.toggle` 連打 | スタイル再計算でカクつく。直前値と比較して変わったときだけ |
| `overflow: hidden` を `body` だけに | 大きくスクロールした時のバウンドで白い帯が出る。`html` にも |
| `@media (orientation: landscape)` でレイアウト切替 | 端末を回すだけで縦のゲームが横レイアウトになる。主向きは `html[data-orient]` で固定する |
| 横画面で `vw` 基準の余白・文字 | 高さ390の端末で縦に伸び、板がスクロールする。`vh` の `clamp()` にする |
| 中央寄せの `.board` ＋ 全画面の暗幕 | Web アプリのモーダル。世界の中の HUB にする（`hub-screens.md`） |
| `backdrop-filter: blur()` を画面全体に | iOS のシートに見える。背景は素通しにする |
| `border-radius: 16px` ＋拡散した `box-shadow` | カードに見える。板は角を立て、厚みは下方向の硬い影で出す |
| `user-scalable=no` だけでズームを止める | iOS 10+ のピンチには効かない。`touch-action` と `gesture*` の `preventDefault` を併用する |
