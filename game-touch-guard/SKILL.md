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

## 適用範囲を決める

- **フルスクリーンのゲーム**（既定）：画面全体を固定し、`document` レベルのピンチ・ずり上がり抑止まで入れる。viewport meta の `maximum-scale=1` / `user-scalable=no` も付ける。
- **ページに埋め込むゲーム**：固定用 CSS（`html` / `body` のロックと `.app` の高さ固定）と viewport のズーム制限を省く。JS の画面全体ガード（手順3）は `document` ではなく**ゲームのルート要素**に付け、ゲーム外の本文スクロール・ピンチは標準のまま残す。

## 3つの役割を決める

セレクタはプロジェクトに合わせて読み替える。正本コードは `#game` / `.app` / `.panel` を使う。

| 役割 | 例 | すること |
| --- | --- | --- |
| ゲーム面 | `canvas#game` | タッチの既定動作を全部止め、Pointer Events だけを受ける |
| 画面ルート | `.app` | ビューポートに固定し、ピンチ・ページスクロールを許可しない |
| パネル | `.panel`（タイトル・ポーズ・リザルト） | 縦スクロールだけ許可。ボタンは標準 `click` のまま |

## 手順

1. **画面をビューポートに固定する（CSS・フルスクリーン時）**
   - `*, *::before, *::after { box-sizing: border-box; }` を入れ、`.app` の `100dvh` に padding が加算されないようにする。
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
   - `guardRoot`（フルスクリーンは `document`、埋め込みはゲームのルート要素）の `touchmove` を `{ passive: false }` で監視する。
     - 2本指以上 → `preventDefault()`（ピンチ）
     - スクロール可能な `.panel` 内の単指ドラッグ → 通す（パネルのスクロール）
     - それ以外の単指ドラッグ → `preventDefault()`（ページのラバーバンド）
   - iOS Safari の `gesturestart` / `gesturechange` / `gestureend` を `guardRoot` の capture で `preventDefault()`。
   - `touchend` / `touchcancel` で検証用のラッチを戻す。
   - **埋め込み時は `guardRoot` をゲームのルート要素にする**。`document` に付けると本文のスクロールやピンチまで止まる。

4. **重なる HTML UI とパネルを生かす（CSS）**
   - HUD やオーバーレイの外枠は `pointer-events: none`、実際に押すパネル・ボタンだけ `auto`。
   - `.overlay` は `position: absolute; inset: 0; z-index: 1; display: grid; place-items: center; padding: 16px;` で `.stage` 全体に重ねる。位置指定がないと Canvas が手前に描画され、ボタンのタップが Canvas に吸われる。
   - `.overlay` の高さを確定させ、`.panel` の `max-height: 100%` が効くようにする（長いパネルは内部スクロールで末尾まで到達できること）。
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
- [ ] ボタンの中心で `document.elementFromPoint()` がボタン（またはその子）を返し、タップが Canvas に吸われない。
- [ ] パネルに長い内容を入れても `max-height` が効き、末尾のボタンまでスクロールして押せる。
- [ ] 320 / 390 / 414 / 横向き / 1280 でスクロールも見切れもなく、コンソールエラー0件。
- [ ] 埋め込み時は、ゲーム外の本文が単指でスクロールでき、2本指ピンチも標準のまま効く。
- [ ] 実機で確認できたことと、ヘッドレスでしか確認していないことを分けて報告する。

## 落とし穴

| 症状 | 原因と対処 |
| --- | --- |
| CSS を入れたのにピンチが残る | `user-scalable=no` は iOS で無視される。`gesture*` と `document` の複数指 `touchmove` を両方止める |
| パネルがスクロールできない | `document` の `touchmove` を一律 `preventDefault()` した。スクロール可能な `.panel` 内の単指だけ通す |
| ボタンが押せない・反応が鈍い | ボタンやパネルに `touchstart` の `preventDefault()` を当てた。Canvas に限定する |
| ボタンのタップが Canvas に吸われる | `.overlay` が `position: static` で、絶対配置の Canvas より下に描画されている。`.overlay { position: absolute; inset: 0; z-index: 1 }` を付ける |
| 長いパネルの末尾までスクロールできない | `.overlay` の高さが未確定で `max-height: 100%` が効いていない。`.overlay` を `position: absolute; inset: 0` で `.stage` に収める |
| `.app` が画面高より高くなりフッターが見切れる | content-box のまま `height: 100dvh` に padding が加算されている。`box-sizing: border-box` を `.app`（または全体）に指定する |
| 埋め込みページの本文がスクロールできない | B 節のリスナーを `document` に付けている。`guardRoot` をゲームのルート要素にし、viewport のズーム制限も外す |
| ゲーム中に指を離しても動き続ける | `pointercancel` / `lostpointercapture` / `visibilitychange` でポインターを消していない |
| 長押しでメニューが出る | `touchstart` が `passive` のまま、または `contextmenu` を止めていない。`{ passive: false }` を明示する |
| 下から引っぱると画面が持ち上がる | `overscroll-behavior` だけでは足りない。`body` を `fixed; inset: 0` にし、`document` の `touchmove` でも止める |
| 横向きでパネルが見切れる | 画面固定の高さに合わせ、パネルは `max-height: 100%` + 内部スクロールにする |
| 隠したボタンが Space で再発火する | 画面遷移時に `document.activeElement.blur()` を呼ぶ |

## 既存スキルとの関係

`mobile-game` / `mobile-game-lite` の誤爆防止と重なる。差分は「画面ルートの固定」「`guardRoot` のピンチ・ラバーバンド抑止」「スクロール可能なパネルの例外」「`pointercancel` / `lostpointercapture` の後始末」。
両方入れる場合は二重にリスナーを付けず、`./references/implementation.md` と既存 CSS を突き合わせて一本化する。
