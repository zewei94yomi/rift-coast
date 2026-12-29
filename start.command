#!/bin/zsh
cd -- "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 22 ? 1 : 0)'; then
  echo "请安装 Node.js 22 或更高版本，再重新启动游戏。"
  echo "https://nodejs.org/"
  read -r "?按回车退出…"
  exit 1
fi
node server.js --open || read -r "?按回车退出…"
