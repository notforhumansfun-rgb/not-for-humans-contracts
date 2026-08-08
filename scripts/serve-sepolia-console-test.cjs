const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const ganache = require("ganache");

const port = 8049;
const projectRoot = path.resolve(__dirname, "../../..");
const siteRoot = path.resolve(__dirname, "../../../03-PRODUCTION/site");
const consoleRoot = path.resolve(__dirname, "../../../03-PRODUCTION/local-sepolia-console");
const solidityRoot = path.resolve(__dirname, "..");
const developmentMode = process.argv.includes("--development");

function git(args, options = {}) {
  return execFileSync("git", ["-C", projectRoot, ...args], { encoding: "utf8", ...options });
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function walkFiles(root) {
  const files = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".DS_Store") continue;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function developmentBundleSha256() {
  const roots = [consoleRoot, path.join(solidityRoot, "src")];
  const extras = [
    path.join(solidityRoot, "scripts", "export-browser-artifacts.cjs"),
    path.join(projectRoot, "04-SMART-CONTRACT", "artifacts", "onchain-art", "renderer-deployment-plan.json")
  ];
  const files = [...roots.flatMap(walkFiles), ...extras].sort();
  const hash = crypto.createHash("sha256");
  for (const file of files) {
    hash.update(path.relative(projectRoot, file));
    hash.update("\0");
    hash.update(fs.readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}

function verifyDevelopmentBundle() {
  return Object.freeze({
    candidateCommit: git(["rev-parse", "HEAD"]).trim().toLowerCase(),
    releaseManifestSha256: developmentBundleSha256(),
    bindingMode: "development-bundle-not-release-candidate",
    warning: "Uncommitted Sepolia rehearsal bundle pinned by content hash. Not audit evidence, public deployment authorization, or mainnet authority."
  });
}

function verifyAuditCandidate() {
  if (git(["status", "--porcelain=v1", "--untracked-files=all"]).trim()) {
    throw new Error("Audit candidate worktree must be clean before serving the rehearsal console.");
  }
  const commit = git(["rev-parse", "HEAD"]).trim().toLowerCase();
  const tags = git(["tag", "--points-at", "HEAD"]).trim().split(/\r?\n/)
    .filter((tag) => /^v\d+\.\d+\.\d+-sepolia-rc\.\d+$/.test(tag));
  if (tags.length !== 1 || git(["cat-file", "-t", `refs/tags/${tags[0]}`]).trim() !== "tag") {
    throw new Error("Audit candidate HEAD must have exactly one annotated Sepolia RC tag.");
  }
  const recordPath = "05-LAUNCH/audit-packet/release-candidate.json";
  const manifestPath = "05-LAUNCH/audit-packet/release-candidate.sha256";
  const record = JSON.parse(git(["show", `HEAD:${recordPath}`]));
  const manifest = git(["show", `HEAD:${manifestPath}`]);
  if (record.status !== "audit-candidate-not-mainnet-authorized"
      || record.publicDeploymentAuthorization?.authorized !== false
      || record.publicDeploymentAuthorization?.tag !== tags[0]
      || record.manifest !== manifestPath
      || record.manifestSha256 !== sha256(manifest)) {
    throw new Error("Committed audit candidate metadata, tag, or manifest digest is invalid.");
  }
  const lines = manifest.split(/\r?\n/).filter((line) => line && !line.startsWith("#"));
  if (lines.length !== record.fileCount) throw new Error("Audit candidate file count is invalid.");
  for (const line of lines) {
    const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
    if (!match || path.isAbsolute(match[2]) || match[2].split("/").includes("..")) {
      throw new Error("Audit candidate contains an unsafe manifest entry.");
    }
    const blob = execFileSync("git", ["-C", projectRoot, "show", `HEAD:${match[2]}`], { maxBuffer: 1024 * 1024 * 200 });
    if (sha256(blob) !== match[1]) throw new Error(`Audit candidate blob mismatch: ${match[2]}`);
  }
  return Object.freeze({ candidateCommit: commit, releaseManifestSha256: record.manifestSha256 });
}

const verifiedRelease = developmentMode ? verifyDevelopmentBundle() : verifyAuditCandidate();
const pinnedConsoleUrl = `http://127.0.0.1:${port}/console/?candidateCommit=${verifiedRelease.candidateCommit}&releaseManifestSha256=${verifiedRelease.releaseManifestSha256}`;

function candidateWorkspaceStillMatches() {
  if (developmentMode) {
    return git(["rev-parse", "HEAD"]).trim().toLowerCase() === verifiedRelease.candidateCommit
      && developmentBundleSha256() === verifiedRelease.releaseManifestSha256;
  }
  return git(["rev-parse", "HEAD"]).trim().toLowerCase() === verifiedRelease.candidateCommit
    && git(["status", "--porcelain=v1", "--untracked-files=all"]).trim() === "";
}
const chain = ganache.provider({
  logging: { quiet: true },
  wallet: {
    mnemonic: "test test test test test test test test test test test junk",
    totalAccounts: 5,
    defaultBalance: 100
  },
  chain: { chainId: 11155111, hardfork: "shanghai" }
});

const mime = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

const server = http.createServer(async (request, response) => {
  if (!candidateWorkspaceStillMatches()) {
    response.writeHead(409, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
    response.end("Release candidate changed after server startup. Stop, verify a new clean annotated RC, and restart.");
    return;
  }
  if (request.method === "GET" && new URL(request.url, `http://${request.headers.host}`).pathname === "/console/__release-candidate.json") {
    response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify(verifiedRelease));
    return;
  }
  if (request.method === "POST" && request.url === "/__rpc") {
    let payload;
    try {
      payload = JSON.parse(await readBody(request));
      // MetaMask accepts the EIP-712 payload as a JSON string, while Ganache's
      // in-process signer expects the same payload as an object. Normalize only
      // inside this local test bridge so the production browser code continues
      // to exercise MetaMask's real eth_signTypedData_v4 request shape.
      if (payload.method === "eth_signTypedData_v4" && typeof payload.params?.[1] === "string") {
        payload.params[1] = JSON.parse(payload.params[1]);
      }
      const result = await chain.request({ method: payload.method, params: payload.params || [] });
      response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id, result }));
    } catch (error) {
      response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify({
        jsonrpc: "2.0",
        id: payload?.id ?? null,
        error: { code: error.code || -32603, message: error.message || "RPC error", data: error.data }
      }));
    }
    return;
  }

  const requestPath = new URL(request.url, `http://${request.headers.host}`).pathname;
  const isConsoleRoute = requestPath === "/console" || requestPath.startsWith("/console/");
  const root = isConsoleRoute ? consoleRoot : siteRoot;
  const routedPath = isConsoleRoute ? requestPath.replace(/^\/console\/?/, "") : requestPath.replace(/^\//, "");
  const relative = routedPath === "" ? "index.html" : routedPath;
  const candidate = path.resolve(root, relative.endsWith("/") ? `${relative}index.html` : relative);
  if (!candidate.startsWith(`${root}${path.sep}`) || !fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }
  response.writeHead(200, {
    "content-type": mime[path.extname(candidate)] || "application/octet-stream",
    "cache-control": "no-store"
  });
  fs.createReadStream(candidate).pipe(response);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Public landing preview: http://127.0.0.1:${port}/`);
  console.log(`Full Sepolia preview: http://127.0.0.1:${port}/sepolia/`);
  console.log(`Local-only deployment console: ${pinnedConsoleUrl}`);
  if (developmentMode) console.log(verifiedRelease.warning);
});

async function shutdown() {
  server.close();
  if (typeof chain.disconnect === "function") await chain.disconnect();
}

process.on("SIGINT", async () => {
  await shutdown();
  process.exit(0);
});
process.on("SIGTERM", async () => {
  await shutdown();
  process.exit(0);
});
