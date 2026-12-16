// Start Next only after the local Granite worker has bound its ephemeral loopback port.
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { stories } from "../lib/discover.ts";

// The local matcher and the Next API read the same atomic RSS snapshot.
process.env.DISCOVER_NEWS_FILE = resolve("output/discover-news.json");
const dir = "research/similarity-search";
const matcher = spawn(`${dir}/.venv/bin/python`, ["-B", `${dir}/discover_service.py`], {
  env: { ...process.env, HF_HUB_OFFLINE: "1", OMP_NUM_THREADS: "1", VECLIB_MAXIMUM_THREADS: "1" },
  stdio: ["pipe", "pipe", "inherit"],
});
matcher.stdin.end(JSON.stringify(Object.fromEntries(stories.map(({ post }) => [post.id, post.text]))));
let next;
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  next?.kill("SIGTERM");
  matcher.kill("SIGTERM");
  process.exitCode = code;
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));
matcher.on("error", error => {
  console.error("Could not start the local matcher. See research/similarity-search/README.md", error.message);
  stop(1);
});
matcher.on("exit", () => stop(1));
createInterface({ input: matcher.stdout }).once("line", port => {
  if (stopping || !/^\d{4,5}$/.test(port)) return stop(1);
  console.log("Discover matching ready on loopback", port);
  next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)], {
    stdio: "inherit", env: { ...process.env, DISCOVER_SIMILARITY_PORT: port },
  });
  next.on("exit", code => stop(code ?? 0));
});
