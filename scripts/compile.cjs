const fs = require("node:fs");
const path = require("node:path");
const solc = require("solc");

const root = path.resolve(__dirname, "..");
const sourceRoot = path.join(root, "src");

function collect(dir, prefix = "src") {
  const sources = {};
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const key = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) Object.assign(sources, collect(full, key));
    if (entry.isFile() && entry.name.endsWith(".sol")) {
      sources[key] = { content: fs.readFileSync(full, "utf8") };
    }
  }
  return sources;
}

function findImport(importPath) {
  const candidates = [
    path.join(root, importPath),
    path.join(root, "node_modules", importPath),
    path.join(sourceRoot, importPath)
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return { contents: fs.readFileSync(candidate, "utf8") };
  }
  return { error: `Import not found: ${importPath}` };
}

function compile() {
  const sources = collect(sourceRoot);
  const testContractRoot = path.join(root, "test", "contracts");
  if (fs.existsSync(testContractRoot)) {
    Object.assign(sources, collect(testContractRoot, "test/contracts"));
  }
  const input = {
    language: "Solidity",
    sources,
    settings: {
      viaIR: true,
      evmVersion: "shanghai",
      optimizer: { enabled: true, runs: 200 },
      outputSelection: {
        "*": {
          "*": [
            "abi",
            "evm.bytecode.object",
            "evm.deployedBytecode.object",
            "evm.deployedBytecode.immutableReferences"
          ]
        }
      }
    }
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImport }));
  const messages = output.errors || [];
  for (const item of messages) console.error(item.formattedMessage);
  if (messages.some((item) => item.severity === "error")) process.exitCode = 1;
  return output.contracts;
}

if (require.main === module) {
  const contracts = compile();
  if (!process.exitCode) {
    const count = Object.values(contracts).reduce((sum, file) => sum + Object.keys(file).length, 0);
    console.log(`Compiled ${count} contracts with solc ${solc.version()}.`);
  }
}

module.exports = { compile };
