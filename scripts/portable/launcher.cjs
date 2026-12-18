/* eslint-disable @typescript-eslint/no-require-imports -- Windows Node launcher uses CommonJS */
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const appRoot = __dirname;
const port = 3000;
const url = `http://127.0.0.1:${port}`;

function portIsOccupied() {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => { socket.destroy(); resolve(false); });
    socket.setTimeout(1_500, () => { socket.destroy(); resolve(true); });
  });
}

async function waitUntilReady(server) {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('服务未能启动，请查看上方错误信息。');
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_500) });
      if (response.ok) return;
    } catch { /* still starting */ }
    await new Promise(resolve => setTimeout(resolve, 350));
  }
  throw new Error('等待服务启动超时。请关闭占用 3000 端口的软件后重试。');
}

async function main() {
  const major = Number(process.versions.node.split('.')[0]);
  if (process.platform !== 'win32' || major < 20) {
    throw new Error('此便携版需要 Windows 和 Node.js 20 或更新版本。安装地址：https://nodejs.org/en/download');
  }
  if (await portIsOccupied()) {
    throw new Error('本机 3000 端口已被占用。请先关闭另一个简历专家或占用该端口的软件。');
  }

  console.log('正在启动简历专家，请稍候…');
  const server = spawn(process.execPath, [path.join(appRoot, 'server.js')], {
    cwd: appRoot,
    env: {
      ...process.env,
      NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(port),
      LLM_API_KEY: '', ALLOW_SERVER_LLM_KEY: 'false', SERVER_LLM_ACCESS_TOKENS: '', USE_MOCK_AI: 'false',
    },
    stdio: 'inherit',
  });
  const stop = () => { if (server.exitCode === null) server.kill(); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    await waitUntilReady(server);
    console.log(`浏览器打开 ${url}；关闭此窗口将停止简历专家。`);
    const browser = spawn('cmd.exe', ['/d', '/s', '/c', `start "" "${url}"`], {
      stdio: 'ignore', windowsHide: true, detached: true,
    });
    browser.unref();
    const code = await new Promise(resolve => server.once('exit', resolve));
    if (code && code !== 0) process.exitCode = code;
  } catch (error) {
    stop();
    throw error;
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
