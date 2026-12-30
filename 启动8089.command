#!/bin/zsh
# Run a second room server without changing the default launcher.
cd -- "${0:A:h}" || exit 1
export PORT=8089
exec /bin/zsh ./start.command
