# 向き（既定は縦、横は明示指示があるときだけ）

## 目次

- 決め方
- 縦横の差分
- 実装に残すもの
- 端末の回転と逆の向き
- 横ゲームで縦持ちを弾く（任意）

## 決め方

- **指示が無ければ縦画面（portrait）で作る。**「スマホで遊べるゲーム」は縦の依頼と解釈する。
  勝手に横画面向けの設計にしない。
- 横画面は「横画面で」「横向きのシューティング」のような**明示的な指示があるときだけ**。
  迷う表現なら縦を選び、横が良さそうなら一言確認する。
- 向きは `scaffold.mjs --orientation portrait|landscape` で決める（既定 `portrait`）。
  `--landscape` の省略形もある。

## 縦横の差分

| 項目 | 縦（既定） | 横（明示指示のみ） |
| --- | --- | --- |
| 設計エリア | 170x340 | 340x210 |
| アクションボタン | 右下、`bottom` はセーフエリア＋親指の届く範囲 | 右端の中央寄り（画面が低いので下に寄せすぎない） |
| 画面（HUB） | 板は幅 460px まで・画面の下に置く | 板は幅 720px まで・`vh` 基準の文字と余白・2カラム |
| 検証の主ビューポート | 390x844 | 844x390（高さ390が最も厳しい） |
| 向くゲーム | 見下ろし・収集・パズル | 横スクロール・STG・レース |

## 実装に残すもの

- `<html data-orient="portrait|landscape">`（CSS のプリセット切替。レイアウトは
  `./references/mobile-css.md` の「縦と横」節）
- `script.js` の `ORIENT` 定数と `CFG.orientation`（ロジック・HUD の分岐用）

## 端末の回転と逆の向き

- **端末の回転でゲームの向きは変えない。** `resize()` が端末の向きから変えるのは
  「使う設計エリア」と k だけで、縦のゲームを横にしても世界が横長に映るだけ。
- 逆の向きは「崩れないが最適ではない」を目標にする。HUD とボタンが重ならなければ合格。
- 正方形に近い画面は `vh >= vw` で縦側に倒れる。気になるなら比率で切り分ける。

## 横ゲームで縦持ちを弾く（任意）

「回して遊んで」を1枚出す。**端末の向きを見るためだけにメディアクエリを使ってよい**
（主向きの切替に使わないのが原則。ここはゲームのレイアウトではなく端末の状態の話）。

```html
<!-- index.html -->
<div id="rotate" role="status">端末を横向きにしてください</div>
```

```css
#rotate { display: none; }
html[data-orient="landscape"] #rotate {
  position: fixed; inset: 0; z-index: 30;   /* .screen (z-index:10) より上 */
  display: none; align-items: center; justify-content: center;
  touch-action: none;
  padding: calc(var(--safe-t) + 16px) calc(var(--safe-r) + 16px)
           calc(var(--safe-b) + 16px) calc(var(--safe-l) + 16px);
  background: rgba(9, 16, 7, .96);
  font-size: 18px; font-weight: 800; text-align: center;
}
@media (orientation: portrait) {
  html[data-orient="landscape"] #rotate { display: flex; }
}
```

```js
// 案内を出している間はゲームを進めない（自動ポーズ）
window.addEventListener('resize', () => {
  if (ORIENT !== 'landscape' || !state) return;
  if (window.innerHeight > window.innerWidth && state.phase === 'playing') state.phase = 'pause';
});
```
