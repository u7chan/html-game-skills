# 入力の型（タッチ・マウス・キーボードを1つの `poll()` に束ねる）

イベントハンドラでゲームを動かさない。**イベントは状態を書き換えるだけ**にし、
ループが毎フレーム `poll()` でスナップショットを取る。競合と「押しっぱなしが残る」事故が消える。

実装の正本は `./assets/template/script.js` の `createInput()`。ここは契約と理由だけを置く。

## 目次

- 画面の分け方
- 契約（外してはいけない7つ）
- 抜粋: デッドゾーンとラッチ
- ボタンの繋ぎ方
- 使う側（`update` の中）
- エイムアシスト
- マウスとキーボード
- 横画面のとき

## 画面の分け方

```
┌───────────────┬───────────────┐
│  移動ゾーン    │  アクションゾーン │   ← 触った場所が原点になる（固定スティックではない）
│  （左半分）    │  （右半分）      │
├───────────────┴───────────────┤
│  右下に丸ボタン（DOM・pointer-events:auto） │
└───────────────────────────────────────┘
```

- ゾーンは `x < width * 0.5` で決める。**触った瞬間の位置**で決まるので、持ち替えても成立する。
- 片側に1本ずつしか受け付けない（2本目は無視する）。3本目以降の指は捨てる。
- ボタンは DOM に置く。`#controls{pointer-events:none}` + `.plaque{pointer-events:auto}` なら、
  ボタン上のタッチはキャンバスに届かない。

## 契約（外してはいけない7つ）

- **ポインタは `pointerdown/move/up/cancel`＋`pointerId` で管理する**（`touchstart` と `mousedown` を混ぜない）。
- **指が短命でも1フレーム分は保証する。** 素早いタップは押下より先に離れるので、
  フラグを立てて `poll()` で消費する**ラッチ**を持たないと「何も起きない」バグになる。
- **デッドゾーン**（7〜10px）を入れる。軽い指のブレでアクションが暴発しない。
- スティックは**触った場所を原点**にする（固定位置ではない）。原点は CSS px で保持し、
  描画時にワールド座標へ変換する。
- 動きは**テレポートさせず指数補間**（`1 - exp(-rate*dt)`）で追従させる。
- `pointercancel` / `blur` でフラグを必ず落とす（離した後も動き続ける事故の正体）。
- PC向けに**キーボード＋マウスを必ず併設**する。マウスは向き指定でなく**カーソル位置そのもの**を狙う。

## 抜粋: デッドゾーンとラッチ

忘れると症状が一番派手な2か所だけ引用する。

```js
// 右ゾーンの解釈：原点からの相対ベクトル（スリングショット）
const dx = o.x - o.ox, dy = o.y - o.oy, len = Math.hypot(dx, dy);
if (len < 7) return { active: false, mode: 'dir', dx: 0, dy: 0, power: 0 };   // デッドゾーン
return { active: true, mode: 'dir', dx: dx / len, dy: dy / len,
         power: 0.32 + 0.68 * Math.min(1, (len - 7) / 76) };                  // 76px 引いて最大
```

```js
// ── ここが肝：タップは押下より先に終わる。1フレーム分を必ず残す ──
out.actionHeld = st.actionHeld || st.actionTap;
out.actionOn = st.actionOn || st.actionTap;
st.actionTap = false;
```

## ボタンの繋ぎ方

```js
const input = createInput(canvas);
const btn = document.getElementById('btn-action');
btn.addEventListener('pointerdown', (e) => { e.preventDefault(); input.actionDown(); });
btn.addEventListener('pointerup', () => input.actionUp());
btn.addEventListener('pointerleave', () => input.actionUp());    // 指が外れたら止める
btn.addEventListener('pointercancel', () => input.actionUp());
```

`click` を使うのはメニュー（スタート・リセット）だけ。ゲーム中の操作は `pointerdown/up` で取る。
`click` は「押して離す」が確定するまで来ないので、押しっぱなしの表現ができない。

## 使う側（`update` の中）

- **タップ＝1回、長押し＝連続**。連射の開始待ち（0.3〜0.4s）を入れないと、狙いを付けただけで暴発する。
- `input.release` は「離した瞬間の1回」、`input.actionHeld` は「押しっぱなし」、
  `input.joy` は「スティックの描画用」に使う。
- `poll()` の返り値名と `update` の読み取り名を必ず揃える（無反応バグの半分はこれ）。
- 実装例は `./assets/template/script.js` の `updatePlayer()`（`holdT` / `burstT` の部分）。

## エイムアシスト（タッチでは必須）

狙い点の近く（12〜18px）に的があれば**吸い寄せる**。演出（レティクル）も吸い寄せ後に描く。嘘をつかない。

```js
function snapTarget(s, raw) {
  let best = null, bd = CFG.assist * CFG.assist;
  for (const o of s.targets) {
    if (o.got) continue;
    const d = dist2(o.x, o.y, raw.x, raw.y);
    if (d < bd) { bd = d; best = o; }
  }
  return best ? { x: best.x, y: best.y } : raw;
}
```

遠い的は画面外マーカーで方角を出す（`./references/pitfalls.md` の「先に入れる型」）。

## マウスとキーボード

- マウスはホバー位置を `screenToWorld` で変換して狙う（`mode: 'point'`）。クリックで発射。
- キーボードは WASD / 矢印＋Space。矢印キーは `preventDefault()`（ページスクロール防止）。
- デスクトップは「おまけ」だが、自分で動作確認するときに必須。

## 横画面のとき

- 分割は `x` 基準のまま使い回せる（左＝移動、右＝アクション）。横持ちでは両親指が画面の
  左右端に来るので、むしろこの分割が自然に決まる。
- アクションを2つにするなら、DOM の右端に縦積みで置く（`#controls` の子、`pointer-events: auto`）。
  ゲーム面には届かないので、入力側の除外処理は不要。
- ボタンは下端ぴったりより**少し上・中央寄り**に。横持ちで下すぎると親指を曲げることになる
  （`bottom: calc(var(--safe-b) + clamp(18px, 9vh, 48px))`）。
- 回転しても主向きは変えない（入力側では向きの分岐を持ち込まない）。
