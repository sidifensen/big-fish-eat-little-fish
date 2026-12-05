"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

const active = new Set();
process.on("exit", () => { for (const close of active) close(); });
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => process.exit(0));
}

// Each tunnel has a separate loopback origin scoped to one invited room.
async function openTunnel(handler, onLost, signal, upgrade) {
  if (process.env.DEEPBLUE_TUNNEL_PROVIDER !== "cloudflare") {
    return connect(handler, onLost, signal, upgrade, "cpolar", 45000);
  }
  try {
    return await connect(handler, onLost, signal, upgrade, "http2", 18000);
  } catch (error) {
    if (!error.retryable || signal.aborted) throw error;
    return connect(handler, onLost, signal, upgrade, "auto", 35000);
  }
}

function connect(handler, onLost, signal, upgrade, protocol, startupMs) {
  return new Promise((resolve, reject) => {
    const domestic = protocol === "cpolar";
    const origin = http.createServer(handler);
    if (upgrade) origin.on("upgrade", upgrade);
    let child, address, registered = false, ready = false, closed = false;
    const timeout = setTimeout(() => fail(domestic ? "连接 cpolar 国内节点超时，请检查网络及账号状态，再重新创建房间。" : address
      ? "已取得公网地址，但连接 Cloudflare 节点超时，请检查网络后重试。"
      : "申请 Cloudflare 公网地址超时，请检查网络后重试。", true), startupMs);
    const abort = () => fail("已取消创建房间。");
    function close() {
      if (closed) return;
      closed = true;
      active.delete(close);
      signal.removeEventListener("abort", abort);
      clearTimeout(timeout);
      origin.close();
      origin.closeAllConnections();
      child?.kill();
    }
    function fail(message, retryable = false) {
      if (closed) return;
      close();
      if (ready) onLost();
      else reject(Object.assign(new Error(message), { retryable }));
    }
    function parse(line) {
      if (closed) return;
      if (domestic) {
        if (/not found authtoken|authentication failed|invalid.*(?:authtoken|token)|(?:authtoken|token).*invalid|没有authtoken|failed to read configuration file/i.test(line)) {
          fail("请先为这台电脑配置 cpolar 账号的 authtoken，完成后重新创建房间。");
          return;
        }
        if (/too many (?:tunnels|sessions)|(?:endpoint|tunnel|session) limit|exceeded.*(?:tunnel|session)/i.test(line)) {
          fail("cpolar 账号已达到隧道上限，请先关闭闲置隧道，再创建房间。");
          return;
        }
        const match = line.match(/(?:Tunnel established at|Forwarding)\s+(https:\/\/[a-z0-9.-]+)(?=[\s/"']|$)/i);
        if (match) { address = match[1]; registered = true; }
      } else {
        if (!ready && /429|too many requests/i.test(line) && /rate limit|too many requests|status code:? 429/i.test(line)) {
          fail("Cloudflare 暂时限制了临时地址申请，请稍后重试。");
          return;
        }
        address ||= line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i)?.[0];
        if (/Registered tunnel connection/i.test(line)) registered = true;
      }
      if (closed || ready || !address || !registered) return;
      ready = true;
      clearTimeout(timeout);
      resolve({ address, close });
    }
    active.add(close);
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    origin.on("error", () => fail("无法打开本机房间端口，请重试。"));
    origin.listen(0, "127.0.0.1", () => {
      if (closed) return;
      const target = `http://127.0.0.1:${origin.address().port}`;
      const portable = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "DeepBlue", "cpolar", "cpolar.exe");
      const executable = domestic ? (portable && fs.existsSync(portable) ? portable : "cpolar") : "cloudflared";
      const args = domestic ? ["http", "-region=cn", "-proto=https", "-log=stdout", "-log-level=INFO", "-inspect-addr=127.0.0.1:0", new URL(target).host]
        : ["tunnel", "--no-autoupdate", "--protocol", protocol, "--url", target];
      const name = domestic ? "cpolar" : "cloudflared";
      child = spawn(executable, args, {
        windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
      });
      for (const stream of [child.stdout, child.stderr]) createInterface({ input: stream }).on("line", parse);
      child.once("error", (error) => fail(error.code === "ENOENT"
        ? `找不到 ${name}。请安装后重新打开游戏服务。`
        : `无法运行 ${name}，请检查安装后重试。`));
      child.once("close", () => fail(`${domestic ? "cpolar" : "Cloudflare"} 隧道连接中断，请检查网络及账号状态后重新创建房间。`, true));
    });
  });
}

module.exports = { openTunnel };
