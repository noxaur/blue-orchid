/**
 * Checks the docs agents rely on: every page in docs/ is linked from docs/README.md, every relative link in
 * docs/, AGENTS.md files and skills points at a file that exists, and docs/features.md names every chat command,
 * job, API query and web route.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { root, walk } from "./files.ts";

const markdown = walk().filter(
  (path) =>
    path.endsWith(".md") && (path.includes("/docs/") || path.endsWith("AGENTS.md") || path.includes("/.claude/")),
);

const problems: Array<string> = [];

for (const file of markdown) {
  for (const [, target = ""] of readFileSync(file, "utf8").matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (/^[a-z]+:/i.test(target)) {
      continue;
    }
    if (!existsSync(join(dirname(file), target))) {
      problems.push(
        `${relative(root, file)} links to ${target}, which does not exist. Fix the path or remove the link.`,
      );
    }
  }
}

const index = readFileSync(join(root, "docs/README.md"), "utf8");
for (const page of markdown.filter((path) => path.includes("/docs/") && !path.endsWith("docs/README.md"))) {
  const link = relative(join(root, "docs"), page);
  if (!index.includes(`(${link})`)) {
    problems.push(`docs/${link} is not linked from docs/README.md. Add a line for it there, so agents can find it.`);
  }
}

const featureMap = readFileSync(join(root, "docs/features.md"), "utf8");
const names = (dir: string) =>
  readdirSync(join(root, dir))
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts") && file !== "index.ts")
    .map((file) => file.slice(0, -".ts".length));
const queryFields = (
  readFileSync(join(root, "packages/graphql/src/schema.ts"), "utf8").split("builder.queryType(")[1] ?? ""
).matchAll(/^ {4}(\w+): t\./gm);
const surfaces = [
  ...names("packages/core/src/chat/commands").map((name) => ({ name: `/${name}`, where: "the Discord bot" })),
  ...names("apps/tracker/crons").map((name) => ({ name, where: "Jobs" })),
  ...[...queryFields].map(([, name = ""]) => ({ name, where: "API" })),
  ...[...readFileSync(join(root, "packages/web/src/router.tsx"), "utf8").matchAll(/path: "([^"]+)"/g)].map(
    ([, name = ""]) => ({ name, where: "Website" }),
  ),
];
for (const { name, where } of surfaces.filter((surface) => !featureMap.includes(`\`${surface.name}\``))) {
  problems.push(
    `docs/features.md does not name \`${name}\`. Add it under ${where}: what a person does with it, and how to check it works.`,
  );
}

if (problems.length > 0) {
  process.stderr.write(`${problems.join("\n")}\n`);
  process.exitCode = 1;
}
