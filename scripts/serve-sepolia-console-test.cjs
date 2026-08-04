const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const ganache = require("ganache");

const port = 8049;
const projectRoot = path.resolve(__dirname, "../../..");
const siteRoot = path.resolve(__dirname, "../../../03-PRODUCTION/site");
const consoleRoot = path.resolve(__dirname, "../../../03-PRODUCTION/local-sepolia-console");
execFileSync("zsh", [path.join(projectRoot, "05-LAUNCH/audit-packet/verify-release-deploy-state.zsh"), projectRoot], {
  cwd: projectRoot,
  stdio: "inherit"
});
const releaseRecord = JSON.parse(fs.readFileSync(path.join(projectRoot, "05-LAUNCH/audit-packet/release-candidate.json"), "utf8"));
const verifiedRelease = Object.freeze({
  candidateCommit: execFileSync("git", ["-C", projectRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim().toLowerCase(),
  releaseManifestSha256: String(releaseRecord.manifestSha256 || "").toLowerCase()
});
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
  console.log(`Local-only deployment console: http://127.0.0.1:${port}/console/`);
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
