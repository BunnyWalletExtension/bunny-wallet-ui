import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
const dir = await mkdtemp(path.join(tmpdir(), "bunny-vault-tests-"));
try {
  for (const entry of [
    "tests/approval.test.ts",
    "tests/dapp.test.ts",
    "tests/dapp-transport.test.ts",
    "tests/content-bridge.test.ts",
    "tests/signing-client.test.ts",
    "tests/networks.test.ts",
    "tests/paymaster.test.ts",
    "tests/vault.test.ts",
    "tests/background.test.ts",
    "tests/managed.test.ts",
    "tests/asset-holdings.test.ts",
    "tests/swap.test.ts",
  ]) {
    const outfile = path.join(dir, path.basename(entry).replace(".ts", ".mjs"));
    await build({
      entryPoints: [entry],
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      outfile,
      banner: {
        js:
          "import { createRequire } from 'node:module'; const require=createRequire(" +
          JSON.stringify(
            pathToFileURL(path.join(process.cwd(), "package.json")).href
          ) +
          ");",
      },
    });
    await import(pathToFileURL(outfile).href);
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
