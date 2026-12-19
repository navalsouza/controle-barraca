#!/bin/sh
set -eu
mkdir -p dist/pilot dist/migration
cp pilot/index.html pilot/app.js pilot/config.js dist/pilot/
for name in diarias legacy business sync drive cloud-session google-auth sia-daily; do
  cp "migration/$name.js" dist/migration/
done
printf '/ /pilot/ 302\n' > dist/_redirects
