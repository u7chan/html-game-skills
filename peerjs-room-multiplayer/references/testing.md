# 検証

ローカルPeerServerを使い、複数ページで「ホスト→ゲスト→開始→後発参加→退出」を確認する。
ヘッドレスでここまで通れば、接続・プロトコル・掃除の基本は動いている。
NAT越え・TURN・実機のバックグラウンドは別途、実機で確認する。

## 1. ローカルPeerServer

```bash
# 初回は peer を一時ディレクトリにインストールする（要 npm / ネットワーク）
<skill-dir>/scripts/peer-server.sh 19000

# 別端末からも繋ぐ場合はホストを0.0.0.0に
HOST=0.0.0.0 <skill-dir>/scripts/peer-server.sh 19000
```

クライアント側は `?peerserver=127.0.0.1:19000` のようなクエリで切り替える。
`peerOptions()` は次を返すこと。

```js
{
  host: '127.0.0.1',
  port: 19000,
  path: '/',
  secure: false,
  debug: 0,
  config: { iceServers: [] }, // 同一マシンならSTUN不要
}
```

- PeerServerの `--path /` とクライアントの `path: '/'` を合わせる。
- サーバーは `127.0.0.1` に立てた場合、別端末からは繋がらない。LANなら `0.0.0.0`。
- 本番のPeerJSクラウドとローカルPeerServerを混在させない。ホストとゲストが同じシグナリング先を使う。
- サーバーのログに `Client connected` / `Client disconnected` が出る。接続が残っていないことの確認に使う。

## 2. 2ページE2E

```js
// Playwright / u7agent-browser のテスト関数の骨格。
// selectors, getPhase(), getSeed() はアプリに合わせる。
export default async ({ page, context }) => {
  const errors = [];
  const watch = (p, tag) => {
    p.on('console', (m) => { if (m.type() === 'error') errors.push(tag + ': ' + m.text()); });
    p.on('pageerror', (e) => errors.push(tag + ': ' + e.message));
  };
  watch(page, 'host');

  const BASE = 'http://127.0.0.1:8080/?debug=1&peerserver=127.0.0.1:19000';
  await page.goto(BASE);
  await page.waitForTimeout(1000);
  await page.click('#btn-host');
  await page.waitForFunction(() => window.__dbg?.state.phase === 'lobby');
  const code = (await page.textContent('#lobby-code')).trim();
  const hostSeed = await page.evaluate(() => window.__dbg.state.seed);

  const guest = await context.newPage();
  watch(guest, 'guest');
  await guest.goto(BASE);
  await guest.waitForTimeout(1000);
  await guest.click('#btn-join');
  await guest.fill('#code-input', code);
  await guest.click('#btn-join-go');
  await guest.waitForFunction(() => window.__dbg?.state.phase === 'lobby', null, { timeout: 15000 });

  const rosters = [
    await page.evaluate(() => window.__dbg.state.roster.size),
    await guest.evaluate(() => window.__dbg.state.roster.size),
  ];

  await page.click('#btn-start');
  await page.waitForFunction(() => window.__dbg?.state.phase === 'playing');
  await guest.waitForFunction(() => window.__dbg?.state.phase === 'playing', null, { timeout: 15000 });

  const seeds = [
    await page.evaluate(() => window.__dbg.state.seed),
    await guest.evaluate(() => window.__dbg.state.seed),
  ];

  // 共有状態の編集（アプリ固有）
  await page.evaluate(() => window.__dbg.api.edit(10, 10, 10, 3));
  await guest.waitForTimeout(300);
  const guestBlock = await guest.evaluate(() => window.__dbg.api.getBlock(10, 10, 10));

  // 3ページ目: 開始済みの後発参加
  const late = await context.newPage();
  watch(late, 'late');
  await late.goto(BASE);
  await late.waitForTimeout(1000);
  await late.click('#btn-join');
  await late.fill('#code-input', code);
  await late.click('#btn-join-go');
  await late.waitForFunction(() => window.__dbg?.state.phase === 'playing', null, { timeout: 15000 });
  const lateSeed = await late.evaluate(() => window.__dbg.state.seed);
  const lateBlock = await late.evaluate(() => window.__dbg.api.getBlock(10, 10, 10));

  // ゲスト退出
  await late.close();
  await page.waitForTimeout(600);
  const afterGuestLeave = await page.evaluate(() => window.__dbg.state.roster.size);

  console.log(JSON.stringify({ code, hostSeed, rosters, seeds, guestBlock, lateSeed, lateBlock, afterGuestLeave, errors }, null, 2));
};
```

確認項目:

- ホスト／ゲストのロスターが2で一致する。
- 開始後、ホスト／ゲストの `seed`（または初期状態）が一致する。
- ホストの編集がゲストに届く。
- 後発参加が開始済みで、同じスナップショット（seed＋編集）を持つ。
- 3ページ目の参加後、ホストのロスターが3になる。
- ゲスト退出でロスターが減り、リモートが消える。
- コンソールエラー0。

`__dbg` が無いアプリでは、DOMの表示（人数・状態）とゲーム固有の状態取得で置き換える。

## 3. ホスト退出

ゲストを1人残してホストのページを閉じる、またはホストで「島を出る」を実行する。

- ゲストが `bye` またはclose/ICEでホストロストを検知する。
- プレイ中ならポーズし、再開ボタンが無効になる。
- 退出導線（タイトルへ戻る）が出る。
- ゲスト側でコンソールエラーが出ない。
- ホストのPeerServerログから接続が消える。

## 4. 異常系

| ケース | 期待 |
| --- | --- |
| 存在しないコード | `peer-unavailable` →「部屋が見つからない」、無限待機しない |
| 4文字でないコード | 入力段階で拒否 |
| シグナリングサーバー停止 | `network`/`server-error` → ネット接続の案内 |
| PeerJSの読み込み失敗 | マルチプレイ不可を表示、ソロは動く |
| 満員（ホスト1＋ゲスト5超） | 新しい接続を閉じ、満員を表示 |
| ゲストの突然のclose | ロスターから削除、他ゲストへroster |
| ホストの突然のclose | ゲストはポーズ、再開不可 |
| ホストID衝突 | `unavailable-id` → コードを引き直して再試行 |
| バージョン不一致 | `init.v` で参加を断る |

満員テストは、6人目のゲストページを作り、接続が閉じられることと
「満員」の表示を確認する。ヘッドレスで6ページは重いので、必要なら
`maxGuests` を一時的に1にして2人目で確認する。

## 5. ローカルPeerServerのスクリプト

`scripts/peer-server.sh` は一時ディレクトリに `peer@1.0.2` を入れ、
`node_modules/peer/dist/bin/peerjs.js` を起動する。

```bash
<skill-dir>/scripts/peer-server.sh 19000
# => http://127.0.0.1:19000/ で待ち受け（PeerJSのパスは /）
```

- 初回は `npm install` が走る。ネットワークが必要。
- 停止は Ctrl-C。一時ディレクトリは残る。
- 本番用ではない。シグナリングの検証専用。
- 別端末検証は `HOST=0.0.0.0`。参加URLの `peerserver` は端末から見えるIPにする。

## 6. 実機・ネットワーク

- ホストとゲストを別端末・別ネットワークに置く。
- 公開PeerJSクラウドならSTUNのみで繋がるか確認する。企業NAT・モバイル回線ではTURNが必要なことがある。
- 自前TURNを `iceServers` に追加し、`iceConnectionState` が `connected` になるか見る。
- モバイルのバックグラウンド、画面ロック、Wi-Fi→LTE切替で切断表示が出るか。
- ホストが落ちたときにゲストが固まらないか。
- 6人（ホスト＋5）で位置8Hzの負荷・帯域・FPSを見る。
- ルームコードの衝突率（4文字・32文字種）は低いが、公開クラウドでは他アプリとIDを分けるPREFIXが必須。

## 7. テストの落とし穴

- 2ページが同じ `localStorage` を共有する。名前が同じでもテストは通るが、
  本番の別端末を模すならブラウザコンテキストを分ける。
- ホストのコードを取得する前にゲストを参加させない。
- `waitForFunction` のタイムアウトを短くしすぎない。P2Pは初回ICEに数秒かかる。
- PeerJSの公開クラウドはレイテンシが不安定。E2EはローカルPeerServerで行う。
- ページを閉じた後の `page.evaluate` は失敗する。閉じる前に状態を取る。
- 接続が残ったままテストを終えると、次のテストでIDが衝突することがある。
  終了時にホスト・ゲストを明示的に閉じる。
- ヘッドレスのWebRTCはローカルでは動くが、カメラ・NAT・TURNは別問題。
