"use strict";

const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { starters, wild } = require("./catalog");
const gear = require("./gear");
const { openTunnel } = require("./tunnel");
const { WebSocketServer, WebSocket } = require("./vendor/ws");
const guestSockets = new WebSocketServer({ noServer: true, clientTracking: false, maxPayload: 2048, perMessageDeflate: { threshold: 1024, serverNoContextTakeover: true } });

const port = Number(process.env.PORT || 8080);
const rooms = new Map();
const openingRooms = new Set();
const modes = new Set(["classic", "timed", "roguelike", "random", "salvage", "famine"]);
const relations = new Set(["coop", "versus"]);
const service = "deep-blue-coop";
const [launchFlag, launchMode, launchRelation, launchFish, launchGear, launchNetwork] = process.argv.slice(2);
const launchBrowser = launchFlag === "--web" && process.platform === "win32";
let listeningPort = port;
const rootFiles = new Set(["/index.html", "/styles.css", "/audio.js", "/lan.js", "/catalog.js", "/controls.js", "/game.js", "/assets/reef.webp", ...[...starters, ...wild].map((fish) => `/${fish.sprite}`)]);
const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".webp": "image/webp" };
rootFiles.add("/gear.js");
const addresses = Object.entries(os.networkInterfaces())
  .filter(([name]) => !/vmware|virtualbox|loopback|hyper-v|vEthernet|wsl/i.test(name))
  .sort(([left], [right]) => Number(/wi-?fi|wlan/i.test(right)) - Number(/wi-?fi|wlan/i.test(left)))
  .flatMap(([, interfaces]) => interfaces.filter(({ family, internal, address }) =>
    family === "IPv4" && !internal && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address)).map(({ address }) => address));

function reply(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

function openHostPage(hostPort) {
  const query = new URLSearchParams({ host: "1" });
  if (launchNetwork === "internet") query.set("network", "internet");
  if (modes.has(launchMode)) query.set("mode", launchMode);
  if (relations.has(launchRelation)) query.set("relation", launchRelation);
  if (/^\d$/.test(launchFish) && Number(launchFish) < starters.length) query.set("fish", launchFish);
  if (gear.valid(launchGear)) query.set("gear", launchGear);
  const address = `http://127.0.0.1:${hostPort}/?${query}`;
  const opener = spawn(path.join(process.env.SystemRoot, "System32", "rundll32.exe"), ["url.dll,FileProtocolHandler", address], { detached: true, stdio: "ignore", windowsHide: true });
  opener.on("error", () => console.error(`请在浏览器打开 ${address}`));
  opener.unref();
}

async function isGameServer(hostPort) {
  try {
    const response = await fetch(`http://127.0.0.1:${hostPort}/lan/info`, { signal: AbortSignal.timeout(1500) });
    const info = await response.json();
    return response.ok && info.service === service && (launchNetwork !== "internet" || info.tunnelVersion === 4);
  } catch { return false; }
}

function listenOnAlternatePort() {
  listeningPort = listeningPort === port && port < 65535 ? port + 1 : 0;
  server.listen(listeningPort, "0.0.0.0");
}

function readBody(request, callback) {
  const parts = [];
  let length = 0;
  request.on("data", (part) => {
    length += part.length;
    if (length <= 65536) parts.push(part);
  });
  request.on("end", () => {
    let body = null;
    if (length <= 65536) {
      try { body = JSON.parse(Buffer.concat(parts)); } catch {}
    }
    callback(body);
  });
}

function seat() {
  return { token: randomBytes(18).toString("hex"), stream: null, socket: null, touched: Date.now(), inputSeq: -1, polling: false, wake: null, events: [], serial: 0, dropped: 0 };
}

function online(member) {
  return Boolean(member?.stream || (member?.polling && Date.now() - member.touched < 20000));
}

function pollEvents(room, player, after, response) {
  const member = room.seats[player];
  if (!Number.isSafeInteger(after) || after < member.dropped || after > member.serial) {
    reply(response, 409, { error: "房间消息已过期，请重新加入" });
    return;
  }
  member.touched = Date.now();
  member.socket?.terminate();
  member.socket = null;
  member.wake?.();
  member.events = member.events.filter((event) => event.id > after);
  if (!member.polling) {
    member.polling = true;
    broadcastRoom(room);
  }
  const finish = () => {
    clearTimeout(timer);
    member.wake = null;
    if (!response.destroyed) reply(response, 200, { events: member.events });
  };
  const timer = setTimeout(finish, 6000);
  member.wake = finish;
  response.on("close", () => {
    clearTimeout(timer);
    if (member.wake === finish) member.wake = null;
  });
  if (member.events.length) finish();
}

function emit(room, player, data) {
  const member = room.seats[player];
  if (!member) return;
  if (room.internet) {
    // Supersede contiguous state updates, while retaining commands between them.
    if (["snapshot", "input", "room"].includes(data.type) && member.events.at(-1)?.data.type === data.type) member.events.pop();
    const event = { id: ++member.serial, data };
    member.events.push(event);
    if (member.events.length > 96) member.dropped = member.events.shift().id;
    member.wake?.();
    const socket = member.socket;
    if (socket?.readyState === WebSocket.OPEN) {
      if (socket.bufferedAmount > 256000) socket.terminate();
      else if (data.type !== "snapshot" || socket.bufferedAmount < 80000) socket.send(JSON.stringify(event));
    }
    return;
  }
  const stream = member.stream;
  if (!stream || stream.destroyed) return;
  if (data.type === "snapshot" && stream.writableLength > 80000) return;
  stream.write(`data: ${JSON.stringify(data)}\n\n`);
}

function broadcastRoom(room) {
  const data = { type: "room", phase: room.phase, ready: room.seats.every(online), mode: room.mode, relation: room.relation, fish: [...room.fish], gear: [...room.gear] };
  emit(room, 0, data);
  emit(room, 1, data);
}

function leave(room, player) {
  const member = room.seats[player];
  if (!member) return;
  room.seats[player] = null;
  if (player === 0) {
    emit(room, 1, { type: "closed" });
    room.seats[1]?.stream?.end();
    room.seats[1]?.socket?.close();
    rooms.delete(room.code);
    room.tunnel?.close();
  } else {
    room.phase = "lobby";
    emit(room, 0, { type: "guest-left" });
    broadcastRoom(room);
  }
  member.stream?.end();
  member.socket?.close();
  member.wake?.();
}

function roomByToken(code, token) {
  const room = rooms.get(code);
  if (!room || typeof token !== "string") return [];
  const player = room.seats.findIndex((member) => member?.token === token);
  return player < 0 ? [] : [room, player];
}

function configure(room, body) {
  if (modes.has(body.mode)) room.mode = body.mode;
  if (relations.has(body.relation)) room.relation = body.relation;
}

function handleCommand(room, player, body) {
  if (body.type === "leave") {
    leave(room, player);
  } else if (room.phase === "lobby" && body.type === "fish" && Number.isInteger(body.index) && body.index >= 0 && body.index < starters.length) {
    room.fish[player] = body.index;
    broadcastRoom(room);
  } else if (room.phase === "lobby" && body.type === "gear" && gear.valid(body.gear)) {
    room.gear[player] = body.gear;
    broadcastRoom(room);
  } else if (player === 0 && room.phase === "lobby" && body.type === "config") {
    configure(room, body);
    broadcastRoom(room);
  } else if (player === 0 && room.phase === "lobby" && body.type === "start" && room.seats.every(online)) {
    configure(room, body);
    room.phase = "playing";
    broadcastRoom(room);
    emit(room, 0, { type: "start" });
  } else if (player === 0 && body.type === "lobby") {
    room.phase = "lobby";
    broadcastRoom(room);
  } else if (room.phase === "playing" && player === 0 && body.type === "snapshot" && body.packet && typeof body.packet === "object") {
    emit(room, 1, { type: "snapshot", packet: body.packet });
  } else if (room.phase === "playing" && player === 1 && body.type === "input" && Number.isSafeInteger(body.seq) && Number.isSafeInteger(body.run) && Number.isSafeInteger(body.dash) && Number.isInteger(body.mask) && body.mask >= 0 && body.mask <= 15) {
    const member = room.seats[player];
    if (body.seq > member.inputSeq) {
      member.inputSeq = body.seq;
      const values = body.axis;
      const axis = Array.isArray(values) && values.length === 2 && values.every(Number.isFinite) && Math.hypot(...values) <= 1.001 ? values : null;
      emit(room, 0, { type: "input", run: body.run, mask: body.mask, axis, dash: body.dash });
    }
  } else if (room.phase === "playing" && player === 1 && body.type === "upgrade" && Number.isSafeInteger(body.serial) && typeof body.id === "string" && body.id.length < 16) {
    emit(room, 0, { type: "upgrade", serial: body.serial, id: body.id });
  } else if (room.phase === "playing" && player === 1 && body.type === "pause" && typeof body.paused === "boolean") {
    emit(room, 0, { type: "pause", paused: body.paused });
  } else {
    return false;
  }
  return true;
}

function upgradeGuest(code, request, socket, head) {
  let url;
  try { url = new URL(request.url, "http://localhost"); } catch { socket.destroy(); return; }
  const [room, player] = roomByToken(code, url.searchParams.get("token"));
  if (!room?.internet || player !== 1 || url.pathname !== "/lan/socket" || url.searchParams.get("code") !== code ||
      request.headers.origin !== room.tunnel.address) { socket.destroy(); return; }
  guestSockets.handleUpgrade(request, socket, head, (ws) => {
    const member = room.seats[player];
    member.socket?.terminate();
    member.socket = ws;
    member.polling = true;
    member.touched = Date.now();
    ws.on("error", () => ws.terminate());
    ws.on("pong", () => { member.touched = Date.now(); });
    ws.on("close", () => {
      if (member.socket === ws) member.socket = null;
    });
    ws.on("message", (raw, binary) => {
      if (binary || member.socket !== ws || room.seats[1] !== member) { ws.terminate(); return; }
      let body;
      try { body = JSON.parse(raw.toString()); } catch { ws.close(1007); return; }
      if (body?.type !== "input") { ws.close(1008); return; }
      handleCommand(room, player, body);
    });
    broadcastRoom(room);
  });
}

function handleRequest(request, response, publicCode) {
  let url;
  try { url = new URL(request.url, "http://localhost"); }
  catch { reply(response, 400, { error: "地址无效" }); return; }
  const route = url.pathname === "/" ? "/index.html" : url.pathname;
  if (request.method === "GET" && route === "/lan/info") {
    const hostPort = server.address().port;
    reply(response, 200, { service, internetHosting: !publicCode, tunnelVersion: publicCode ? undefined : 4, publicGuest: Boolean(publicCode),
      addresses: publicCode ? [] : addresses.map((address) => `http://${address}:${hostPort}`) });
    return;
  }
  if (request.method === "GET" && route === "/lan/events") {
    if (publicCode && url.searchParams.get("code") !== publicCode) { reply(response, 404, { error: "房间不存在" }); return; }
    const [room, player] = roomByToken(url.searchParams.get("code"), url.searchParams.get("token"));
    if (!room) { reply(response, 404, { error: "房间已关闭" }); return; }
    const member = room.seats[player];
    if (room.internet) {
      pollEvents(room, player, Number(url.searchParams.get("after")), response);
      return;
    }
    member.stream?.end();
    response.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
    response.flushHeaders();
    member.stream = response;
    response.on("close", () => {
      if (member.stream !== response) return;
      member.stream = null;
      member.touched = Date.now();
      broadcastRoom(room);
    });
    broadcastRoom(room);
    return;
  }
  if (request.method === "POST" && (route === "/lan/room" || route === "/lan/send")) {
    if (!(request.headers["content-type"] || "").startsWith("application/json")) {
      reply(response, 415, { error: "请求格式无效" });
      return;
    }
    readBody(request, async (body) => {
      if (!body || typeof body !== "object" || Array.isArray(body)) { reply(response, 400, { error: "请求格式无效" }); return; }
      if (publicCode && (body.code !== publicCode || (route === "/lan/room" && body.type !== "join"))) {
        reply(response, 403, { error: "请使用房主分享的邀请链接加入。" }); return;
      }
      if (route === "/lan/send") {
        const [room, player] = roomByToken(body.code, body.token);
        if (!room) {
          if (body.type === "leave") reply(response, 200, { ok: true });
          else reply(response, 404, { error: "房间已关闭" });
          return;
        }
        if (handleCommand(room, player, body)) reply(response, 200, { ok: true });
        else reply(response, 409, { error: "当前无法执行此操作" });
        return;
      }
      if (body.type === "create") {
        const internet = body.internet === true;
        if (internet && (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.socket.remoteAddress)
          || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(request.headers.host || "")
          || (request.headers.origin && request.headers.origin !== `http://${request.headers.host}`))) {
          reply(response, 403, { error: "请在房主电脑上打开本机地址创建互联网房间。" }); return;
        }
        if (rooms.size + openingRooms.size >= 64) { reply(response, 503, { error: "房间已满，请稍后再试" }); return; }
        let code;
        do { code = randomBytes(3).toString("hex").toUpperCase(); } while (rooms.has(code) || openingRooms.has(code));
        const room = { code, internet, phase: "lobby", mode: "classic", relation: "coop", fish: [0, 1], seats: [seat(), null] };
        if (internet) {
          const controller = new AbortController();
          const cancel = () => controller.abort();
          response.once("close", cancel);
          openingRooms.add(code);
          try {
            room.tunnel = await openTunnel((req, res) => handleRequest(req, res, code), () => leave(room, 0), controller.signal,
              (req, socket, head) => upgradeGuest(code, req, socket, head));
          } catch (error) {
            if (!response.destroyed) reply(response, 503, { error: error.message });
            return;
          } finally {
            openingRooms.delete(code);
            response.off("close", cancel);
          }
          if (response.destroyed) { room.tunnel.close(); return; }
          room.seats[0].touched = Date.now();
        }
        configure(room, body);
        room.gear = [gear.get(body.gear).id, "bare"];
        if (Number.isInteger(body.fish) && body.fish >= 0 && body.fish < starters.length) room.fish[0] = body.fish;
        rooms.set(code, room);
        reply(response, 201, { code, player: 0, token: room.seats[0].token, internet, inviteBase: room.tunnel?.address });
      } else if (body.type === "join") {
        const room = rooms.get(body.code);
        if (!room || !online(room.seats[0])) { reply(response, 404, { error: "找不到在线房间，请检查地址和房间码" }); return; }
        if (room.seats[1] || room.phase !== "lobby") { reply(response, 409, { error: "房间已有两位玩家" }); return; }
        room.seats[1] = seat();
        room.gear[1] = gear.get(body.gear).id;
        reply(response, 200, { code: room.code, player: 1, token: room.seats[1].token, internet: Boolean(room.internet), websocket: Boolean(publicCode) });
      } else reply(response, 400, { error: "请求格式无效" });
    });
    return;
  }
  if ((request.method === "GET" || request.method === "HEAD") && rootFiles.has(route)) {
    const file = path.join(__dirname, route.slice(1));
    fs.stat(file, (error, info) => {
      if (error || !info.isFile()) { reply(response, 404, { error: "文件不存在" }); return; }
      response.writeHead(200, { "Content-Type": mime[path.extname(file)], "Content-Length": info.size, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
      if (request.method === "HEAD") response.end();
      else fs.createReadStream(file).on("error", () => response.destroy()).pipe(response);
    });
    return;
  }
  reply(response, 404, { error: "页面不存在" });
}
const server = http.createServer((req, res) => handleRequest(req, res));

setInterval(() => {
  for (const room of rooms.values()) {
    room.seats.forEach((member, player) => {
      if (member?.stream) {
        if (member.stream.writableLength < 80000) member.stream.write(": heartbeat\n\n");
      } else if (member && Date.now() - member.touched > (room.internet ? 20000 : 12000)) {
        if (member.socket) member.socket.terminate();
        leave(room, player);
      } else if (member?.socket?.readyState === WebSocket.OPEN) member.socket.ping();
    });
  }
}, 3000).unref();

server.on("error", async (error) => {
  if (launchBrowser && error.code === "EADDRINUSE") {
    if (await isGameServer(listeningPort)) {
      openHostPage(listeningPort);
      return;
    }
    if (listeningPort > 0) {
      listenOnAlternatePort();
      return;
    }
  }
  console.error(`服务器启动失败 ${error.message}`);
  process.exitCode = 1;
});
server.on("listening", async () => {
  const hostPort = server.address().port;
  if (launchBrowser && !(await isGameServer(hostPort))) {
    server.close(() => {
      if (listeningPort > 0) listenOnAlternatePort();
      else { console.error("无法连接本机联机服务。"); process.exitCode = 1; }
    });
    server.closeIdleConnections?.();
    return;
  }
  console.log(`房主打开 http://localhost:${hostPort}`);
  addresses.forEach((address) => console.log(`同一 Wi-Fi 的朋友打开 http://${address}:${hostPort}`));
  if (launchBrowser) openHostPage(hostPort);
});
server.listen(listeningPort, "0.0.0.0");
