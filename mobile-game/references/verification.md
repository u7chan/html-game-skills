# 検証（見た目・操作・バランス）

3層に分ける。**静的チェック → 実ブラウザ → ロジックの自動プレイ**。
この3層が揃うと「開いたら動く」だけでなく「最後まで遊べる」と言い切れる。

## 目次

- 1. 静的チェック
- 2. 実ブラウザ（見た目と操作）
- 3. ロジックの自動プレイ（バランス）
- 4. 何を「未確認」と言うか
- 5. 公開物の確認

## 1. 静的チェック

```bash
node --check script.js                     # 構文（毎回）
grep -nE '<style|<script[^>]*>[^<]' index.html && echo "インラインあり（要修正）"
find assets -type f -size +500k            # 重い画像
```

参照切れチェックのスクリプトが環境にあるなら、それも必ず回す
（無ければ `index.html` の `src`/`href` と CSS の `url()` を目視で突き合わせる）。

## 2. 実ブラウザ（見た目と操作）

ヘッドレスブラウザで開いて**撮影し、自分の目で見る**。数値だけでは
「はみ出し」「重なり」「読めない文字」は分からない。

確認する幅は3つ: **主向き（縦のゲームなら 390x844、横のゲームなら 844x390）／逆の向き／PC（1280x720）**。
縦のゲームは 390x844 → 844x390 → 1280x720、横のゲームは逆順で見る。

```bash
# 1画面撮る（親ディレクトリは自動作成されないことがあるので先に mkdir）
<ブラウザCLI> shot <url> .tmp/shots/phone.png --width 390 --height 844
# コンソールエラー・4xx/5xx・遷移失敗をまとめて見る
<ブラウザCLI> check <url> --wait-for-selector '#btn-start'
```

撮った画像は**必ず読んで確認する**。撮っただけで見ていない報告をしない。

画像に加えて、数値の受け入れ条件もその場で見る。

```js
// run スクリプトの中で（主向きの viewport にしてから）
const chk = await page.evaluate(() => {
  const scr = document.querySelector('#screen-title');
  return {
    orient: document.documentElement.dataset.orient,                 // 狙った向きか
    noScrollX: document.documentElement.scrollWidth <= window.innerWidth,
    noScrollY: document.documentElement.scrollHeight <= window.innerHeight,
    boardFits: scr.scrollHeight <= scr.clientHeight,                 // 横で板が溢れないか
  };
});

// ズームガードが仕込まれているか（挙動そのものは実機で見る）
const guarded = await page.evaluate(() => {
  const ev = new Event('gesturestart', { cancelable: true });
  document.dispatchEvent(ev);
  return ev.defaultPrevented;
});
```

- 主向きは `boardFits` まで見る。逆の向きは「HUD とボタンが重ならない・欠けない」だけでよい
  （そこを詰めるのはコストに見合わない）。
- 横のゲームは 844x390（高さ390）で板が溢れやすい。溢れたら文字と余白を `vh` の `clamp()` にする。
- タイトル・ポーズ・リザルトの3画面も必ず撮る。背景にゲーム画面が見えているか、
  中央カードのモーダルになっていないか（`./references/hub-screens.md` の3秒テスト）。
- ピンチ・ダブルタップのズームはヘッドレスの合成ジェスチャでは再現しない（この環境では `visualViewport.scale` が動かない）。
  `gesturestart` が `defaultPrevented` になるところまでを自動で確かめ、実機の挙動は未確認として書く。
- 横のゲームは、縦持ちにしたときに**回転の案内が出てゲームが止まるか**も見る
  （`#rotate` の有無と `phase`）。

### 操作の再現（タッチは合成 PointerEvent で）

ヘッドレスでタッチを再現するには、キャンバスへ合成イベントを投げるのが確実。

```js
// run スクリプト（Playwright の page を受け取る形）の中
await page.setViewportSize({ width: 390, height: 844 });   // 既定は PC 幅なので必ず指定
await page.goto(url);
await page.click('#btn-start');
await page.waitForTimeout(1000);

await page.evaluate(() => {
  const cv = document.getElementById('game');
  const r = cv.getBoundingClientRect();
  const send = (type, id, x, y) => cv.dispatchEvent(new PointerEvent(type, {
    pointerId: id, pointerType: 'touch', clientX: x, clientY: y,
    bubbles: true, cancelable: true, isPrimary: true, button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
  }));
  const cx = r.left + r.width * 0.22, cy = r.top + r.height * 0.72;
  send('pointerdown', 11, cx, cy);
  send('pointermove', 11, cx + 30, cy - 34);     // 左スティックで移動
  window.__up = () => send('pointerup', 11, cx + 30, cy - 34);
});
await page.waitForTimeout(1500);
await page.screenshot({ path: '.tmp/shots/move.png' });
await page.evaluate(() => window.__up());
```

- `pointerup` を忘れると入力が残り、次の操作と混ざる（バグの再現が濁る）。
- 実機のタッチ感・音・振動は**この方法では分からない**。そこは「未確認」と明示する。

### 状態を覗くフック（任意・推奨）

「狙った場所に投げられたか」のような内部状態は、DOM からは分からない。
`?debug=1` のときだけ状態を触れるフックを出しておくと検証が一段速くなる。

```js
if (/[?&]debug/.test(location.search)) {
  window.__dbg = { get: () => state, set: (v) => { state = v; }, cam, view };
}
```

これを使って「プレイヤーを目標の隣へ移動 → 撮影」「時間切れを強制 → リザルト画面を撮影」
のように**見たい画面へ即座に飛ぶ**。本番のプレイには影響しない。

```js
await page.evaluate(() => {
  const s = window.__dbg.get();
  s.player.x = s.treasures[0].x - 24;
  window.__dbg.set(s);
});
```

## 3. ロジックの自動プレイ（バランス）

**これが一番効く。** 画面を見るだけでは「クリア可能か」は分からない。
同梱の `sim.mjs` がゲームロジックを Node の `vm` で走らせ、ボットに1セッション遊ばせる。

```bash
node <skill-dir>/scripts/sim.mjs .                          # 雛形の demo bot で1回
node <skill-dir>/scripts/sim.mjs . --repeat 5 --seed 1      # 分散を見る
node <skill-dir>/scripts/sim.mjs . --viewport 844x390 --bot .tmp/bot.mjs   # 横のゲーム
```

出力は JSON 1行（`phase` / `reason` / `stats` / `left` / `steps` / `nan` / `errors`）。
`nan` と `errors` が空で `reason` が狙いどおりなら合格。終了コードも 0/1 で返る。

ゲーム固有のボットは「最短の目標へ歩く→射程内なら撃つ」程度の素朴なヒューリスティックでよい。
見たいのは**上手いプレイの再現ではなく上限と下限**。

```js
// .tmp/bot.mjs — 使い捨て（成果物ではない）。sim.mjs を import しない（循環する）
export default function bot(s) {
  const input = { move: { x: 0, y: 0 }, aim: null, release: null, joy: null, actionHeld: false, actionOn: false };
  let best = null, bd = Infinity;
  for (const o of s.orbs) {
    if (o.got) continue;
    const d = (o.x - s.player.x) ** 2 + (o.y - s.player.y) ** 2;
    if (d < bd) { bd = d; best = o; }
  }
  if (!best) return input;
  const dx = best.x - s.player.x, dy = best.y - s.player.y, l = Math.hypot(dx, dy) || 1;
  const near = l < 70;
  input.move = near ? { x: 0, y: 0 } : { x: dx / l, y: dy / l };
  input.aim = { active: true, mode: 'point', px: best.x, py: best.y };
  input.release = near ? input.aim : null;
  input.actionHeld = near;
  return input;
}
```

見るポイント:

- 易しい面は**短時間でクリアできること**（例: 制限時間の1/3以下）。
- 難しい面は**たまに失敗すること**（全勝だと緩すぎ、全敗だと詰んでいる）。
- 乱数が強いゲームは `--repeat 5` で分散を見る。1回では判断できない。
- **回帰テストになる**：バランス調整のたびに走らせ、意図しない面が崩れていないか見る。
- 配列が伸び続ける（消えた要素を `filter` していない）も一緒に見る。

`sim.mjs` が読み込むのは**ブラウザAPIを触らない純粋なロジック**であること。
`update` が DOM を触っているとこの検証ができなくなる。それ自体が設計のシグナル。

## 4. 何を「未確認」と言うか

| 項目 | ヘッドレスで分かるか |
| --- | --- |
| スクロールの有無・要素の矩形 | ○ `scrollWidth` / `getBoundingClientRect` |
| コンソールエラー・例外 | ○ |
| 画面の見た目 | ○ 撮影して読む |
| WebGL の描画（3D） | △ SwiftShader で動く。初期化・draw call までは自動、見た目と FPS は実機 |
| 主向き／逆の向きの収まり | ○ viewport を切り替えて同じ計測をする |
| ピンチ・ダブルタップのズーム抑止 | × 合成ジェスチャでは再現しない（`gesture*` の `preventDefault` までは見られる） |
| 合成イベントに対する反応 | ○（本物の指ではない） |
| 実機のタッチの手触り・同時タッチの癖 | × |
| 音の鳴り方・遅延 | ×（AudioContext は無音・停止状態で返ることが多い） |
| 端末のセーフエリア・ノッチ | × |
| 低スペックのフレームレート | △（数値だけ） |

**確かめていないものを「大丈夫」と言わない。** 未確認は未確認と書く。

## 5. 公開物の確認

- 配信URLの中身が自分の成果物かを先に確かめる（`curl -s <url> | grep -c <目印>`）。
  共有ポートは他の作業に上書きされることがある。
- 相対パスで組んでいるので、**一式セットで移動**しないと画像が切れる。
  その旨を報告に書く。
