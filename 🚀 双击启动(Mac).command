#!/bin/bash
cd "$(dirname "$0")"
echo "==================================================="
echo "          🚀 简历专家 AI Agent 正在启动..."
echo "==================================================="
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js 环境，请先安装 Node.js 20 或更新版本：https://nodejs.org/en/download"
  read -r -p "按回车键退出..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "首次运行正在安装项目依赖，请稍候..."
  npm install || exit 1
fi

echo "正在启动本地服务，就绪后将自动为您打开浏览器..."
(
  for _ in $(seq 1 60); do
    if curl -s -o /dev/null http://127.0.0.1:3000; then
      open "http://localhost:3000"
      break
    fi
    sleep 0.8
  done
) &

npm run dev
