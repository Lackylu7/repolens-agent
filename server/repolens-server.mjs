import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeRepository, createDemoAnalysis } from "./analyzer.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");
const port = Number(process.env.REPOLENS_PORT ?? process.env.PORT ?? 3207);

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

  if (url.pathname === "/api/health") {
    return sendJson(response, {
      ok: true,
      cwd: root,
      demoPath: root,
      node: process.version,
      platform: process.platform,
      maxFiles: Number(process.env.REPOLENS_MAX_FILES ?? 5000)
    });
  }

  if (url.pathname === "/api/analyze" && request.method === "POST") {
    try {
      const body = await readJson(request);
      const targetPath = String(body.path ?? "").trim();
      if (!targetPath || targetPath === "demo") return sendJson(response, createDemoAnalysis());
      const analysis = await analyzeRepository(targetPath, {
        profile: body.profile,
        maxFiles: Number(process.env.REPOLENS_MAX_FILES ?? 5000)
      });
      return sendJson(response, analysis);
    } catch (error) {
      return sendJson(
        response,
        {
          error: error instanceof Error ? error.message : "分析失败。"
        },
        error.statusCode ?? 500
      );
    }
  }

  return serveStatic(url.pathname, response);
});

server.listen(port, () => {
  console.log(`RepoLens Agent running at http://127.0.0.1:${port}`);
});

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sendJson(response, body, status = 200) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(body));
}

async function serveStatic(pathname, response) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const candidate = path.normalize(path.join(dist, safePath));
  const fallback = path.join(dist, "index.html");

  if (!candidate.startsWith(dist)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  const filePath = (await existsFile(candidate)) ? candidate : fallback;
  if (!(await existsFile(filePath))) {
    response.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("请先运行 npm run build，再启动 RepoLens 本地服务。");
    return;
  }

  response.writeHead(200, { "Content-Type": contentType(filePath) });
  response.end(await readFile(filePath));
}

async function existsFile(filePath) {
  return stat(filePath)
    .then((item) => item.isFile())
    .catch(() => false);
}

function contentType(filePath) {
  const ext = path.extname(filePath);
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  return "application/octet-stream";
}
