import { promises as fs } from "fs";
import path from "path";
import JSZip from "jszip";

const NIT_AGENT_URL = process.env.NIT_AGENT_URL ?? "http://localhost:8080";

const IGNORED_ZIP_PARTS = new Set([
  ".git",
  ".idea",
  ".vscode",
  ".venv",
  "venv",
  "env",
  "node_modules",
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  "target",
  "build",
  "dist",
  ".next",
  ".gradle",
  "coverage"
]);

async function addDirToZip(zip: JSZip, dirPath: string, zipBasePath: string): Promise<void> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_ZIP_PARTS.has(entry.name)) continue;
    const fullPath = path.join(dirPath, entry.name);
    const zipPath = `${zipBasePath}/${entry.name}`;
    if (entry.isDirectory()) {
      await addDirToZip(zip, fullPath, zipPath);
    } else if (entry.isFile()) {
      const content = await fs.readFile(fullPath);
      zip.file(zipPath, content);
    }
  }
}

async function zipDirectory(dirPath: string): Promise<Uint8Array> {
  const stat = await fs.stat(dirPath);
  if (!stat.isDirectory()) {
    throw new Error(`${dirPath} is not a directory`);
  }
  const zip = new JSZip();
  const baseName = path.basename(dirPath);
  await addDirToZip(zip, dirPath, baseName);
  return zip.generateAsync({ type: "uint8array" });
}

async function readSseStream(res: Response): Promise<string> {
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    throw new Error(`nit-agent request failed with status ${res.status}${text ? `: ${text}` : ""}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return result;
      result += data;
    }
  }

  return result;
}

export async function reviewLocalPath(dirPath: string, modelMode: "thinking" | "fast" = "thinking"): Promise<string> {
  const zipBytes = await zipDirectory(dirPath);
  const arrayBuffer = zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength) as ArrayBuffer;
  const form = new FormData();
  form.append("zip", new Blob([arrayBuffer]), `${path.basename(dirPath)}.zip`);

  const res = await fetch(`${NIT_AGENT_URL}/review?modelMode=${encodeURIComponent(modelMode)}`, {
    method: "POST",
    headers: {
      "Accept": "text/event-stream"
    },
    body: form
  });

  return readSseStream(res);
}

export async function reviewGithubUrl(url: string, token?: string): Promise<string> {
  const res = await fetch(`${NIT_AGENT_URL}/review/github`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "text/event-stream"
    },
    body: JSON.stringify({ url, token: token ?? null })
  });

  return readSseStream(res);
}