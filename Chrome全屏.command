#!/bin/zsh
cd -- "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0])<22?1:0)'; then
  echo "请安装 Node.js 22 或更高版本。"
  read -r "?按回车退出…"
  exit 1
fi
port=${PORT:-8088}
url="http://127.0.0.1:$port"
rules=$(node --input-type=module -e "import {RULES_VERSION} from './public/version.js'; console.log(RULES_VERSION)") || exit 1
game_ready() {
  local running=$(curl --noproxy '*' --max-time 2 -fsI "$url/game.webmanifest" | awk 'tolower($1)=="x-rift-version:" {gsub(/\r/,"",$2); print $2}')
  [[ -n "$rules" && "$rules" == "$running" ]]
}
if ! game_ready; then
  PORT="$port" node server.js &
  host_pid=$!
  trap 'if kill -0 $host_pid 2>/dev/null; then kill -TERM $host_pid; fi' EXIT
  for attempt in {1..50}; do
    game_ready && break
    kill -0 $host_pid 2>/dev/null || break
    sleep .12
  done
  game_ready || { echo "游戏服务未能启动，请检查终端提示。"; read -r "?按回车退出…"; exit 1; }
fi
profile="$HOME/Library/Application Support/Rift Coast/Chrome"
echo "独立全屏启动，按 ⌘Q 退出游戏窗口。日常 Chrome 窗口将保留。"
chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
args=("--user-data-dir=$profile" --no-first-run --no-default-browser-check "--app=$url/?desktop=1" --kiosk)
if [[ -x "$chrome" ]]; then
  "$chrome" "${args[@]}" || open "$url/"
else
  open -na "Google Chrome" --args "${args[@]}" || open "$url/"
fi
if [[ -n "$host_pid" ]]; then
  echo "请在游戏期间保留此终端，按 Ctrl+C 关闭服务。"
  wait $host_pid
fi
