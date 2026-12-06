#!/bin/bash
# Publish RiTa Lab to wikipi.
# The Pi isn't signed in to GitHub, so changes flow one way:
#   edit on the desktop -> git commit -> git push -> ./deploy.sh (makes the Pi `git pull` the public repo)
# Never edit files on the Pi: its clone only fast-forwards.
#
#   ./deploy.sh             pull on wikipi (refuses if you have uncommitted or unpushed work)
#   DRY_RUN=1 ./deploy.sh   show what the Pi would pull
set -euo pipefail
cd "$(dirname "$0")"

HOST="${RITA_HOST:-wikipi@wikipi.local}"
DEST="${RITA_DEST:-/srv/sites/rita-lab}"   # Caddy serves $DEST/site at rita.lab and wikipi.local/rita/
BRANCH=main
SSH=(ssh -o HostKeyAlias=192.168.1.65 "$HOST")

if [ -n "$(git status --porcelain)" ]; then
  echo "Uncommitted changes. Commit and push them first:" >&2
  git status --short >&2
  exit 1
fi
git fetch -q origin
if [ "$(git rev-parse HEAD)" != "$(git rev-parse "origin/$BRANCH")" ]; then
  echo "Your $BRANCH isn't the same as origin/$BRANCH. Push (or pull) first: $(git status -sb | head -1)" >&2
  exit 1
fi

if [ -n "${DRY_RUN:-}" ]; then
  "${SSH[@]}" "cd $DEST && git fetch -q origin && echo 'Commits the Pi would pull:' && git log --oneline HEAD..origin/$BRANCH && git diff --stat HEAD origin/$BRANCH"
  exit 0
fi

"${SSH[@]}" "cd $DEST && git pull -q --ff-only origin $BRANCH && echo \"wikipi is at \$(git log --oneline -1)\""
echo "Done. Reload the page (app files aren't cached; vendor/ is)."
