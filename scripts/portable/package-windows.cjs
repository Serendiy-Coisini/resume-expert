/* eslint-disable @typescript-eslint/no-require-imports -- Windows packaging script uses CommonJS */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const out = path.join(root, 'out');
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const archive = path.join(out, `简历专家-Windows-便携版-${stamp}.zip`);
// Node 24 on Windows can exit while recursively copying into a Unicode path.
const folderName = 'resume-expert-windows';
const quote = value => `'${value.replaceAll("'", "''")}'`;

function copyFile(source, destination) {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
}

// The parser is forked at runtime, so tracing cannot always see its require() calls.
function copyWorkerDependencies(app) {
  const copied = new Set();
  const findPackage = (name, from) => {
    let directory = from;
    while (directory.startsWith(root)) {
      const candidate = path.join(directory, 'node_modules', name, 'package.json');
      if (fs.existsSync(candidate)) return path.dirname(candidate);
      const parent = path.dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
    throw new Error(`文档解析依赖缺失：${name}`);
  };
  const include = (name, from) => {
    const directory = findPackage(name, from);
    if (copied.has(directory)) return;
    copied.add(directory);
    const relative = path.relative(root, directory);
    if (!relative.startsWith(`node_modules${path.sep}`)) throw new Error(`依赖路径超出项目：${name}`);
    fs.cpSync(directory, path.join(app, relative), { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
    for (const dependency of Object.keys(manifest.dependencies || {})) include(dependency, directory);
  };
  for (const name of ['pdf-parse', 'mammoth', 'tesseract.js', 'tesseract.js-core']) include(name, root);
}

function secretValues() {
  const values = [];
  const envFile = path.join(root, '.env.local');
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)$/);
      if (!match || !/(?:KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL)/i.test(match[1])) continue;
      const value = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
      if (value.length >= 12 && !/replace|your-key|example/i.test(value)) values.push(value);
    }
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(?:LLM_API_KEY|NEXTAUTH_SECRET|DATABASE_URL|SERVER_LLM_ACCESS_TOKENS)$/.test(key) && value && value.length >= 12) values.push(value);
  }
  return [...new Set(values)];
}

function verifyNoSecrets(directory) {
  const secrets = secretValues().map(value => Buffer.from(value));
  const visit = current => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const file = path.join(current, entry.name);
      if (entry.name.startsWith('.env')) throw new Error('交付物包含环境配置文件，已停止打包。');
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile() && /\.(?:js|json|html|css|txt|md|map)$/i.test(entry.name)) {
        const data = fs.readFileSync(file);
        if (secrets.some(secret => data.includes(secret))) throw new Error('交付物包含本机密钥或数据库凭据，已停止打包。');
      }
    }
  };
  visit(directory);
}

function main() {
  if (process.platform !== 'win32') throw new Error('Windows 便携包必须在 Windows 上构建。');
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('构建需要 Node.js 20 或更新版本。');
  fs.mkdirSync(out, { recursive: true });

  console.log('正在构建生产版…');
  const next = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
  const built = spawnSync(process.execPath, [next, 'build'], {
    cwd: root, stdio: 'inherit', env: { ...process.env, PORTABLE_BUILD: '1', ALLOW_SERVER_LLM_KEY: 'false', LLM_API_KEY: '' },
  });
  if (built.error) throw built.error;
  if (built.status !== 0) throw new Error(`生产构建失败，退出码 ${built.status}。`);

  const standalone = path.join(root, '.next', 'standalone');
  if (!fs.existsSync(path.join(standalone, 'server.js'))) throw new Error('缺少 standalone/server.js。');
  const stage = fs.mkdtempSync(path.join(out, 'portable-stage-'));
  try {
    const app = path.join(stage, folderName);
    fs.cpSync(standalone, app, { recursive: true, filter: source => !path.basename(source).startsWith('.env') });
    copyWorkerDependencies(app);
    fs.cpSync(path.join(root, '.next', 'static'), path.join(app, '.next', 'static'), { recursive: true });
    fs.cpSync(path.join(root, 'public'), path.join(app, 'public'), {
      recursive: true, filter: source => !source.endsWith('.map'),
    });
    copyFile(path.join(root, 'scripts', 'document-worker.cjs'), path.join(app, 'scripts', 'document-worker.cjs'));
    copyFile(path.join(root, 'chi_sim.traineddata'), path.join(app, 'chi_sim.traineddata'));
    for (const file of ['launcher.cjs', '开始使用.bat']) copyFile(path.join(__dirname, file), path.join(app, file));
    copyFile(path.join(root, 'BUYER_GUIDE.md'), path.join(app, 'BUYER_GUIDE.md'));
    verifyNoSecrets(app);

    const command = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory(${quote(stage)}, ${quote(archive)}, [IO.Compression.CompressionLevel]::Optimal, $false)`;
    const zip = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
      cwd: root, encoding: 'utf8', timeout: 180_000,
    });
    if (zip.error) throw zip.error;
    if (zip.status !== 0) throw new Error(`压缩失败：${zip.stderr || zip.stdout}`);
    console.log(`买家压缩包：${archive}`);
    console.log(`大小：${(fs.statSync(archive).size / 1024 / 1024).toFixed(1)} MB`);
  } finally {
    const resolved = path.resolve(stage);
    if (!resolved.startsWith(path.resolve(out) + path.sep) || !path.basename(resolved).startsWith('portable-stage-')) {
      throw new Error('临时目录超出预期范围，拒绝清理。');
    }
    fs.rmSync(resolved, { recursive: true, force: true });
  }
}

try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
