/* eslint-disable @typescript-eslint/no-require-imports -- release smoke test uses CommonJS */
// Run against the actual buyer zip, not the source checkout.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const name = 'resume-expert-windows';
const out = path.join(root, 'out');
const archives = fs.existsSync(out) ? fs.readdirSync(out)
  .filter(file => /^简历专家-Windows-便携版-\d{8}T\d{6}Z\.zip$/.test(file))
  .sort().reverse() : [];
const archive = archives.length ? path.join(out, archives[0]) : path.join(out, '简历专家-Windows-便携版-<时间>.zip');
const quote = value => `'${value.replaceAll("'", "''")}'`;

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function waitForServer(url, child, output) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`生产服务提前退出：${output()}`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return;
    } catch { /* still starting */ }
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  throw new Error(`生产服务在 60 秒内未就绪：${output()}`);
}

async function main() {
  assert.ok(fs.existsSync(archive), `缺少买家压缩包：${archive}`);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-portable-smoke-'));
  let child;
  try {
    const command = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory(${quote(archive)}, ${quote(scratch)})`;
    const extract = spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command', command,
    ], { encoding: 'utf8', timeout: 120_000 });
    assert.equal(extract.status, 0, `解压失败：${extract.stderr || extract.stdout}`);
    const app = path.join(scratch, name);
    for (const file of ['server.js', '开始使用.bat', 'launcher.cjs', 'BUYER_GUIDE.md', 'scripts/document-worker.cjs', 'chi_sim.traineddata', '.next/static']) {
      assert.ok(fs.existsSync(path.join(app, file)), `交付物缺少 ${file}`);
    }
    for (const file of ['.env.local', 'package-lock.json', 'scripts/run-tests.cjs']) {
      assert.ok(!fs.existsSync(path.join(app, file)), `交付物不应包含 ${file}`);
    }
    const noNode = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', '开始使用.bat'], {
      cwd: app, input: '\n', encoding: 'utf8', timeout: 5_000,
      env: { ...process.env, PATH: path.join(process.env.SystemRoot || 'C:\\Windows', 'System32') },
    });
    assert.equal(noNode.status, 1, `缺少 Node.js 时启动脚本未给出失败结果：${noNode.stdout} ${noNode.stderr}`);
    assert.match(noNode.stdout, /nodejs\.org/, '缺少 Node.js 时未显示官网下载地址');
    const port = await freePort();
    let logs = '';
    child = spawn(process.execPath, ['server.js'], {
      cwd: app,
      env: { ...process.env, NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(port), LLM_API_KEY: '', ALLOW_SERVER_LLM_KEY: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    child.stdout.on('data', chunk => { logs = (logs + chunk.toString()).slice(-4_000); });
    child.stderr.on('data', chunk => { logs = (logs + chunk.toString()).slice(-4_000); });
    const base = `http://127.0.0.1:${port}`;
    await waitForServer(base, child, () => logs);
    const designer = await fetch(`${base}/designer`);
    assert.equal(designer.status, 200, `积木设计器不可用：${logs}`);
    const mockStatus = await fetch(`${base}/api/ai/status`);
    assert.ok(mockStatus.status < 500, `Mock 状态接口错误：${mockStatus.status}`);

    const form = new FormData();
    form.append('file', new Blob(['Portable parser works'], { type: 'text/plain' }), 'resume.txt');
    const parsed = await fetch(`${base}/api/parse-pdf`, { method: 'POST', body: form });
    if (parsed.status !== 200) throw new Error(`TXT 解析失败：${await parsed.text()}`);
    assert.match((await parsed.json()).text, /Portable parser works/);

    const pdf = new FormData();
    pdf.append('file', new Blob([fs.readFileSync(path.join(root, 'docs/evidence-resume.pdf'))], { type: 'application/pdf' }), 'resume.pdf');
    const pdfResponse = await fetch(`${base}/api/parse-pdf`, { method: 'POST', body: pdf });
    if (pdfResponse.status !== 200) throw new Error(`PDF 解析失败：${await pdfResponse.text()}`);
    assert.ok((await pdfResponse.json()).text.length > 20, 'PDF 提取文本过短');

    const { Document, Packer, Paragraph } = require('docx');
    const docx = new FormData();
    const document = new Document({ sections: [{ children: [new Paragraph('Portable DOCX parser works')] }] });
    docx.append('file', new Blob([await Packer.toBuffer(document)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), 'resume.docx');
    const docxResponse = await fetch(`${base}/api/parse-pdf`, { method: 'POST', body: docx });
    if (docxResponse.status !== 200) throw new Error(`DOCX 解析失败：${await docxResponse.text()}`);
    assert.match((await docxResponse.json()).text, /Portable DOCX parser works/);

    const image = new FormData();
    image.append('file', new Blob([fs.readFileSync(path.join(root, 'docs/images/settings.png'))], { type: 'image/png' }), 'settings.png');
    const ocrResponse = await fetch(`${base}/api/parse-resume-image`, { method: 'POST', body: image, signal: AbortSignal.timeout(60_000) });
    if (ocrResponse.status !== 200) throw new Error(`OCR 解析失败：${await ocrResponse.text()}`);
    const ocr = await ocrResponse.json();
    assert.equal(ocr.method, 'ocr');
    assert.ok(ocr.text.length > 2, 'OCR 提取文本过短');
    console.log('PASS: 解压、生产启动、首页、设计器、Mock、TXT/PDF/DOCX/OCR 解析及文件清单');
  } finally {
    if (child && child.exitCode === null) {
      child.kill();
      await new Promise(resolve => child.once('exit', resolve));
    }
    const resolved = path.resolve(scratch);
    assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('resume-portable-smoke-'));
    fs.rmSync(resolved, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
