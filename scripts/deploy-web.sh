#!/usr/bin/env bash
# Builds the Expo web app and deploys it to the Cloudflare Worker "poststreak-app"
# (static assets, SPA routing: see wrangler.jsonc). See docs/DEPLOY_WEB.md.
set -euo pipefail
cd "$(dirname "$0")/.."

for v in EXPO_PUBLIC_API_URL EXPO_PUBLIC_SUPABASE_URL EXPO_PUBLIC_SUPABASE_ANON_KEY; do
  if [ -z "${!v:-}" ]; then
    echo "$v is not set (see docs/DEPLOY_WEB.md)" >&2
    exit 1
  fi
done

# The pre-launch lock (src/config/prelaunch.ts) is on unless EXPO_PUBLIC_PRELAUNCH=off, and when
# on it sends every visitor of app.poststreak.app to the waitlist. Make the choice explicit, so a
# deploy can't lock (or unlock) the live web app by accident.
case "${EXPO_PUBLIC_PRELAUNCH:-}" in
  off) echo "Pre-launch lock: OFF (the web app is open to everyone)" ;;
  on) echo "Pre-launch lock: ON (visitors go to the waitlist; the team opens it with ?team=1)" ;;
  *)
    echo "EXPO_PUBLIC_PRELAUNCH must be 'off' (web app open, as today) or 'on' (waitlist only). See docs/DEPLOY_WEB.md" >&2
    exit 1
    ;;
esac

rm -rf dist
npx expo export --platform web

# Only public values may be in the bundle
if grep -rqE "service_role|sb_secret_[A-Za-z0-9]|sk_(live|test)_" dist/_expo; then
  echo "A secret-looking value is in dist/. Not deploying." >&2
  exit 1
fi

npx wrangler@4 deploy
