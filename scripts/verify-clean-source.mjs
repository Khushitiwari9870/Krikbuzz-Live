import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ignoreDirs = new Set(["node_modules", "dist", ".next", ".git", ".turbo", "coverage", "playwright-report", "test-results", "generated", "vercel-output"]);
const checkExts = [".ts", ".tsx", ".js", ".mjs", ".cjs", ".jsx", ".css", ".html", ".sql", ".prisma", ".yml", ".yaml", ".sh"];

const violations = [];

function scan(file) {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    const code = line.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
    if (/^\s*\/\//.test(code)) {
      violations.push({ file: relative(root, file), line: i + 1, excerpt: line.trim().slice(0, 120) });
    }
    if (/\/\*/.test(code)) {
      violations.push({ file: relative(root, file), line: i + 1, excerpt: line.trim().slice(0, 120) });
    }
    if (/<!--/.test(code)) {
      violations.push({ file: relative(root, file), line: i + 1, excerpt: line.trim().slice(0, 120) });
    }
    if (/^\s*#/.test(code) && !file.endsWith(".yml") && !file.endsWith(".yaml") && !file.endsWith(".sh")) {
      violations.push({ file: relative(root, file), line: i + 1, excerpt: line.trim().slice(0, 120) });
    }
  });
}

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (ignoreDirs.has(entry)) continue;
      walk(full);
      continue;
    }
    if (entry === "Dockerfile" || entry === "Dockerfile.worker" || entry === "Dockerfile.api") {
      scan(full);
      continue;
    }
    if (checkExts.some((ext) => entry.endsWith(ext))) scan(full);
  }
}

walk(join(root, "apps"));
walk(join(root, "packages"));
walk(join(root, "tests"));
walk(join(root, "scripts"));

writeFileSync(join(root, "comment-audit.json"), JSON.stringify(violations, null, 2));
if (violations.length > 0) {
  console.error(`comment-policy: ${violations.length} violation(s), see comment-audit.json`);
  process.exitCode = 1;
} else {
  console.log("comment-policy: clean");
}
