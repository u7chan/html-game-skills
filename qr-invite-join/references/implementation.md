# 実装パターン（コピー用）

単一HTML／静的SPA向けの最小実装。ゲーム・チャット・ルーム制アプリの
「ホストがQRを見せる → ゲストが読み取る → 招待URLで自動参加」に使う。

- エンコーダ: `./assets/qrcode.js`（qrcode-generator、MIT）。`window.qrcode` を公開する。
- デコーダ: `BarcodeDetector`（対応環境のみ）。iOSなど非対応環境はOSカメラ＋URL自動参加。
- アプリ固有の接続は `joinRoom(code)` / `setJoinStatus(text, kind)` / `whenSignalingReady()` の3つに閉じ込める。

UIの文言（「〜してちょうだい」など）は例。アプリのトーンに合わせて変える。

## 1. 読み込み

```html
<!-- 先にエンコーダ。単一HTMLなら中身をインライン化してもよい -->
<script src="./qrcode.js"></script>
```

インライン化するときは、ライブラリ内に `</script>` が無いことを確認する。
外部のQR画像APIは使わない（QRの中身を外部へ送らない）。

## 2. HTML

```html
<!-- ホスト: ロビーに置く -->
<button id="invite-btn" type="button">QRで招待</button>

<div id="qr-modal" class="hidden" role="dialog" aria-modal="true" aria-labelledby="qr-title">
  <div class="qr-card">
    <button id="qr-close" type="button" aria-label="閉じる">×</button>
    <p class="qr-kicker">INVITE</p>
    <h2 id="qr-title">QRで招待</h2>
    <p class="qr-room">ROOM <b id="qr-code">----</b></p>
    <div class="qr-frame"><canvas id="qr-canvas" aria-label="招待QRコード"></canvas></div>
    <p class="qr-hint">スマホのカメラで読み取ると、自動でこの部屋に入るわ。</p>
    <button id="qr-copy" type="button">リンクをコピー</button>
    <button id="qr-close2" type="button">閉じる</button>
    <p id="qr-status" role="status"></p>
    <p id="qr-note"></p>
  </div>
</div>

<!-- ゲスト: 参加欄 -->
<div id="join-row">
  <input id="join-code" maxlength="4" inputmode="text" autocomplete="off" spellcheck="false" placeholder="ABCD" aria-label="4文字のルームコード">
  <button id="join-go" type="button">参加</button>
  <button id="qr-scan-btn" type="button" aria-label="QRコードで参加">QR</button>
</div>

<!-- ゲスト: アプリ内スキャナ -->
<div id="qr-scan" class="hidden" role="dialog" aria-modal="true" aria-label="QRコードで参加">
  <video id="qr-video" playsinline muted autoplay></video>
  <div class="qr-scan-top">
    <span class="qr-scan-title">QRで参加</span>
    <button id="qr-scan-close" type="button" aria-label="閉じる">×</button>
  </div>
  <div class="qr-scan-frame" aria-hidden="true"><i class="qr-scan-line"></i></div>
  <div class="qr-scan-bottom">
    <p class="qr-scan-hint" id="qr-scan-hint">招待QRを枠内に写してちょうだい</p>
    <p class="qr-scan-status" id="qr-scan-status" role="status"></p>
  </div>
</div>
```

## 3. CSS（要点）

```css
.hidden{display:none !important;}

#qr-modal{
  position:fixed;inset:0;z-index:50;display:flex;align-items:flex-start;justify-content:center;
  padding:calc(env(safe-area-inset-top,0px) + 14px) 14px calc(env(safe-area-inset-bottom,0px) + 14px);
  overflow-y:auto;overscroll-behavior:contain;background:rgba(4,10,6,.8);
}
.qr-card{
  position:relative;width:min(360px,100%);margin:auto;padding:20px 18px 15px;
  border-radius:22px;text-align:center;background:#102016;color:#f5ead0;
  border:2px solid rgba(255,238,203,.18);
}
.qr-frame{
  width:min(276px,72vw);margin:12px auto 10px;padding:9px;background:#fff;border-radius:12px;
}
#qr-canvas{
  display:block;width:100%;height:auto;aspect-ratio:1/1;background:#fff;
  image-rendering:pixelated; /* 拡大でモジュールをぼかさない */
}
#qr-close{position:absolute;top:8px;right:8px;width:44px;height:44px;font-size:22px;}

#qr-scan{position:fixed;inset:0;z-index:60;background:#000;overflow:hidden;touch-action:none;}
#qr-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#000;}
.qr-scan-top{
  position:absolute;top:calc(env(safe-area-inset-top,0px) + 10px);left:14px;right:14px;
  display:flex;align-items:center;justify-content:space-between;z-index:2;
}
.qr-scan-top button{width:44px;height:44px;font-size:22px;background:rgba(0,0,0,.6);color:#fff;border-radius:12px;}
.qr-scan-frame{
  position:absolute;left:50%;top:50%;width:min(68vw,300px);aspect-ratio:1/1;transform:translate(-50%,-50%);
  border:2px solid rgba(255,238,203,.35);border-radius:20px;
  box-shadow:0 0 0 100vmax rgba(0,0,0,.42);pointer-events:none;
}
.qr-scan-bottom{
  position:absolute;left:18px;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + 22px);
  text-align:center;color:#fff;text-shadow:0 2px 8px #000;
}
.qr-scan-status.error{color:#ffb3a3;}
```

ポイント:

- QRの白い余白（quiet zone 4モジュール）は **canvasの描画内** に持つ。`.qr-frame` のpaddingは追加の余白。
- QRの表示は `min(276px,72vw)` 前後。320px幅で222px程度になる。
- スキャナの閉じるボタンは44px以上。セーフエリアを避ける。
- ダークテーマでもQRのカードだけは白にする。

## 4. JS

```js
const QR_CFG = {
  codePattern: /^[A-Z0-9]{4}$/,
  joinParam: 'join',
  keepParams: ['peerserver'], // アプリ固有: シグナリング先など。不要なら []
  scheme: 'APP',
};

const $ = (id) => document.getElementById(id);

async function copyText(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* fall through */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}

// 招待URL。現在のオリジン＋パスに ?join=CODE を付け、
// 必要なクエリだけ残す。debug/room などは落とす。
function makeInviteUrl(code) {
  const u = new URL(location.href);
  const keep = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(location.search)) {
    if (QR_CFG.keepParams.includes(k)) keep.set(k, v);
  }
  u.search = '';
  for (const [k, v] of keep) u.searchParams.set(k, v);
  u.searchParams.set(QR_CFG.joinParam, code);
  u.hash = '';
  return u.toString();
}

function invitePayload(code) {
  // file:// のURLは他端末から開けない。アプリ内スキャン用の短い形式にする。
  if (location.protocol === 'file:') return QR_CFG.scheme + ':' + code;
  return makeInviteUrl(code);
}

function renderQr(canvas, text) {
  if (!canvas || !text) return false;
  const lib = window.qrcode;
  if (typeof lib !== 'function') return false;
  let qr = null;
  try {
    qr = lib(0, 'M'); // 誤り訂正M。余白4、1px=1モジュール
    qr.addData(text, 'Byte');
    qr.make();
  } catch (e) {
    console.error('[qr] render failed', e);
    return false;
  }
  const count = qr.getModuleCount();
  const margin = 4; // quiet zone 4モジュール（必須）
  const size = count + margin * 2;
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, size, size);
  c.fillStyle = '#000';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) c.fillRect(margin + col, margin + row, 1, 1);
    }
  }
  return true;
}

// QRテキストからルームコードを取り出す。
// URL / 4文字 / APP:CODE を受け付ける。4文字はちょうど4文字だけ。
function parseInviteText(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  const norm = (v) => {
    const c = String(v == null ? '' : v).trim().toUpperCase();
    return QR_CFG.codePattern.test(c) ? c : '';
  };
  let code = norm(s);
  if (code) return code;
  let m = new RegExp('^' + QR_CFG.scheme + ':(?:JOIN:)?([A-Z0-9]{4})$', 'i').exec(s);
  if (m) return m[1].toUpperCase();
  try {
    const u = new URL(s);
    for (const key of ['join', 'room', 'code']) {
      code = norm(u.searchParams.get(key));
      if (code) return code;
    }
    if (u.hash) {
      const h = new URLSearchParams(u.hash.replace(/^#/, ''));
      for (const key of ['join', 'room', 'code']) {
        code = norm(h.get(key));
        if (code) return code;
      }
    }
  } catch (e) { /* not a URL */ }
  m = /[?&#](?:join|room|code)=([A-Za-z0-9]{4})(?:[&#]|$)/i.exec(s);
  return m ? m[1].toUpperCase() : '';
}

function readJoinCodeFromLocation() {
  const q = new URLSearchParams(location.search);
  const raw = (q.get(QR_CFG.joinParam) || '').trim().toUpperCase();
  if (QR_CFG.codePattern.test(raw)) return raw;
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  const rawHash = (h.get(QR_CFG.joinParam) || '').trim().toUpperCase();
  return QR_CFG.codePattern.test(rawHash) ? rawHash : '';
}

let autoJoinDone = false;

// 起動時に1回だけ。URLから join を消してから参加する。
async function consumeJoinLink() {
  if (autoJoinDone) return false;
  autoJoinDone = true;
  const code = readJoinCodeFromLocation();
  if (!code) return false;
  const u = new URL(location.href);
  u.searchParams.delete(QR_CFG.joinParam);
  u.hash = '';
  history.replaceState(null, '', u.pathname + u.search + u.hash);
  const input = $('join-code');
  if (input) input.value = code;
  setJoinStatus('招待リンクから部屋 ' + code + ' に入るわ…');
  try {
    await whenSignalingReady();
  } catch (e) {
    setJoinStatus('接続の準備ができなかったわ', 'error');
    return false;
  }
  joinRoom(code);
  return true;
}
```

`whenSignalingReady()` はアプリ側で実装する。PeerJSなら `peerready` イベント、
独自サーバーならソケットのopenを待つ。待たずに `joinRoom` すると、
ライブラリ未ロードで静かに失敗しやすい。

### ホストのQRモーダル

```js
function openQrModal(code) {
  if (!code) return;
  const payload = invitePayload(code);
  if (!renderQr($('qr-canvas'), payload)) {
    setJoinStatus('QRを作れなかったわ。リンクを共有して', 'error');
    return;
  }
  $('qr-code').textContent = code;
  $('qr-status').textContent = '';
  $('qr-copy').textContent = location.protocol === 'file:' ? 'コードをコピー' : 'リンクをコピー';

  const file = location.protocol === 'file:';
  const local = file || /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)$/.test(location.hostname);
  $('qr-note').textContent = file
    ? 'この開き方ではQRのリンクを他の端末から開けないわ。コードを共有してね。'
    : local
      ? 'このURLはこの端末専用よ。公開URLで開いているときだけQRで参加できるわ。'
      : '読み取るかリンクを開くと、自動で参加できるわ。';
  $('qr-modal').classList.remove('hidden');
}

function closeQrModal() {
  $('qr-modal').classList.add('hidden');
  $('qr-status').textContent = '';
}

$('invite-btn').addEventListener('click', () => openQrModal(currentRoomCode));
$('qr-close').addEventListener('click', closeQrModal);
$('qr-close2').addEventListener('click', closeQrModal);
$('qr-modal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeQrModal();
});
$('qr-copy').addEventListener('click', async () => {
  const url = location.protocol === 'file:' ? '' : makeInviteUrl(currentRoomCode);
  const ok = await copyText(url || currentRoomCode);
  $('qr-status').textContent = ok
    ? (url ? '招待リンクをコピーしたわ' : 'コードをコピーしたわ')
    : 'コピーできなかったわ';
});
```

`currentRoomCode` はホストの既存状態（例: `S.room`）に置き換える。
Web Share APIを使う場合は `navigator.share({ title, text, url })`。
非対応・キャンセル時はリンクコピーにフォールバックする。

### アプリ内スキャナ（BarcodeDetector）

```js
const scan = {
  open: false, busy: false, stream: null, timer: 0,
  detector: null, video: null,
};

function scanSupported() {
  return !!window.isSecureContext &&
    typeof window.BarcodeDetector === 'function' &&
    !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

function scanStatus(text, error) {
  const el = $('qr-scan-status');
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('error', !!error);
}

function stopScanner() {
  scan.open = false;
  scan.busy = false;
  clearTimeout(scan.timer);
  scan.timer = 0;
  if (scan.stream) {
    scan.stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
    scan.stream = null;
  }
  if (scan.video) {
    try { scan.video.pause(); } catch (e) {}
    scan.video.srcObject = null;
  }
  scan.detector = null;
  scan.video = null;
  $('qr-scan').classList.add('hidden');
  scanStatus('');
}

async function openScanner() {
  if (scan.open) return;
  if (!scanSupported()) {
    const msg = !window.isSecureContext
      ? 'カメラはHTTPSかlocalhostで開くと使えるわ。スマホのカメラアプリで招待QRを読み取ってちょうだい。'
      : 'この端末はアプリ内のQR読み取りに対応していないわ。スマホのカメラアプリで招待QRを読み取ってちょうだい。読み取ると自動で参加するわ。';
    setJoinStatus(msg);
    return;
  }
  if (document.activeElement?.blur) document.activeElement.blur();
  scan.open = true;
  scan.busy = false;
  scan.detector = null;
  scan.video = $('qr-video');
  $('qr-scan').classList.remove('hidden');
  scanStatus('カメラを起動しているわ…');
  try {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } },
      });
    } catch (e) {
      if (e && e.name === 'OverconstrainedError') {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      } else {
        throw e;
      }
    }
    // await中に閉じられたら、ストリームを止めて終了
    if (!scan.open) {
      stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
      return;
    }
    scan.stream = stream;
    scan.video.srcObject = stream;
    await scan.video.play().catch(() => {});
    if (!scan.open) return;
    try {
      scan.detector = new BarcodeDetector({ formats: ['qr_code'] });
    } catch (e) {
      scanStatus('この端末ではQRコードの読み取りに対応していないわ', true);
      if (scan.stream) {
        scan.stream.getTracks().forEach((t) => { try { t.stop(); } catch (err) {} });
        scan.stream = null;
      }
      return;
    }
    scanStatus('QRコードを探しているわ…');
    scanLoop();
  } catch (e) {
    scanStatus(
      e && e.name === 'NotAllowedError' ? 'カメラの使用が許可されなかったわ。ブラウザの設定を確認して。' :
      e && e.name === 'NotFoundError' ? 'カメラが見つからないわ。コードで参加してね。' :
      'カメラを起動できなかったわ。コードで参加してね。',
      true
    );
  }
}

function scanLoop() {
  if (!scan.open || !scan.detector) return;
  const tick = async () => {
    if (!scan.open || !scan.detector) return;
    const video = scan.video;
    if (!scan.busy && video && video.readyState >= 2 && video.videoWidth > 0) {
      try {
        const codes = await scan.detector.detect(video);
        if (codes && codes.length) {
          scan.busy = true;
          const ok = handleScanned(codes[0].rawValue);
          if (ok) return;
          scan.busy = false;
        }
      } catch (e) { /* 1フレームの失敗は無視して続ける */ }
    }
    scan.timer = setTimeout(tick, 180);
  };
  tick();
}

function handleScanned(raw) {
  const code = parseInviteText(raw);
  if (!code) {
    scanStatus('このQRは部屋の招待じゃないみたい。別のQRを写してちょうだい', true);
    return false;
  }
  stopScanner();
  const input = $('join-code');
  if (input) input.value = code;
  setJoinStatus('QRから部屋 ' + code + ' に入るわ…');
  setTimeout(() => joinRoom(code), 60);
  return true;
}

$('qr-scan-btn').addEventListener('click', openScanner);
$('qr-scan-close').addEventListener('click', stopScanner);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopScanner();
});
window.addEventListener('pagehide', stopScanner);
```

### 起動時

```js
// UIの初期化が終わったあと、シグナリング準備前に呼んでよい（内部で待つ）
consumeJoinLink();
$('join-go').addEventListener('click', () => {
  const code = ($('join-code').value || '').trim().toUpperCase();
  if (!QR_CFG.codePattern.test(code)) {
    setJoinStatus('4文字のコードを入れてちょうだい', 'error');
    return;
  }
  joinRoom(code);
});
```

## 5. 接続フックの例

```js
function setJoinStatus(text, kind) {
  const el = $('join-status');
  if (!el) return;
  el.textContent = text;
  el.dataset.kind = kind || '';
}

function whenSignalingReady() {
  if (typeof window.Peer === 'function') return Promise.resolve();
  if (window.__peerFail) return Promise.reject(new Error('peer failed'));
  return new Promise((resolve, reject) => {
    window.addEventListener('peerready', resolve, { once: true });
    window.addEventListener('peerfail', () => reject(new Error('peer failed')), { once: true });
  });
}
```

`joinRoom` は既存の参加処理。参加後は既存のロビー／ゲーム開始待ちを使う。
QR用に別の参加経路を作らない（状態・ロスター・エラー処理が二重になる）。

## 6. OSカメラでの参加

招待URLは絶対URLなので、スマホのカメラアプリでQRを読むとブラウザが開き、
`consumeJoinLink()` が `?join` を処理して自動参加する。
iOSではこの経路を必ず案内する。ホストのQRモーダルにも
「スマホのカメラで読み取ると自動で参加」と書く。

`BarcodeDetector` が無い環境でアプリ内スキャンを必須にしたい場合だけ、
jsQR/ZXingを同梱し、`video` のフレームをcanvasに描いてデコードする。
その場合もカメラの停止・HTTPS・権限エラーは同じ契約で実装する。

## 7. 単一HTMLにインライン化する場合

- `assets/qrcode.js` のMIT表記を残す。
- `</script>` がライブラリ内に無いことを確認してから `<script>` に貼る。
- モジュール（`type="module"`）より前に置く。`window.qrcode` を参照する。
- 合計サイズが増える（元ライブラリ約56KB）。QR機能を使わない画面では読み込まない構成にできるなら分離する。
