# html-game-skills

スマホのブラウザで動くゲームを、ビルドなし・依存ゼロを既定にして作るためのスキル集。
ゲーム本体、QR 招待、PeerJS のルーム対戦を3つに分けている。単体でも、組み合わせても使える。

## スキル

| スキル | 使う場面 | 主な内容 |
| --- | --- | --- |
| [mobile-game](mobile-game/SKILL.md) | スマホ向けブラウザゲームを作る・大きく更新する | 縦画面既定、整数倍率のスケーリング、タッチ入力、誤爆防止、世界観に合う HUB、ヘッドレス検証、自動プレイ |
| [qr-invite-join](qr-invite-join/SKILL.md) | QR で招待・参加する導線を追加する | qrcode-generator での描画、`?join=CODE` の自動参加、BarcodeDetector でのスキャン、OS カメラへのフォールバック |
| [peerjs-room-multiplayer](peerjs-room-multiplayer/SKILL.md) | ルームコード式の P2P マルチプレイを追加する | ホスト権威のスター型、4文字コード、ロビー、後発参加、8Hz 同期、切断処理、ローカル PeerServer での検証 |

## 組み合わせ

- 1人用のゲーム: `mobile-game`
- 2〜6人で遊ぶ: `mobile-game` + `peerjs-room-multiplayer`
- 別端末を QR で招く: 上記 + `qr-invite-join`

QR は招待 URL（`?join=CODE`）を渡すだけで、返信は扱わない。
参加後の通信・ロビー・開始同期は `peerjs-room-multiplayer` の経路をそのまま使う。

## 導入

各ディレクトリが1つのスキル。`SKILL.md` のあるディレクトリを、使うハーネスのスキル置き場へコピーするか symlink する。

```bash
mkdir -p ~/.agents/skills
for s in mobile-game qr-invite-join peerjs-room-multiplayer; do
  ln -sfn "$PWD/$s" "$HOME/.agents/skills/$s"
done
```

## 検証

```bash
# mobile-game: 雛形の生成・構文・自動プレイ（portrait / landscape）
node mobile-game/scripts/self-test.mjs

# qr-invite-join: 表示後のスクリーンショットを復号する（要 zxing-cpp / Pillow）
python3 qr-invite-join/scripts/decode-qr.py shot.png --expect 'https://example.com/?join=ABCD'

# peerjs-room-multiplayer: ローカル PeerServer（要 Node.js / npm）
peerjs-room-multiplayer/scripts/peer-server.sh 19000
```

ゲームの受け入れ条件とヘッドレスブラウザでの確認手順は、各スキルの `references/verification.md` または
`references/testing.md` にある。スキル自体を直したら、上の `self-test.mjs` を回す。

## 構成

```text
mobile-game/
  SKILL.md              索引と受け入れ条件
  assets/template/      動く雛形の正本（index.html / styles.css / script.js）
  references/           向き・スケーリング・入力・HUB・3D・検証
  scripts/              scaffold / sim / self-test
qr-invite-join/
  SKILL.md
  assets/qrcode.js      qrcode-generator（MIT）
  references/           実装・落とし穴・検証
  scripts/decode-qr.py  スクリーンショットの復号
peerjs-room-multiplayer/
  SKILL.md
  references/           プロトコル・実装・テスト・落とし穴
  scripts/peer-server.sh
```

## 第三者コード

- `qr-invite-join/assets/qrcode.js` は qrcode-generator（Copyright (c) 2009 Kazuhiko Arase、MIT）。
  ファイル冒頭のライセンス表記は消さない。
