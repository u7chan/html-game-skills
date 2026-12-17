# 実装（コピー用）

PeerJS 1.5.x のUMDを読み込み、`window.Peer` を使う最小構成。
アプリ固有の状態は `APP.snapshot()` / `APP.applySnapshot()` / `APP.start()` に閉じ込める。
以下のコードは動作しているゲームの実装から、名前と状態を一般化したもの。

## 0. 依存と設定

```html
<script src="https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js"
        onload="window.__peerReady=true"
        onerror="window.__peerFail=true"></script>
```

```js
const NET_CFG = {
  prefix: 'myapp-',          // 公開PeerJSクラウドで一意にする
  codeChars: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  codeLen: 4,
  maxGuests: 5,
  sendHz: 8,
  peerOpenTimeoutMs: 10000,
  connectTimeoutMs: 15000,
  joinRetryMax: 2,
  joinRetryDelayMs: 800,
  signalingRetryMaxMs: 8000,
  iceGraceMs: 15000,
  maxBufferedBytes: 65536,
  iceServers: null,          // 本番は自前STUN/TURN一覧を注入する
  iceTransportPolicy: null,  // relay確認時だけ 'relay'（iceServers必須）
  protocolVersion: 1,
};

function peerOptions() {
  // テスト用: ?peerserver=127.0.0.1:19000
  const q = new URLSearchParams(location.search).get('peerserver');
  if (q) {
    const m = /^([^:]+):(\d+)(?:\/(.*))?$/.exec(q);
    if (m) {
      return {
        host: m[1],
        port: Number(m[2]),
        path: '/' + (m[3] || ''),
        secure: false,
        debug: 0,
        config: { iceServers: [] }, // 同一マシン検証ではSTUN不要
      };
    }
  }
  // 本番: NET_CFG.iceServers に自前のSTUN/TURN一覧を入れる。
  // null なら PeerJS 1.5.4 既定の公開STUN/TURN（ベストエフォート）を使う。
  // config を渡すと既定は置き換わるので、自前設定にはSTUNとTURNを両方入れる。
  const options = { debug: 0 };
  if (NET_CFG.iceServers) {
    options.config = { iceServers: NET_CFG.iceServers };
    if (NET_CFG.iceTransportPolicy) {
      options.config.iceTransportPolicy = NET_CFG.iceTransportPolicy;
    }
  }
  return options;
}
```

`peerOptions` を `?peerserver` で切り替えると、ローカルPeerServerでE2Eできる。
本番ではCDN依存を許さないならPeerJSをバンドルする。
異なるWiFi・4G・VPNをまたぐなら、公開既定に頼らず自前TURN（UDPとTCP/TLS 443）を
`NET_CFG.iceServers` に設定する。PeerJS既定のTURNは公開・ベストエフォートで、可用性は保証されない。

## 1. アプリ側の契約

```js
// アプリが実装するフック。ゲーム固有の世界・セーブはここに入れる。
const APP = {
  // 共有状態のスナップショット（後発参加に使う）
  snapshot() {
    return {
      seed: state.seed,
      edits: [...state.edits.values()],
      // 必要なら時刻・ルール・スコアなど
    };
  },

  // snapshotから世界を作る（ゲストのinit/start、ホストの開始）
  applySnapshot(snapshot) {
    // state.seed = snapshot.seed; state.edits = ...; generateWorld(...)
  },

  // 開始（ホストがstartを送った後、またはinit.started=true）
  start(snapshot) {
    this.applySnapshot(snapshot);
    state.phase = 'playing';
    // enterGame();
  },

  // 位置・編集・エモートなど、アプリ固有の受信
  onMessage(data, fromId) {
    if (data.t === 'edit') {
      // ホスト: 検証して適用・記録
      // ゲスト: ホストから来た編集を適用
    }
    if (data.t === 'pos') applyRemoteState(fromId, data);
  },

  // ホスト側: ゲストの編集を検証・適用（成功ならtrue）
  applyRemoteEdit(data, fromId) {
    // 範囲・型・権限を検証してから state に反映し、記録する
    return true;
  },

  onHostReady(code) { /* ホストのロビー表示 */ },
  onLobby() { /* ゲストのロビー表示 */ },
  onRoster(roster) { /* UIの名簿を更新 */ },
  onHostLost() { /* ポーズ、再開不可、退出導線 */ },
  onStatus(text, kind) { /* 画面のステータス */ },

  name: 'プレイヤー名',
  color: 0,
};
```

共有状態の正本はホスト。ゲストはスナップショット＋差分を受け取る。
ゲスト自身の編集は「ローカル先行反映 → ホストへ送信」で、ホストが記録して他ゲストへ配る。

## 2. 状態

```js
const NET = {
  peer: null,
  hostConn: null,       // ゲスト側
  conns: new Map(),     // ホスト側: guestId -> DataConnection
  mode: 'solo',         // 'solo' | 'host' | 'guest'
  room: '',
  myId: '',
  hostId: '',
  roster: new Map(),
  disconnected: false,
  closing: false,
  acc: 0,
  connectTimer: 0,
  joinRetryTimer: 0,
  signalingTimer: 0,
  signalingRetry: 0,
  signalingBlocked: false,
  pending: null,        // 世界生成前の差分
};
```

## 3. コード生成

```js
function randomCode() {
  let out = '';
  const chars = NET_CFG.codeChars;
  for (let i = 0; i < NET_CFG.codeLen; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function validCode(raw) {
  const code = String(raw || '').trim().toUpperCase();
  if (code.length !== NET_CFG.codeLen) return '';
  for (const ch of code) if (!NET_CFG.codeChars.includes(ch)) return '';
  return code;
}
```

## 4. ホスト

```js
function hostRoom() {
  if (!ensurePeerLib()) return;
  cleanupNet();
  NET.mode = 'host';
  NET.disconnected = false;
  // アプリの初期状態を決める（開始時にsnapshotとして配る）
  APP.onStatus('部屋を開いている…');
  openHostPeer(0);
}

function openHostPeer(attempt) {
  if (NET.peer) { try { NET.peer.destroy(); } catch (e) {} NET.peer = null; }
  const code = randomCode();
  NET.room = code;
  const hostId = NET_CFG.prefix + code;
  let opened = false;
  let openTimer = 0;
  let p = null;

  try {
    p = new window.Peer(hostId, peerOptions());
    NET.peer = p;
  } catch (e) {
    NET.mode = 'solo';
    APP.onStatus('通信を開始できなかった', 'error');
    return;
  }

  openTimer = setTimeout(() => {
    if (opened || NET.peer !== p) return;
    handlePeerError({ type: 'timeout' });
  }, NET_CFG.peerOpenTimeoutMs);

  p.on('open', (id) => {
    if (NET.peer !== p) return;
    clearTimeout(openTimer);
    clearSignalingRetry();
    if (opened) {
      APP.onStatus('シグナリングに再接続した');
      return;
    }
    opened = true;
    NET.myId = id;
    NET.roster.clear();
    NET.roster.set(id, { id, name: APP.name || 'ホスト', host: true });
    NET.mode = 'host';
    APP.onHostReady(code); // ロビー表示
  });

  p.on('connection', (conn) => {
    if (NET.peer !== p) { try { conn.close(); } catch (e) {} return; }
    onHostConnection(conn);
  });

  p.on('error', (err) => {
    if (NET.peer !== p) return;
    // コード衝突は数回リトライ
    if (!opened && err && err.type === 'unavailable-id' && attempt < 3) {
      clearTimeout(openTimer);
      setTimeout(() => {
        if (NET.peer !== p || NET.mode !== 'host') return;
        openHostPeer(attempt + 1);
      }, 400);
      return;
    }
    if (!opened) {
      clearTimeout(openTimer);
      handlePeerError(err);
      return;
    }
    // 確立後のシグナリングエラーでは、既存のDataChannelとゲームを壊さない。
    if (err && err.type === 'unavailable-id') {
      NET.signalingBlocked = true;
      clearSignalingRetry();
      APP.onStatus('シグナリングIDを再取得できない。新規参加は一時不可', 'error');
      return;
    }
    if (isSignalingError(err)) scheduleSignalingReconnect(p);
  });

  p.on('disconnected', () => {
    // シグナリングだけの切断。既存のDataChannelは維持し、同じIDで再接続する。
    scheduleSignalingReconnect(p);
  });
}
```

### ゲスト接続の受け入れ

```js
function onHostConnection(conn) {
  if (!['lobby', 'playing', 'pause'].includes(state.phase)) {
    try { conn.close(); } catch (e) {}
    return;
  }
  if (NET.roster.size >= 1 + NET_CFG.maxGuests) {
    try { conn.close(); } catch (e) {}
    APP.onStatus('この部屋は満員', 'error');
    return;
  }

  let added = false;
  const setup = () => {
    if (added) return;
    if (!NET.peer || NET.conns.has(conn.peer)) return;
    added = true;

    const meta = conn.metadata || {};
    const name = sanitizeName(meta.name || 'ゲスト');
    const id = conn.peer;
    NET.conns.set(id, conn);
    NET.roster.set(id, { id, name, host: false });

    watchIce(conn, () => {
      if (NET.conns.get(conn.peer) === conn) removeGuest(conn.peer);
    });

    try {
      conn.send({
        t: 'init',
        v: NET_CFG.protocolVersion,
        room: NET.room,
        hostId: NET.peer.id,
        started: state.phase === 'playing' || state.phase === 'pause',
        roster: rosterArray(),
        snapshot: APP.snapshot(),
      });
    } catch (e) { /* closeは下のハンドラで処理 */ }

    NET.roster.set(id, { id, name, host: false });
    APP.onRoster(rosterArray());
    broadcast({ t: 'roster', roster: rosterArray() });
    APP.onStatus(name + 'が入ってきた');
  };

  if (conn.open) setup();
  else conn.on('open', setup);
  conn.on('data', (data) => onHostData(data, conn.peer));
  conn.on('close', () => {
    if (NET.conns.get(conn.peer) === conn) removeGuest(conn.peer);
  });
  conn.on('error', () => {
    if (NET.conns.get(conn.peer) === conn) removeGuest(conn.peer);
  });
}
```

`init` は接続open後に送る。`conn.metadata` はクライアントが自由に付けられるので、
名前はサニタイズし、色などはクランプする。

### ホストの受信・中継

```js
function onHostData(data, fromId) {
  if (!data || typeof data !== 'object') return;
  if (!NET.roster.has(fromId)) return;

  switch (data.t) {
    case 'pos': {
      if (!finiteVec(data)) return;
      APP.onMessage(data, fromId); // 自分のリモート表示に反映
      broadcast({
        t: 'pos', id: fromId,
        x: data.x, y: data.y, z: data.z,
        ry: data.ry, pitch: data.pitch, fly: !!data.fly,
      }, fromId, true);
      break;
    }
    case 'edit': {
      // アプリ固有: 範囲・型・権限を検証してから適用する。
      // validEdit/pickEdit はアプリ側のヘルパー。
      if (!validEdit(data)) return;
      if (APP.applyRemoteEdit(data, fromId)) {
        broadcast({ t: 'edit', ...pickEdit(data) }, fromId);
      }
      break;
    }
    default: {
      // エモートなど。送信者IDをホストが付けて中継する。
      APP.onMessage(data, fromId);
      broadcast({ ...data, id: fromId }, fromId);
    }
  }
}
```

ゲストから来た `edit` をそのまま他ゲストへ流さない。
ホストが検証・適用してから、正規化したメッセージを配る。

### 開始

```js
function hostStart() {
  if (NET.mode !== 'host' || state.phase !== 'lobby') return;
  const snapshot = APP.snapshot();
  const startMsg = { t: 'start', snapshot };
  state.phase = 'playing'; // 二重開始を防ぐ
  broadcast(startMsg);
  APP.start(snapshot);     // ホスト自身も同じsnapshotで開始
}
```

「ホストは別の島を開始する」ような実装にしない。
ホストもゲストも同じ `snapshot` から開始する（または同じシードで決定論的に生成する）。

### 退出

```js
function removeGuest(id) {
  if (NET.closing) return;
  const info = NET.roster.get(id);
  const conn = NET.conns.get(id);
  if (conn) { try { conn.close(); } catch (e) {} }
  NET.conns.delete(id);
  NET.roster.delete(id);
  // アプリ: removeRemote(id)
  broadcast({ t: 'roster', roster: rosterArray() });
  APP.onRoster(rosterArray());
  if (info) APP.onStatus(info.name + 'が退出した');
}
```

## 5. ゲスト

```js
function joinRoom(rawCode, attempt = 0) {
  if (!ensurePeerLib()) return;
  const code = validCode(rawCode);
  if (!code) {
    APP.onStatus('コードを確認して', 'error');
    return;
  }
  cleanupNet();
  NET.mode = 'guest';
  NET.room = code;
  NET.disconnected = false;
  APP.onStatus(attempt ? '接続を再試行している…' : '部屋を探している…');

  let opened = false;
  let connected = false;
  let connectStarted = false;
  let failed = false;
  let p = null;

  const failJoin = (err) => {
    if (failed) return;
    failed = true;
    if (isRetryableJoinError(err) && attempt < NET_CFG.joinRetryMax) {
      retryJoin(code, attempt + 1);
      return;
    }
    handlePeerError(err);
  };

  try {
    p = new window.Peer(undefined, peerOptions());
    NET.peer = p;
  } catch (e) {
    NET.mode = 'solo';
    APP.onStatus('通信を開始できなかった', 'error');
    return;
  }

  clearTimeout(NET.connectTimer);
  NET.connectTimer = setTimeout(() => {
    if (connected || NET.peer !== p) return;
    failJoin({ type: 'timeout' });
  }, NET_CFG.peerOpenTimeoutMs);

  p.on('open', () => {
    if (NET.peer !== p || NET.disconnected || NET.closing) return;
    clearSignalingRetry();
    if (connectStarted) {
      if (connected) APP.onStatus('再接続した');
      return;
    }
    connectStarted = true;
    opened = true;
    clearTimeout(NET.connectTimer);
    NET.connectTimer = setTimeout(() => {
      if (connected || NET.peer !== p) return;
      failJoin({ type: 'timeout' });
    }, NET_CFG.connectTimeoutMs);

    let conn = null;
    try {
      conn = p.connect(NET_CFG.prefix + code, {
        reliable: true,
        metadata: { name: APP.name || '', color: APP.color || 0 },
      });
    } catch (e) {
      failJoin({ type: 'webrtc' });
      return;
    }
    NET.hostConn = conn;
    conn.on('open', () => {
      if (NET.hostConn !== conn) return;
      connected = true;
      clearTimeout(NET.connectTimer);
      clearSignalingRetry();
      watchIce(conn, () => { if (NET.hostConn === conn) onHostLost(); });
      APP.onStatus('つながった。ホストの開始待ち…');
    });
    conn.on('data', (data) => onGuestData(data));
    conn.on('close', () => {
      if (NET.hostConn !== conn) return;
      if (!connected) failJoin({ type: 'webrtc' });
      else onHostLost();
    });
    conn.on('error', (err) => {
      if (NET.hostConn !== conn) return;
      if (!connected) failJoin(err && err.type ? err : { type: 'webrtc' });
      else onHostLost();
    });
  });

  p.on('error', (err) => {
    if (NET.peer !== p) return;
    if (!connected) {
      if (!opened || !isSignalingError(err)) {
        clearTimeout(NET.connectTimer);
        failJoin(err);
      } else {
        // P2P未確立のままシグナリングだけ切れた場合も、接続タイマーで再試行する。
        scheduleSignalingReconnect(p);
      }
      return;
    }
    // 確立後はシグナリングエラーで既存のDataChannelを壊さない。
    if (err && err.type === 'unavailable-id') {
      NET.signalingBlocked = true;
      clearSignalingRetry();
      APP.onStatus('シグナリングに再接続できない。進行中の通信は継続', 'error');
      return;
    }
    if (isSignalingError(err)) scheduleSignalingReconnect(p);
  });

  p.on('disconnected', () => {
    if (NET.disconnected || NET.closing) return;
    scheduleSignalingReconnect(p);
  });
}

function retryJoin(code, nextAttempt) {
  cleanupNet();
  NET.mode = 'solo';
  APP.onStatus('接続を再試行している…');
  NET.joinRetryTimer = setTimeout(() => {
    NET.joinRetryTimer = 0;
    joinRoom(code, nextAttempt);
  }, NET_CFG.joinRetryDelayMs * nextAttempt);
}
```

参加は Peer の作成（シグナリング接続）と DataConnection の確立を別々のタイムアウトで管理する。
一時的なシグナリング失敗・`peer-unavailable`・ICE 失敗は、短いバックオフを挟んで数回再試行する。
確立後にシグナリングだけ切れた場合は、既存の DataChannel を閉じずに `peer.reconnect()` で同じ ID に戻す。

### ゲストの受信

```js
function onGuestData(data) {
  if (!data || typeof data !== 'object') return;
  if (NET.disconnected) return;

  if (data.t === 'bye') { onHostLost(); return; }

  if (data.t === 'init') {
    if (data.v != null && data.v !== NET_CFG.protocolVersion) {
      APP.onStatus('アプリのバージョンが違う。更新して', 'error');
      return;
    }
    NET.room = data.room || NET.room;
    NET.hostId = data.hostId || '';
    NET.myId = NET.peer ? NET.peer.id : NET.myId;
    APP.onRoster(data.roster || []);
    clearTimeout(NET.connectTimer);

    if (data.started) {
      APP.start(data.snapshot || {});
    } else {
      NET.pending = data.snapshot || {};
      state.phase = 'lobby';
      APP.onLobby();
    }
    return;
  }

  if (data.t === 'start') {
    if (state.phase === 'lobby') APP.start(data.snapshot || NET.pending || {});
    return;
  }

  if (data.t === 'roster') {
    APP.onRoster(data.roster || []);
    return;
  }

  APP.onMessage(data, data.id || NET.hostId);
}
```

`init.started=true` の後発参加では、`APP.start(snapshot)` が世界生成と参加を一度に行う。
ゲストの世界生成中に届いた `edit` は、`state.phase` で判断してキューに積むか、
スナップショットに含める。実装例はゲームの `pendingEdits`。

## 6. 共通: 送信・中継・ICE

```js
function rosterArray() {
  return [...NET.roster.values()].map((p) => ({
    id: p.id, name: p.name, color: p.color || 0, host: !!p.host,
  }));
}

function isSignalingError(err) {
  const type = err && err.type ? err.type : '';
  return type === 'network' || type === 'server-error' ||
    type === 'socket-error' || type === 'socket-closed';
}

function isRetryableJoinError(err) {
  const type = err && err.type ? err.type : '';
  return [
    'timeout', 'peer-unavailable', 'network', 'server-error',
    'socket-error', 'socket-closed', 'webrtc',
    'negotiation-failed', 'connection-closed',
  ].includes(type);
}

function clearSignalingRetry() {
  clearTimeout(NET.signalingTimer);
  NET.signalingTimer = 0;
  NET.signalingRetry = 0;
}

function scheduleSignalingReconnect(peer) {
  if (!peer || peer !== NET.peer || NET.closing || NET.disconnected ||
      NET.signalingBlocked || peer.destroyed) return;
  if (NET.signalingTimer) return;
  const delay = Math.min(
    1000 * Math.pow(2, NET.signalingRetry),
    NET_CFG.signalingRetryMaxMs
  );
  NET.signalingRetry = Math.min(NET.signalingRetry + 1, 4);
  APP.onStatus('シグナリングに再接続中…');
  NET.signalingTimer = setTimeout(() => {
    NET.signalingTimer = 0;
    if (peer !== NET.peer || NET.closing || NET.disconnected ||
        NET.signalingBlocked || peer.destroyed) return;
    if (!peer.disconnected) {
      scheduleSignalingReconnect(peer);
      return;
    }
    try {
      peer.reconnect();
    } catch (e) {
      scheduleSignalingReconnect(peer);
    }
  }, delay);
}

function broadcast(msg, exceptId, lowPriority = false) {
  for (const [id, conn] of NET.conns) {
    if (id === exceptId) continue;
    if (!conn || !conn.open) continue;
    if (lowPriority && conn.dataChannel &&
        conn.dataChannel.bufferedAmount > NET_CFG.maxBufferedBytes) continue;
    try { conn.send(msg); } catch (e) { /* closeで掃除される */ }
  }
}

function sendToHost(msg, lowPriority = false) {
  if (NET.hostConn && NET.hostConn.open) {
    const dc = NET.hostConn.dataChannel;
    if (lowPriority && dc && dc.bufferedAmount > NET_CFG.maxBufferedBytes) return;
    try { NET.hostConn.send(msg); } catch (e) { /* ignore */ }
  }
}

function watchIce(conn, onDead) {
  const pc = conn && conn.peerConnection;
  if (!pc || !pc.addEventListener) return;
  let timer = 0;
  let fired = false;
  const fire = () => {
    if (fired) return;
    fired = true;
    clearTimeout(timer);
    onDead();
  };
  const check = () => {
    const st = pc.iceConnectionState;
    const cs = pc.connectionState;
    if (st === 'failed' || st === 'closed' || cs === 'failed' || cs === 'closed') fire();
    else if (st === 'disconnected' || cs === 'disconnected') {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (pc.iceConnectionState === 'disconnected' ||
            pc.iceConnectionState === 'failed' ||
            pc.connectionState === 'disconnected' ||
            pc.connectionState === 'failed') fire();
      }, NET_CFG.iceGraceMs);
    } else {
      clearTimeout(timer);
    }
  };
  pc.addEventListener('iceconnectionstatechange', check);
  pc.addEventListener('connectionstatechange', check);
  check();
}
```

`iceConnectionState` はブラウザによって遷移が異なる。`disconnected` は一時的なこともあるので
即切断せず、15秒程度の猶予を置く。`failed`/`closed` と `close`/`error` は即時。
モバイルのバックグラウンドや WiFi/4G 切替では猶予を超えることもあるため、切断後の自動再参加は
アプリ要件に応じて追加する（この最小構成は手動再参加）。

シグナリングの切断・エラーは DataChannel の切断ではない。確立後は `peer.reconnect()` を
バックオフ付きで呼び、既存の DataConnection を閉じない。`open` は再接続でも再発火するので、
初回だけ `connect()` やロビー初期化を行う。

## 7. 位置送信（8Hz）

```js
function updateNet(dt) {
  if (NET.mode === 'solo' || NET.disconnected) return;
  if (!state.worldReady) return;
  NET.acc += dt;
  if (NET.acc < 1 / NET_CFG.sendHz) return;
  NET.acc = 0;
  const msg = {
    t: 'pos',
    x: Math.round(player.x * 100) / 100,
    y: Math.round(player.y * 100) / 100,
    z: Math.round(player.z * 100) / 100,
    ry: Math.round(player.yaw * 100) / 100,
    pitch: Math.round(player.pitch * 100) / 100,
    fly: !!player.fly,
  };
  if (NET.mode === 'host') broadcast({ id: NET.myId, ...msg }, undefined, true);
  else sendToHost(msg, true);
}
```

位置のような低優先度メッセージは、送信バッファが詰まっている接続には積まずに捨てる。
制御・編集・`init` は捨てず、別の高優先度扱いにする。負荷時も位置の最新値が次周期で届く。

受信側は `id` ごとに目標値を持ち、フレームごとに補間する。

```js
function updateRemotes(dt) {
  for (const r of remotes.values()) {
    const k = 1 - Math.exp(-13 * dt);
    r.mesh.position.x += (r.tx - r.mesh.position.x) * k;
    r.mesh.position.z += (r.tz - r.mesh.position.z) * k;
    r.mesh.position.y += (r.ty - r.mesh.position.y) * k;
    r.mesh.rotation.y = dampAngle(r.mesh.rotation.y, r.tyaw, 12, dt);
  }
}
```

8Hzのスナップショットをそのまま補間すると、移動が滑らかになる。
ワープや開始直後は `fresh` フラグでスナップさせる。

## 8. ホストロスト・クリーンアップ

```js
function onHostLost() {
  if (NET.disconnected || NET.closing) return;
  NET.disconnected = true;
  clearTimeout(NET.connectTimer);
  clearSignalingRetry();

  if (state.phase === 'lobby') {
    APP.onStatus('ホストが退出した', 'error');
    // 退出ボタンを「タイトルに戻る」に
    return;
  }
  if (state.phase === 'playing') pauseGame('ホストが退出した');
  // 再開を無効化し、退出導線を出す
  APP.onHostLost();
}

function cleanupNet() {
  if (NET.closing) return;
  NET.closing = true;
  if (NET.mode === 'host' && NET.peer) {
    try { broadcast({ t: 'bye' }); } catch (e) {}
  }
  clearTimeout(NET.connectTimer);
  clearTimeout(NET.joinRetryTimer);
  NET.connectTimer = 0;
  NET.joinRetryTimer = 0;
  clearSignalingRetry();
  const conns = [...NET.conns.values()];
  NET.conns.clear();
  for (const conn of conns) { try { conn.close(); } catch (e) {} }
  const hostConn = NET.hostConn;
  NET.hostConn = null;
  if (hostConn) { try { hostConn.close(); } catch (e) {} }
  const peer = NET.peer;
  NET.peer = null;
  if (peer) { try { peer.destroy(); } catch (e) {} }
  NET.roster.clear();
  NET.hostId = '';
  NET.signalingBlocked = false;
  NET.closing = false;
}
```

`NET.closing` は、自分から閉じたときに `close` イベントが退出処理を再帰呼び出しするのを防ぐ。
接続・タイマーを先に無効化してから `close()` / `destroy()` するので、掃除中のイベントも無視される。

## 9. エラー表示

```js
function handlePeerError(err) {
  const type = err && err.type ? err.type : '';
  const msg =
    type === 'peer-unavailable' ? 'そのコードの部屋が見つからない' :
    type === 'unavailable-id' ? '部屋コードがぶつかった。もう一度' :
    type === 'network' || type === 'server-error' ||
    type === 'socket-error' || type === 'socket-closed'
      ? 'シグナリングサーバーに繋がらない。ネット接続を確認して' :
    type === 'timeout' ? '応答がない。コードとネット接続を確認して' :
    type === 'browser-incompatible' ? 'このブラウザはP2P通信に非対応' :
    type === 'webrtc' || type === 'negotiation-failed' ||
    type === 'connection-closed'
      ? 'P2P接続に失敗した。TURN設定とネット接続を確認して' :
    '通信に失敗した';
  cleanupNet();
  NET.mode = 'solo';
  APP.onStatus(msg, 'error');
}
```

`peer-unavailable` は存在しないホストID、`unavailable-id` はホストIDの衝突、
`network`/`server-error`/`socket-error` はシグナリング到達不能、
`webrtc`/`negotiation-failed` はNAT/ICE失敗の可能性が高い。
ユーザーに区別できる文言を出す。

## 10. UIの最小構成

- タイトル: 「部屋を建てる」「コードで参加」、入力欄、QR（別スキル）。
- ホストのロビー: 4文字コード、コピー／共有、ロスター、開始、退出。
- ゲストのロビー: コード、ロスター、ホスト開始待ち、退出。
- プレイ中: ルームコードと人数、ポーズ。
- ポーズ: 退出、ホストならコード再共有。
- 状態表示: 参加中、満員、ホスト退出、接続失敗、ライブラリ読込失敗。
- ホスト退出時はゲストの再開を無効にする。

## 11. ゲーム固有の便利機能（任意）

元ゲームには「ソロの島をそのままホストする」機能がある。
現在のワールド（シード＋編集＋プレイヤー位置）を保持したままホストを開き、
ゲストにはそのスナップショットを配る。ホスト開始時は再生成せず既存の島へ入る。
これはアプリ固有の最適化で、基本のルーム型P2Pには不要。
