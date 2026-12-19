#!/bin/sh
set -eu
mkdir -p dist/pilot/icons dist/migration
cp pilot/index.html pilot/app.js pilot/config.js pilot/manifest.webmanifest pilot/pwa.js pilot/sw.js pilot/offline.html dist/pilot/
cp pilot/icons/barraca-180.png pilot/icons/barraca-192.png pilot/icons/barraca-512.png dist/pilot/icons/
for name in diarias legacy business sync drive cloud-session google-auth sia-daily sia-outbox; do
  cp "migration/$name.js" dist/migration/
done
printf '/ /pilot/ 302\n' > dist/_redirects
