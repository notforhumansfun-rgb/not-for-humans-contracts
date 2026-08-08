#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const productionExcluded = ["ganache", "solc"];
for (const name of productionExcluded) {
  if (pkg.dependencies?.[name]) throw new Error(`${name} must not be a production dependency.`);
}
if (!pkg.devDependencies?.solc) throw new Error("solc must remain explicitly isolated as a development-only dependency.");
if (pkg.devDependencies?.ganache) throw new Error("ganache is unused and must remain absent from the release package.");

for (const [alias, specifier] of Object.entries(pkg.dependencies || {})) {
  for (const excluded of productionExcluded) {
    if (String(specifier).startsWith(`npm:${excluded}@`)) {
      throw new Error(`${alias} aliases prohibited production package ${excluded}.`);
    }
  }
}

const installedPaths = execFileSync("npm", ["ls", "--omit=dev", "--all", "--parseable"], {
  cwd: root,
  encoding: "utf8"
}).split(/\r?\n/).filter(Boolean);
for (const installedPath of installedPaths) {
  const manifestPath = path.join(installedPath, "package.json");
  if (!fs.existsSync(manifestPath)) continue;
  const installedPackage = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (productionExcluded.includes(installedPackage.name)) {
    throw new Error(`${installedPackage.name} entered the production dependency tree at ${installedPath}.`);
  }
}
console.log("Release dependency boundary passed: solc is development-only, ganache is absent, and neither enters the production tree.");
