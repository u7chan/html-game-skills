# 検証

QRは「生成できた」だけでは不十分。**表示後のスクリーンショットが復号できること**、
**招待URLから自動参加できること**、**カメラが止まること**まで確認する。

## 1. QRの復号

```bash
# 前提（プロジェクトの .venv などに入れる）
uv pip install zxing-cpp pillow

# スクリーンショットを復号。--expect でURL一致も検証する
.venv/bin/python <skill-dir>/scripts/decode-qr.py qr-320.png \
  --expect 'https://example.com/?join=ABCD'
```

- 撮るのは **CSSで拡大された表示**（要素のスクリーンショット）。canvasの生データだけでは、
  実際の見え方の検証にならない。
- 390×844・320×568・844×390で撮る。320px幅で222px程度あれば復号できる。
- QRモーダルが320pxで縦スクロールする場合も、QR自体が切れていなければよい。
- 復号できないときは、quiet zone・コントラスト・`image-rendering`・表示サイズ・
  モジュールのぼけを疑う。

スクリプトは失敗時に2/4/6倍のニアレスト拡大で再試行する。
`--expect` を付けると一致しない場合に終了コード2を返す。

## 2. 招待URLからの自動参加（2ページ）

ホストとゲストを別ページで開く。ホストがルームを作り、招待URLをゲストが開く。

```js
// 疑似コード（Playwright / u7agent-browser）
const host = await context.newPage();
await host.goto(APP_URL + '?debug=1');
await host.click('#host-btn');
await host.waitForFunction(() => getPhase() === 'lobby');
const code = await host.textContent('#room-code');
const invite = await host.evaluate(() => getInviteUrl());

const guest = await context.newPage();
await guest.goto(invite);
await guest.waitForFunction(() => getPhase() === 'lobby');
assert.equal(await guest.evaluate(() => getRoomCode()), code);
assert.equal(await guest.evaluate(() => new URL(location.href).searchParams.has('join')), false);
assert.equal(await host.evaluate(() => getRosterSize()), 2);

// 開始して同一状態になること（ゲームならシード、チャットなら部屋ID）
await host.click('#start-btn');
assert.equal(await guest.evaluate(() => getSeed()), await host.evaluate(() => getSeed()));
```

確認項目:

- ゲストのURLから `join` が消えている。
- ホストのロスターにゲストが入る。
- リロードしても二重参加しない（コードは入力欄に残る）。
- 自動参加の前に、シグナリング準備完了を待っている。
- 自動参加が失敗したとき、ステータスが出て操作不能にならない。

### 誤参加しないこと

```js
await guest.goto(APP_URL + '?join=HTTPXXXX');
// 仕様のコード長（例: 4文字）ちょうどの検証なら参加しない。
// 実装が slice(0,4) だと 'HTTP' に入って誤参加する。
// なお 'HTTP' 単体は4文字の有効なコードになり得るので、長い値でテストする。
```

URLを `join` に渡す想定が無いなら、`?join=ABCD` だけを許可する。
`?join=<URL>` を受ける実装なら、URL全体をパースしてコードを取り出す（`parseInviteText`）。
先頭4文字を切り出して参加してはいけない。

### OSカメラ経路

同じ招待URLをOSのカメラアプリで読み、ブラウザが開いて自動参加することを実機で確認する。
URLが `localhost` や `file://` だと他端末から開けない。公開HTTPS URLで行う。

## 3. アプリ内スキャナ（スタブ）

ヘッドレスには実カメラが無いので、`BarcodeDetector` と `getUserMedia` をスタブする。
`canvas.captureStream()` をカメラ映像として渡すと、video要素の準備とスキャンループまで確認できる。

```js
await page.addInitScript(() => {
  window.__fakeQR = '';
  window.BarcodeDetector = class {
    async detect() {
      return window.__fakeQR ? [{ rawValue: window.__fakeQR }] : [];
    }
  };
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#eee';
  ctx.fillRect(0, 0, 480, 480);
  ctx.fillStyle = '#222';
  ctx.fillText('FAKE CAMERA', 150, 240);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => canvas.captureStream(12) },
  });
});
```

テスト手順:

1. 参加欄のQRボタンを押す。
2. スキャナが開き、videoの `videoWidth > 0` になる。
3. `window.__fakeQR = 'https://example.com/not-a-room'` → 無効メッセージ、スキャナは開いたまま。
4. `window.__fakeQR = inviteUrl` → スキャナが閉じ、入力欄にコード、参加処理が走る。
5. ホストのロスターにゲストが入る。
6. スキャナを閉じた／タブを隠した後、`stream.getTracks()` が `readyState === 'ended'` になっている。
   スタブでは `window.__lastStream` を保存して確認する。

実際のBarcodeDetectorの検出精度は実機で確認する。ヘッドレスのスタブは
**UIとライフサイクルの検証**であり、カメラのピント・明るさ・反射は分からない。

## 4. 非対応環境

`BarcodeDetector` を消したページ（またはSafari相当）でQRボタンを押す。

- スキャナは開かない。
- 「この端末はアプリ内のQR読み取りに対応していない。OSのカメラアプリで招待QRを読み取って」と表示する。
- ステータス行がHUDの外にあっても見える。トーストがタイトル画面で非表示になる実装なら、
  メニューのステータスにも同じ文言を出す。
- コード入力とリンク参加は引き続き使える。

HTTPSでない公開URL（`http://192.168...`）でも同様に、カメラが使えない理由を表示する。

## 5. レイアウト

- 320×568 / 390×844 / 844×390 / 1280×800。
- `document.documentElement.scrollWidth <= innerWidth`（横スクロールなし）。
- ホストのQRモーダル: QRが切れない、閉じるボタンが押せる、リンクコピーが押せる。
- 320pxでQRモーダルが縦に少しスクロールするのは許容。QR自体は切らない。
- ゲストの参加欄: 入力・参加・QRボタンが同じ行に収まる。ラベルが2行に折り返す場合は
  フォントサイズか文言を調整する。
- ロビーの3ボタン（コピー／共有／QR）がはみ出さない。320pxでは「コピー」「共有」「QRで招待」のように短くする。
- スキャナ: 映像が全面、枠・閉じる・ヒントがセーフエリア内。
- コンソールエラー0。

## 6. 実機チェック

- HTTPSで開く（自己署名は避ける）。
- Android Chrome: アプリ内スキャンでQRを読む。権限拒否・カメラ無しの表示。
- iPhone Safari: QRボタンでOSカメラ案内。カメラアプリでQR→Safariで自動参加。
- 別端末（同一Wi-Fiでない）: 公開URLのQRで参加。NAT越えはアプリのシグナリング次第。
- QRの表示: 画面の明るさを上げる、反射を避ける、QRを画面いっぱいに近づける。
- カメラを閉じた後に端末のカメラインジケータが消える。
- メモリ・発熱・FPS（QRスキャン中）を確認する。

## 7. よくある失敗

| 症状 | 原因 |
| --- | --- |
| QRが読めない | quiet zone不足、表示が小さい、ぼけた、コントラスト不足、ロゴを重ねた |
| 読み取れるのに参加できない | URLがlocalhost/file、`?join` の検証、シグナリング待ちなし、パラメータ除去ミス |
| リロードで二重参加 | `join` をURLから消していない |
| 誤った部屋に入る | `slice(0,4)` で任意文字列を切り出した |
| iOSでQRボタンが無反応 | BarcodeDetector非対応を考慮していない（OSカメラ案内が必要） |
| カメラが止まらない | track.stop() 漏れ、visibilitychange/pagehide未対応、await中のクローズ未処理 |
| スキャンループが多重 | 閉じる→開くでタイマーが残る |
| 320pxでボタンがはみ出す | 3ボタンのラベルが長い、フォントサイズが大きい |
| OSカメラで開けない | QRがURLでない、localhost、HTTP、別端末から届かない |
