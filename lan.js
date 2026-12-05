"use strict";

const ReefLAN = (() => {
  async function request(route, body, keepalive = false, signal) {
    const localDeadline = !signal && !keepalive ? new AbortController() : null;
    const timer = localDeadline && setTimeout(() => localDeadline.abort(new DOMException("连接超时", "TimeoutError")), 4000);
    try {
      const response = await fetch(`/lan/${route}`, {
        method: body ? "POST" : "GET",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        keepalive,
        cache: "no-store",
        signal: signal || localDeadline?.signal,
      });
      const data = await response.json().catch(error => {
        if (error instanceof SyntaxError) throw new Error(`联机服务返回了无效响应（HTTP ${response.status}），请重新打开房主服务后重试。`);
        throw error;
      });
      if (!response.ok) throw new Error(data?.error || `联机服务暂时不可用（HTTP ${response.status}），请重试。`);
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function open(options, onMessage, onDisconnect, signal) {
    const room = await request("room", options, false, signal);
    const address = `/lan/events?${new URLSearchParams({ code: room.code, token: room.token })}`;
    const stream = room.internet ? null : new EventSource(address);
    const timeout = stream ? setTimeout(closeAfterFailure, 6000) : undefined;
    let pollController;
    let retry;
    let closed = false;
    let socket;
    let socketDeadline;
    let after = 0;
    let pending = Promise.resolve();
    const send = async (command, keepalive = false) => {
      if (command.type === "input" && socket?.readyState === 1) {
        if (socket.bufferedAmount < 8192) socket.send(JSON.stringify(command));
        return;
      }
      return request("send", { ...command, code: room.code, token: room.token }, keepalive);
    };
    const close = () => {
      if (closed) return;
      closed = true;
      stream?.close();
      clearTimeout(socketDeadline);
      socket?.close();
      pollController?.abort();
      clearTimeout(timeout);
      clearTimeout(retry);
      send({ type: "leave" }, true).catch(() => {});
    };
    function closeAfterFailure() {
      close();
      onDisconnect();
    }
    async function poll() {
      let lastContact = Date.now();
      while (!closed) {
        pollController = new AbortController();
        const deadline = setTimeout(() => pollController.abort(), 10000);
        try {
          const response = await fetch(`${address}&after=${after}`, { cache: "no-store", signal: pollController.signal });
          if (response.status === 404 || response.status === 409) break;
          if (!response.ok) throw new Error("房间连接暂时中断");
          const { events } = await response.json();
          for (const { id, data } of events) {
            if (closed) return;
            onMessage(data);
            after = id;
          }
          lastContact = Date.now();
        } catch {
          if (closed || Date.now() - lastContact >= 18000) break;
          await new Promise((resolve) => setTimeout(resolve, 450));
        } finally {
          clearTimeout(deadline);
        }
      }
      if (!closed) closeAfterFailure();
    }
    function connectSocket() {
      const url = new URL(address.replace("/events?", "/socket?"), location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      try { socket = new WebSocket(url); }
      catch { void poll(); return; }
      const fallback = () => {
        if (!socket) return;
        clearTimeout(socketDeadline);
        const old = socket;
        socket = null;
        old.close();
        if (!closed) void poll();
      };
      socketDeadline = setTimeout(fallback, 4000);
      socket.onclose = fallback;
      socket.onmessage = (event) => {
        if (closed || !socket) return;
        clearTimeout(socketDeadline);
        const message = JSON.parse(event.data);
        onMessage(message.data);
        after = message.id;
      };
    }
    if (stream) {
      stream.onopen = () => { clearTimeout(timeout); clearTimeout(retry); retry = undefined; };
      stream.onerror = () => {
        if (closed || retry) return;
        retry = setTimeout(closeAfterFailure, stream.readyState === EventSource.CLOSED ? 0 : 6000);
      };
      stream.onmessage = (event) => { if (!closed) onMessage(JSON.parse(event.data)); };
    } else if (room.websocket && typeof WebSocket === "function") {
      connectSocket();
    } else {
      void poll();
    }
    return {
      code: room.code, player: room.player, internet: Boolean(room.internet), inviteBase: room.inviteBase, close,
      send(command, ordered = true) {
        if (!ordered) return send(command);
        const task = pending.then(() => { if (!closed) return send(command); });
        pending = task.catch(() => {});
        return task;
      },
    };
  }

  return { open, info: () => request("info") };
})();
