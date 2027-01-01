---
name: game-touch-guard
description: "HTMLゲームで、iOS Chrome / Safari の長押しルーペ・文字選択・コンテキストメニュー・ダブルタップズーム・ピンチズーム・ページ全体のずり上がり（ラバーバンド）を抑止したいときに使う。Canvas のゲーム入力は Pointer Events に保ち、重なる HTML の操作 UI とパネル内スクロールは生かす。検証手順と実機で確認すべき項目を含む。"
---

# ゲーム向けタッチ入力ガード

Canvas + HTML UI のブラウザゲームから、iOS の「余計な操作」を消すための手順。
**保護はゲーム画面に限定**し、Canvas の操作と HTML のボタン・スクロール可能なパネルは壊さない。

- 対象: iOS Safari / iPhone Chrome（WebKit）、Android Chrome、デスクトップのマウス
- 対象外: OS のホームインジケータ操作、Safari のブラウザ UI 操作、OS のアクセシビリティズーム

## 索引

| 知りたいこと | 場所 |
| --- | --- |
| CSS / JS の正本コードと適応方法 | `./references/implementation.md` |
| ヘッドレス検証・実機チェック・未確認の書き方 | `./references/verification.md` |

## 3つの役割を決める

セレクタはプロジェクトに合わせて読み替える。正本コードは `#game` / `.app` / `.panel` を使う。

| 役割 | 例 | すること |
| --- | --- | --- |
| ゲーム面 | `canvas#game` | タッチの既定動作を全部止め、Pointer Events だけを受ける |
| 画面ルート | `.app` | ビューポートに固定し、ピンチ・ページスクロールを許可しない |
| パネル | `.panel`（タイトル・ポーズ・リザルト） | 縦スクロールだけ許可。ボタンは標準 `click` のまま |

## 手順

1. **画面をビューポートに固定する（CSS）**
   - `html` は `height: 100%; overflow: hidden; overscroll-behavior: none; touch-action: pan-y;`。
   - `body` は `position: fixed; inset: 0; width: 100%; height: 100%; overflow: hidden; overscroll-behavior: none; touch-action: pan-y;`。
   - `.app` は `height: 100dvh; overflow: hidden; touch-action: pan-y;`。
   - `touch-action: pan-y` は「縦パンだけ許可、ピンチ・ダブルタップズームは許可しない」の意味。
     `none` を画面全体に敷くとパネルがスクロールできなくなるので、Canvas 以外には `pan-y` を使う。
   - viewport meta の `user-scalable=no` / `maximum-scale=1` は保険。iOS Safari は無視することがあるので頼らない。

2. **Canvas の入力ガード（CSS + JS）**
   - `#game` に `touch-action: none`、`user-select: none`、`-webkit-touch-callout: none`、`-webkit-tap-highlight-color: transparent`。
   - `touchstart` / `touchmove` は `{ passive: false }` を明示して `preventDefault()`。
   - `contextmenu` も `preventDefault()`。`passive: true` や未指定だと `preventDefault()` が無視される。

3. **画面全体のピンチとずり上がりを止める（JS）**
   - `document` の `touchmove` を `{ passive: false }` で監視する。
     - 2本指以上 → `preventDefault()`（ピンチ）
     - スクロール可能な `.panel` 内の単指ドラッグ → 通す（パネルのスクロール）
     - それ以外の単指ドラッグ → `preventDefault()`（ページのラバーバンド）
   - iOS Safari の `gesturestart` / `gesturechange` / `gestureend` を `document` の capture で `preventDefault()`。
   - `touchend` / `touchcancel` で検証用のラッチを戻す。

4. **重なる HTML UI とパネルを生かす（CSS）**
   - HUD やオーバーレイの外枠は `pointer-events: none`、実際に押すパネル・ボタンだけ `auto`。
   - ボタンは `touch-action: manipulation`（`:active` の押下感を残す）と 44px 以上のヒットエリア。
   - パネルは `overflow-y: auto; overflow-x: hidden; touch-action: pan-y; overscroll-behavior: contain;`。
   - パネル内の文字は選択を切ってよいが、本文として読ませる領域は `.selectable` などで `user-select: text` に戻す。
   - パネルを開いたボタンが非表示になる画面では、遷移時に `blur()` して Space での再発火を防ぐ。

5. **ゲーム入力は Pointer Events に置き換える**
   - `pointerdown` / `pointermove` / `pointerup` / `pointercancel` を `pointerId` ごとに `Map` で管理する。
   - `pointerdown` で `setPointerCapture()`（`try/catch`）。`pointerup` / `pointercancel` / `lostpointercapture` で必ず削除する。
   - ゲーム操作に `click` を使わない。メニューのボタンは標準 `click` のまま。
   - `touchstart` を `preventDefault()` しても Pointer Events は届く（Chromium の CDP で確認済み）。実機で `pointerdown` が来ることを必ず確認する。
   - `visibilitychange` / `blur` でポインターを全消去し、そのままポーズする。

6. **検証する**
   - 静的チェック → ヘッドレス（計算済みスタイル・合成イベント・タッチ相当）→ 実機。
   - コピペ用の検証コードと確認項目は `./references/verification.md`。

## 受け入れ条件

- [ ] Canvas を1〜2秒長押ししても、ルーペ・選択・コンテキストメニューが出ない。
- [ ] 画面のどこを2本指でピンチしても拡大しない（`visualViewport.scale` が増えない）。
- [ ] ダブルタップで拡大しない。
- [ ] パネル外（下ベゼル付近・余白・フッター）を上へ引っぱっても、画面全体が動かない・スクロールしない。
- [ ] スクロールが必要なパネルは、単指で縦にスクロールできる。
- [ ] HTML のボタンはタップ・標準 `click` で動き、`:active` の押下感も残る。
- [ ] タップ・ドラッグ・長押し・2本指のゲーム操作が動く。指を離す／キャンセルすると必ず止まる。
- [ ] 320 / 390 / 414 / 横向き / 1280 でスクロールも見切れもなく、コンソールエラー0件。
- [ ] 実機で確認できたことと、ヘッドレスでしか確認していないことを分けて報告する。

## 落とし穴

| 症状 | 原因と対処 |
| --- | --- |
| CSS を入れたのにピンチが残る | `user-scalable=no` は iOS で無視される。`gesture*` と `document` の複数指 `touchmove` を両方止める |
| パネルがスクロールできない | `document` の `touchmove` を一律 `preventDefault()` した。スクロール可能な `.panel` 内の単指だけ通す |
| ボタンが押せない・反応が鈍い | ボタンやパネルに `touchstart` の `preventDefault()` を当てた。Canvas に限定する |
| ゲーム中に指を離しても動き続ける | `pointercancel` / `lostpointercapture` / `visibilitychange` でポインターを消していない |
| 長押しでメニューが出る | `touchstart` が `passive` のまま、または `contextmenu` を止めていない。`{ passive: false }` を明示する |
| 下から引っぱると画面が持ち上がる | `overscroll-behavior` だけでは足りない。`body` を `fixed; inset: 0` にし、`document` の `touchmove` でも止める |
| 横向きでパネルが見切れる | 画面固定の高さに合わせ、パネルは `max-height: 100%` + 内部スクロールにする |
| 隠したボタンが Space で再発火する | 画面遷移時に `document.activeElement.blur()` を呼ぶ |

## 既存スキルとの関係

`mobile-game` / `mobile-game-lite` の誤爆防止と重なる。差分は「画面ルートの固定」「`document` のピンチ・ラバーバンド抑止」「スクロール可能なパネルの例外」「`pointercancel` / `lostpointercapture` の後始末」。
両方入れる場合は二重にリスナーを付けず、`./references/implementation.md` と既存 CSS を突き合わせて一本化する。
