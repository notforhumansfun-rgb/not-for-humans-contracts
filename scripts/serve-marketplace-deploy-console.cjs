const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const port = 8050;
const consoleRoot = path.resolve(__dirname, "../../../03-PRODUCTION/local-marketplace-deploy-console");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  let relPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const filePath = path.join(consoleRoot, relPath);
  if (!filePath.startsWith(consoleRoot)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404).end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`One-time marketplace deploy console: http://127.0.0.1:${port}/`);
  console.log("Deploys NFHMarketplace bound to the new NFHToken (0x7249Ba4DB1a8E88f3C972e88A0911D5eccAd5B9a) via your connected wallet. Wallet popup only, no keys or scripts.");
});
