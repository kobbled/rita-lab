#!/bin/bash
# Deploy site/ to wikipi, where Caddy serves it at http://rita.lab and http://wikipi.local/rita/.
#   ./deploy.sh          deploy
#   DRY_RUN=1 ./deploy.sh   show what would change
set -euo pipefail
cd "$(dirname "$0")"

HOST="${RITA_HOST:-wikipi@wikipi.local}"
DEST="${RITA_DEST:-/srv/sites/rita-playground/}"
SSH="ssh -o HostKeyAlias=192.168.1.65"

ARGS=(-rlptv --delete --chmod=D775,F664)
[ -n "${DRY_RUN:-}" ] && ARGS+=(-n)

rsync "${ARGS[@]}" -e "$SSH" site/ "$HOST:$DEST"
echo "Deployed to $HOST:$DEST $( [ -n "${DRY_RUN:-}" ] && echo '(dry run)')"
