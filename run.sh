#!/bin/bash
# 小说阅读器 - 自动编译并运行
cd "$(dirname "$0")"

echo "🔨 正在编译..."
npm run build
if [ $? -ne 0 ]; then
  echo "❌ 编译失败"
  exit 1
fi

echo "🚀 启动应用..."
npx electron .
