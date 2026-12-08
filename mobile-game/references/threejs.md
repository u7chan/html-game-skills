# three.js で 3D（明示指示があるときだけ）

2D の規約（タッチ・誤爆防止・HUD・検証）はそのまま効く。ここは 3D 固有の差分だけ。
**3D と言われたら、実装前にこのファイルを読む。**

## 目次

- 始める前の確認（依存と配布の形）
- 初期化（renderer / camera / resize）
- ループ（delta・ポーズ・コンテキストロスト）
- モバイル性能の予算
- 入力（移動＋視点）
- 2D 規約との差分
- 検証（ヘッドレスで見られる範囲）
- 落とし穴

## 始める前の確認（依存と配布の形）

**3D は「`file://` で開けば動く」を既定にできない。** 先にユーザーへ形を確認する。

| 形 | 向く場合 | 注意 |
| --- | --- | --- |
| import map ＋ CDN | 配信前提 | ネット必須。オフラインでは動かない |
| three を同梱（vendored） | 開発・検証 | ローカルサーバで開く。`build/` の依存ファイルを全部置く（バージョンによっては `three.core.js` も） |
| バンドルして1ファイル | 配布を1ファイルにしたい | ビルドツールを勝手に足さず**先に確認する** |
| 旧 UMD ビルド | `file://` をどうしても使う | 現行版は UMD を同梱しない。古い版に固定される |

- アセット（GLB / テクスチャ）は `fetch` なので `file://` では読めない。
  手続き生成のジオメトリだけならアセット問題は消えるが、**ライブラリの import に HTTP が要る**。
- サーバで動かす場合も、相対パスで一式セット（`./references/runtime.md` の配布と同じ）。

## 初期化（renderer / camera / resize）

```js
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));   // 上限2。重い端末は 1.5 まで下げる
renderer.setSize(window.innerWidth, window.innerHeight, false);      // 第3引数 false = CSS を触らない
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
```

- 2D の「整数倍率 k」と `image-rendering: pixelated` は**使わない**（あれはピクセルアート用）。
  3D は devicePixelRatio を頭打ちにするだけ。
- `canvas { width:100%; height:100% }` は維持し、`setSize(..., false)` で CSS を上書きさせない。
- `resize` / `orientationchange` / `visualViewport` で `setSize` ＋ `camera.aspect` ＋
  `camera.updateProjectionMatrix()`。
- 縦画面では横方向の視野が狭くなる。`fov` は**縦**なので、被写体が切れるなら `fov` を上げる。

## ループ（delta・ポーズ・コンテキストロスト）

```js
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);   // タブ復帰の飛びを切る
  update(state, input, dt);                       // ← 純粋なロジック。three に触らない
  renderer.render(scene, camera);
});
```

- **`update` を three から切り離す**と `./scripts/sim.mjs` の自動プレイがそのまま使える。
- ポーズは `renderer.setAnimationLoop(null)`（`visibilitychange`）。再開時に `clock.getDelta()` を捨てる。
- `webglcontextlost` はモバイルで実際に起きる。拾って止める:

```js
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); state.phase = 'pause'; });
canvas.addEventListener('webglcontextrestored', () => { /* 再構築、難しければ「再読み込み」を促す */ });
```

- 自前の `requestAnimationFrame` と `setAnimationLoop` を混ぜない。

## モバイル性能の予算

- **draw call は 100 以下を目標、500 で危険**。`renderer.info.render.calls` を `?debug=1` で見られるようにする。
- 同じ形の繰り返しは `InstancedMesh` / `BatchedMesh`。マテリアルを揃えて merge する。
- 影は切るか1灯だけ（`shadowMap` は 1024 以下）。`PCFSoftShadowMap` は重い。
- ライトは `HemisphereLight` ＋1灯程度。`MeshStandardMaterial` から始めず `Lambert` / `Basic` を試す。
- テクスチャは 1024 以下（2K まで）。KTX2 / Basis が使えるなら圧縮。ミップマップは切らない。
- ポストプロセス（`EffectComposer`）は最速の端末以外で切る。アンチエイリアスは解像度で稼ぐ。
- フレーム内で `new Vector3()` を作らない（使い回す）。静的な物は `matrixAutoUpdate = false`。
- `geometry.dispose()` / `material.dispose()` / `texture.dispose()` を面の切れ目で呼ぶ。
- three は WebGPU レンダラも持つ（addons 経由、WebGL2 へフォールバック）。
  まず `WebGLRenderer` で作り、draw call で詰まってから試す。

## 入力（移動＋視点）

- 入力の契約は 2D と同じ（`pointer*` ＋ `pointerId` ＋ ラッチ）。`./references/input-patterns.md`。
- 視点は**右ゾーンのドラッグ量**で yaw / pitch を回す。`OrbitControls` はデバッグ用
  （`enableDamping` を使うなら毎フレーム `update()` が要る）。
- 移動は左スティックのベクトルを**カメラの yaw で回してから**速度に掛ける（カメラ基準の移動）。
- ピンチでズームさせない（2D のズーム抑止がそのまま効く）。ズームはカメラ距離で表現する。
- タップ＝ジャンプ/射撃はラッチ、長押しの開始待ちは 2D と同じ。

## 2D 規約との差分

- 整数倍率スケーリング、`ctx.scale`、`Math.round(cam)` の translate は**使わない**（カメラは three が持つ）。
- 画面外マーカーは `camera.project()` でワールド座標を画面座標へ変換し、DOM か 2D オーバーレイで描く。
- HUD・画面（HUB）・誤爆防止・セーフエリア・44px は 2D と同じ（`./references/mobile-css.md`）。

## 検証（ヘッドレスで見られる範囲）

- **ヘッドレスの Chromium でも WebGL2 は動く**（SwiftShader / ANGLE）。
  実測: three の描画ループが回り、`renderer.info.render.calls` と screenshot が取れた。
- 自動で見られる: 初期化例外・コンソールエラー・draw call / triangle 数・
  `drawingBufferWidth/Height`（pixel ratio の適用）・コンテキストロスト後の挙動・DOM の HUD。
- 見られない: **実フレームレート、熱、メモリ、テクスチャ圧縮の対応、見た目の正しさ**
  （ソフトウェアレンダリング）。ここは実機で見て、未確認と明記する。
- ロジックは `./scripts/sim.mjs` が使える（`update` を three から切り離しておく）。
- スモークテストの形（`?debug=1` で `window.__dbg = { renderer, scene, camera, state }` を出す）:

```js
await page.waitForFunction(() => window.__dbg && window.__dbg.renderer.info.render.calls > 0);
const probe = await page.evaluate(() => {
  const r = window.__dbg.renderer, gl = r.getContext();
  return { calls: r.info.render.calls, triangles: r.info.render.triangles,
           buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], err: gl.getError() };
});
```

## 落とし穴

| 症状 | 直し方 |
| --- | --- |
| 実機だけ重い | `antialias` / pixelRatio 2超 / 影 / ポストプロセスを疑う。draw call を数える |
| iOS で落ちる | メモリ。テクスチャ 2K 超・dispose 漏れ・同時テクスチャ数を減らす |
| 画面が引き伸ばされる | `setSize(w, h, false)` と CSS 100% の組み合わせを確認 |
| 回転後に潰れる | `camera.aspect` と `updateProjectionMatrix()` を忘れている |
| 戻ってきたらワープ | `clock.getDelta()` を上限なしで使っている（`dt` を切る） |
| 真っ黒で何も映らない | カメラの位置・`near`/`far`・`scene.background`・ライトを確認（`Standard` は光が要る） |
| `file://` で動かない | import とアセットは HTTP が要る。上の表の形をユーザーと決める |
| 色が暗い / 浅い | 出力色空間とカラーテクスチャの `colorSpace` を揃える |
