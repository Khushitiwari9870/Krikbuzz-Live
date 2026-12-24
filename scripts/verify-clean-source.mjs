import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ignoreDirs = new Set(["node_modules", "dist", ".next", ".git", ".turbo", "coverage", "playwright-report", "test-results", "generated", "vercel-output"]);
const generatedFiles = new Set(["next-env.d.ts", "verify-clean-source.mjs"]);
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
    if (/^\s*#/.test(code)) {
      violations.push({ file: relative(root, file), line: i + 1, excerpt: line.trim().slice(0, 120) });
    }
  });
}

function walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (ignoreDirs.has(entry)) continue;
      walk(full);
      continue;
    }
    if (generatedFiles.has(entry)) continue;
    if (entry.startsWith("Dockerfile")) {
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
walk(join(root, ".github"));
walk(join(root, "packages", "database", "prisma", "migrations"));

writeFileSync(join(root, "comment-audit.json"), JSON.stringify(violations, null, 2));
if (violations.length > 0) {
  console.error(`comment-policy: ${violations.length} violation(s), see comment-audit.json`);
  process.exitCode = 1;
} else {
  console.log("comment-policy: clean");
}
