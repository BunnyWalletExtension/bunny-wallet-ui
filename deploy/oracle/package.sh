#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
mkdir -p "$root/scripts" "$root/lib" output
cp scripts/poly-oracle.mjs scripts/delegated-keeper.mjs "$root/scripts/"
for file in bunny-pool-server lending oracle-limit oracle-markets oracle-status paper-margin pm-trader-server poly-fill poly-risk poly-vault polymarket pool-balances smart-wallet-server smart-wallet vault-apr vault-income vault-health; do
  cp "lib/$file.ts" "$root/lib/"
done
for file in package.json package-lock.json devnet.env bunny-mark.service bunny-oracle.service live.conf.example README.md; do
  cp "deploy/oracle/$file" "$root/"
done
COPYFILE_DISABLE=1 tar -czf output/bunny-oracle-linux.tar.gz -C "$root" .
