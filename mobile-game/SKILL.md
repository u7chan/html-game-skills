---
name: mobile-game
description: "スマホのブラウザゲームを作る・大きく更新するときに使う。既定は縦画面で、横画面は明示指示があるときだけ。タイトル・ポーズ・リザルトは暗幕＋中央カードの汎用モーダルにせず、世界観に合った HUB で作る。タッチ操作・誤爆防止・ヘッドレス検証まで含めて仕上げる。"
---

# モバイル向けHTMLゲーム

スマホで**両手の親指だけで気持ちよく遊べる**ブラウザゲームを作る規約。
ビルド無し・依存ゼロを既定とし、`index.html` を開けば動く状態を保つ。
**このファイルは索引**。判断に必要な最小限だけを置き、詳細は各ファイルへ。

## 索引

| 知りたいこと | 場所 |
| --- | --- |
| 動く雛形の**正本コード**（読んで改変する） | `./assets/template/` |
| 向きの決め方（既定は縦）・横の差分・回転促し | `./references/orientation.md` |
| タイトル・ポーズ・リザルトを世界観の HUB にする | `./references/hub-screens.md` |
| 整数倍率のスケーリング・カメラ・地形の焼き方 | `./references/viewport-scaling.md` |
| 誤爆防止CSS・レイアウト・文字サイズ・ズーム抑止 | `./references/mobile-css.md` |
| 入力の契約（タッチ/マウス/キーボード）・エイムアシスト | `./references/input-patterns.md` |
| 3D（three.js）で作るときの差分 | `./references/threejs.md` |
| 先に入れる型・事故チェックリスト | `./references/pitfalls.md` |
| 音の解錠・ポーズ・`file://` 配布 | `./references/runtime.md` |
| 検証の手順（ブラウザ・自動プレイ） | `./references/verification.md` |
| 実行する道具（読まなくてよい） | `./scripts/scaffold.mjs` / `sim.mjs` / `self-test.mjs` |

## 受け入れ条件

次を満たすまで終わらない。1つでも欠けたら未完成。

1. スクロールが出ない（`scrollWidth == innerWidth`, `scrollHeight == innerHeight`）。
2. ピンチ・ダブルタップ・長押しで表示が崩れない（拡大もコンテキストメニューも出ない）。
3. プレイ中に文字が選択・コピーされない。
4. 触った位置にスティックが出て、指を離したらキャラが止まる（勝手に動き続けない）。
5. タブを離れる／アプリを切り替えるとポーズする。
6. 画面外の目標（敵・アイテム・ゴール）の方角が分かる。
7. 主向き・逆の向き・PC幅の3つでコンソールエラー0件。
8. 逆の向きでも HUD と操作ボタンが重ならず画面内に収まる。
9. `node --check` と参照切れチェックが通る。
10. タイトル・ポーズ・リザルトが、暗幕＋中央カードの汎用モーダルになっていない（世界の中の HUB として置かれている）。

## 手順

- [ ] **1. 向きと形を決める。** 向きは指示が無ければ縦。3D なら依存の形も確認（`./references/threejs.md`）。
- [ ] **2. 遊びを1文で決める**（操作・ルール・勝敗）。曖昧なら短く確認する。
- [ ] **3. 雛形を出す**（正本は `./assets/template/`）。
- [ ] **4. 実装する**：状態 → 更新（純粋）→ 描画 → 入力 → UI。
      UI（タイトル・ポーズ・リザルト）は `./references/hub-screens.md` の HUB で作る。
- [ ] **5. 検証する**：下の3つを通す。
- [ ] **6. 知見を残す**：プロジェクト固有は `AGENTS.md`、一般則はこのスキルへ。

```bash
# 3. 雛形（<skill-dir> はこのスキルの絶対パス。cd してから実行しないと cwd に作ってしまう）
node <skill-dir>/scripts/scaffold.mjs --title "タイトル"
node <skill-dir>/scripts/scaffold.mjs --title "タイトル" --orientation landscape   # 横の明示指示があるときだけ
```

生成物は `index.html` / `styles.css` / `script.js` / `assets/` の4点セット（`file://` で開ける）。

## 検証

```bash
node --check script.js
node <skill-dir>/scripts/sim.mjs .        # 自動プレイ（--repeat 5 / --bot / --viewport 844x390）
# 参照切れ・インライン CSS・重い画像は ./references/verification.md の静的チェックで確認
```

- 見た目と操作は**ヘッドレスブラウザで実物を見る**（主向き・逆の向き・PC幅）。
  手順は `./references/verification.md`。
- バランスは `sim.mjs` の自動プレイで（クリア可能か・NaN・例外）。ボットの書き方も同ファイル。
- このスキル自体を直したら `node <skill-dir>/scripts/self-test.mjs`。

## 交渉しないこと（詳細は各ファイル）

- **向き**：指示が無ければ縦。端末を回してもゲームの向きは変えない。→ `./references/orientation.md`
- **ビューポート**：スクロールも余白もレターボックスも作らない。整数倍率で拡大。→ `./references/viewport-scaling.md`
- **誤爆防止**：選択・コピー・長押しメニュー・ピンチ/ダブルタップ拡大を潰す。→ `./references/mobile-css.md`
- **入力**：`pointer*`＋`pointerId`、1フレームのラッチ、デッドゾーン、指数補間。→ `./references/input-patterns.md`
- **音**：スタートボタンの押下で `AudioContext` を解錠。無音でも遊べる。→ `./references/runtime.md`
- **HUD**：数字は3つ程度、セーフエリア回避、タップ対象は44px以上。→ `./references/mobile-css.md`
- **画面（HUB）**：タイトル・ポーズ・リザルトは暗幕＋中央カードにしない。同じ世界の同じ板を、中身と大きさだけ変えて使う。背景は隠さない。→ `./references/hub-screens.md`
- **3D**：依存と配布の形を先に決める。`file://` は既定にできない。→ `./references/threejs.md`
