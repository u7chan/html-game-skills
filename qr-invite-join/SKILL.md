---
name: qr-invite-join
description: QRコードで招待・参加する機能を、ビルドなしの静的SPAや単一HTMLに追加・再利用するときに使う。qrcode-generatorでのQR描画、?join=CODEの招待URLと自動参加、BarcodeDetector+getUserMediaのアプリ内スキャン、OSカメラのURL参加フォールバック、カメラ停止、HTTPS/権限、iOSの制約、復号テストまでを含む。
---

# QRで招待・参加

ルームコードや短いIDを **QR → 招待URL → 自動参加** で渡すパターン。
QRは一方向のデータ渡しなので、返信が必要なハンドシェイクには使わない。
このスキルのコードは、実際のブラウザゲームで動作・復号・自動参加まで確認した実装を元にしている。

## 使う場面

- ホストがQRを見せ、ゲストが読み取って同じ部屋に入る。
- URLを共有するだけで参加できる導線を作る（QRはそのURLを描く）。
- Android Chrome などではアプリ内カメラで読み取り、iOSなど非対応環境はOSのカメラアプリに任せる。

向かない場面: 1つのQRで双方向にデータを交換する、サーバーなしで相手の返信を受け取る、秘密情報を渡す。

## まず決める

| 要件 | 方式 | 追加依存 |
| --- | --- | --- |
| QRを見せる＋OSカメラで参加 | QRエンコーダ＋招待URLの自動参加 | エンコーダ1枚だけ |
| Android中心にアプリ内で読みたい | `BarcodeDetector` ＋ `getUserMedia` | なし（ブラウザ標準） |
| iOSでもアプリ内で読みたい | jsQR / ZXing JS を同梱 | デコーダ（約250KB） |
| 双方向のQRハンドシェイク | 2枚のQR（送信→返信）かシグナリングサーバー | 大 |

既定は **QR表示＋OSカメラ＋URL自動参加**。
`BarcodeDetector` は機能検出し、無い環境ではOSカメラ利用を案内する。
iOSのアプリ内スキャンが必須と明言された場合だけ jsQR/ZXing を足す。

## 手順

1. **公開URLを確認する。** 別端末から開ける `https://` のURLか。`localhost` / `127.0.0.1` / `file://` はQR共有に使えない。HTTPSでない公開URLではカメラが動かない。
2. **QRエンコーダを入れる。** `./assets/qrcode.js`（qrcode-generator, MIT）をプロジェクトにコピーして読み込むか、単一HTMLならインライン化する。外部QR画像APIは使わない。
3. **招待URLを作る。** 現在のオリジン＋パスに `?join=CODE` を付ける。シグナリング先など必要なクエリだけ残し、`debug` や一時パラメータは落とす。
4. **自動参加を入れる。** 起動時に `?join`（`#join` も可）を読み、**仕様のコード長ちょうど**（例: 4文字）を検証し、URLから `join` を消してから、シグナリング準備完了後に参加する。コードは入力欄にも残す。
5. **QRを描く。** 1px＝1モジュール、白背景・黒モジュール、**quiet zone 4モジュール**、`image-rendering: pixelated`。320px幅でも読める大きさにする。
6. **ホストUIを作る。** ロビーに「QRで招待」→モーダル。コード・招待リンクのコピー・共有も置く。
7. **ゲストUIを作る。** 参加欄にQRスキャンボタン。対応環境だけカメラを開き、非対応なら「OSのカメラでQRを読んで」と案内する。
8. **検証する。** 復号・自動参加・スキャナ・非対応・レイアウトを確認する（`./references/verification.md`）。

## 受け入れ条件

次を満たすまで終わらない。

1. ホストのQRを復号すると、招待URL（`?join=CODE`）と一致する。
2. 招待URLを開くと自動で参加し、URLから `join` が消える。リロードで二重参加しない。
3. コード長（例: 4文字）ちょうどの値だけを受け付ける。`?join=HTTPXXXX` のような長い値から先頭4文字を切り出して誤参加しない。
4. QRは320px幅でも復号できる。quiet zone 4、白背景、`image-rendering: pixelated`。
5. アプリ内スキャンは `isSecureContext` と `BarcodeDetector` と `getUserMedia` を機能検出し、無い環境ではOSカメラを案内する。
6. 無効なQRを読んでもスキャンを続け、カメラを閉じる／タブ非表示／pagehideで必ず停止する。
7. 招待URLに秘密情報を入れない。QRの中身を `innerHTML` に渡さない。
8. 320 / 390 / 横向き / PC幅で横スクロールやボタンのはみ出しがなく、コンソールエラー0。
9. 実機（HTTPS）でカメラ権限・OSカメラ・別端末参加を確認する。不可能なら未確認として報告する。

## 交渉しないこと

- **QRの余白**: quiet zone 4モジュール。CSSのpaddingだけでは足りない。→ `./references/pitfalls.md`
- **QRの描画**: 1px＝1モジュール＋CSS拡大＋`image-rendering: pixelated`。ロゴや装飾を重ねない。
- **参加URL**: 絶対URL。`localhost`/`file://` を配らない。別端末で開けない場合は注記する。
- **自動参加の検証**: コード長ちょうどの検証。`slice(0,4)` で任意文字列を切り出さない。長さは `QR_CFG.codePattern` に合わせる。
- **カメラ**: 機能検出、HTTPS、権限エラー表示、閉じる/非表示/pagehideで `track.stop()`。多重起動しない。
- **iOS**: `BarcodeDetector` は無いものとして扱う。OSカメラでURLを開く導線を必ず用意する。
- **1ファイル**: エンコーダをインライン化する場合も、外部QR画像サービスにQRの中身を送らない。

## ファイル

| 知りたいこと | 場所 |
| --- | --- |
| 完成コード（描画・URL・自動参加・スキャナ・UI・CSS） | `./references/implementation.md` |
| 落とし穴チェックリスト | `./references/pitfalls.md` |
| 復号・自動参加・スタブスキャン・レイアウト検証 | `./references/verification.md` |
| QRエンコーダ（qrcode-generator, MIT） | `./assets/qrcode.js` |
| PNG/スクリーンショットのQR復号 | `./scripts/decode-qr.py` |
| スキルの正本コードをアプリへ適応するとき | `./references/implementation.md` の「接続フック」 |

## 接続フック（アプリ側が用意するもの）

実装はUIと通信に直接依存しない。次の3つをアプリ側で用意する。

```js
// 部屋に入る（既存の参加処理）
function joinRoom(code) { /* ... */ }

// 画面の状態表示（トーストでもステータス行でもよい）
function setJoinStatus(text, kind) { /* ... */ }

// シグナリング準備完了を待つ（PeerJS等）
async function whenSignalingReady() { /* ... */ }
```

ホストのルームコードは `S.room` などの既存状態から渡す。
参加後のロビー表示・開始待ちは、既存のマルチプレイ導線をそのまま使う。

## 検証

```bash
# QRの復号（要: uv pip install zxing-cpp pillow）
.venv/bin/python <skill-dir>/scripts/decode-qr.py shot.png --expect 'https://example.com/?join=ABCD'
```

- 復号は **表示後のスクリーンショット** で行う。canvasの生データだけでなく、320px幅のCSS拡大後も確認する。
- 自動参加は2ページ（ホスト／ゲスト）で、同一ルーム・同一シード／状態・URLから `join` 除去を確認する。
- アプリ内スキャンは `BarcodeDetector` と `getUserMedia` をスタブし、無効QR→有効QRの順で確認する。詳細は `./references/verification.md`。
- 実機カメラはHTTPSで確認する。`localhost` は同一端末のみ。

## このスキルの更新

- 実アプリで見つかった一般則だけをここへ戻す。プロジェクト固有の名前・色・通信仕様は入れない。
- `assets/qrcode.js` はMITライセンス表記を消さない。
- 参照先を増やしたら、この索引と `find` の実在確認を更新する。
