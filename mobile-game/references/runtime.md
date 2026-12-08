# 実行時まわり（音・ポーズ・配布）

## 目次

- 音は最初のタップで解錠する
- ポーズ（タブ・アプリ切替）
- file:// で開いて動くこと
- 配布

## 音は最初のタップで解錠する

`AudioContext` はユーザー操作より前に作ると鳴らない。**スタートボタンの押下で
`new AudioContext()` ＋ `resume()`**、以降は `visibilitychange` で止める。
音が無くても遊べるように作る。実装は `./assets/template/script.js` の `SND`。

- 効果音は WebAudio の短いオシレータで足りる（音声アセット不要）。
- `AudioContext` が無い環境では黙って諦める（`if (!AC) return null`）。
- ミュート切り替えをポーズ画面に置くと、音が苦手な人にも遊べる。

## ポーズ（タブ・アプリ切替）

- `document.visibilitychange` で `hidden` になったら `phase = 'pause'`。
  裏で時間が進むと理不尽になる。
- ポーズ解除では `last = 0` にして `dt` の飛びを防ぐ。`update` 側にも `Math.min(dt, 0.05)`。
- ポーズ画面には必ず「つづける」を置く（戻る手段が無いのが一番の事故）。
- ポーズ画面も HUB の一部。世界を見せたまま板を出す（`./references/hub-screens.md`）。
  開いている画面を呼ぶ HUD のボタンは消す（板の下に隠れて押せてしまう）。

## file:// で開いて動くこと

- 既定はビルド無し。`index.html` を開けば動く。
- `index.html` はマークアップだけ。`<style>` / `<script>` のインラインは書かず、
  4点セット（`index.html` / `styles.css` / `script.js` / `assets/`）を保つ。
- **ES Modules と `fetch` は使わない**（`file://` では失敗する）。`script.js` は
  1ファイルのまま節で分ける（1節150行が目安）。
- 相対パスで組む。一式セットで移動しないと画像が切れる。
- 3D（three.js）は例外。ライブラリの import とアセットに HTTP が要る（`./references/threejs.md`）。

## 配布

- 画像は `assets/` に実体で置き、1枚 500KB を超えたら圧縮する
  （image-compress スキルが使える環境ならそれに従う）。
- 1ファイルにまとめたい要求があれば、ビルドツールを勝手に足さず**先に確認する**。
