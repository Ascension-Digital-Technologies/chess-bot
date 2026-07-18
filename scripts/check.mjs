import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = [
  "content-script.js",
  "visual-board.js",
  "humanize.js",
  "match-modes.js",
  "skill-levels.js",
  "page-bridge.js",
  "popup.js",
  "engine-bundle.js",
  ...[
    "attacks.js", "constants.js", "evaluate.js", "hash.js", "move.js",
    "movegen.js", "perft.js", "position.js", "runtime.js", "search.js",
    "transposition.js", "uci.js"
  ].map((name) => `engine/${name}`)
];

JSON.parse(readFileSync("manifest.json", "utf8"));

for (const file of files) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}

console.log(`Validated manifest.json and ${files.length} JavaScript files.`);
