import { spawn, type ChildProcess } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { UsageRawSources } from "./usage";

const TIMEOUT_MS = 6000;
const NODE_BIN = join(homedir(), ".local/share/mise/installs/node/lts/bin/node");
const CODEX_BIN = join(homedir(), ".local/bin/codex");
const BOUNDLESS_SCRIPT = join(
  homedir(),
  ".agents/skills/boundless/scripts/boundless.mjs",
);

function spawnOptions() {
  return {
    shell: false,
    detached: process.platform !== "win32",
  };
}

function killProcessTree(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform !== "win32" && child.pid) {
    try {
      process.kill(-child.pid, "SIGKILL");
      return;
    } catch {
      child.kill("SIGKILL");
      return;
    }
  }
  child.kill("SIGKILL");
}

async function readClaude(): Promise<UsageRawSources["claude"]> {
  const dir = join(homedir(), ".cache/ccstatusline");
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error.code === "ENOENT" || error.code === "ENOTDIR")
    ) {
      return [];
    }
    throw error;
  }

  const files = names.filter((name) => /^usage-.*\.json$/.test(name));
  const entries = await Promise.all(
    files.map(async (name) => {
      const path = join(dir, name);
      try {
        const [info, contents] = await Promise.all([
          stat(path),
          readFile(path, "utf8"),
        ]);
        if (!info.isFile()) return undefined;
        return { path, mtimeMs: info.mtimeMs, contents };
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          (error.code === "ENOENT" || error.code === "ENOTDIR")
        ) {
          return undefined;
        }
        throw error;
      }
    }),
  );

  return entries.filter(
    (entry): entry is UsageRawSources["claude"][number] => entry !== undefined,
  );
}

function readCodex(): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      CODEX_BIN,
      ["app-server", "--listen", "stdio://"],
      { ...spawnOptions(), stdio: ["pipe", "pipe", "pipe"] },
    );
    let settled = false;
    let buffer = "";
    let stderr = "";

    const cleanup = () => {
      clearTimeout(timer);
      child.stdout.removeAllListeners();
      child.stderr.removeAllListeners();
      child.removeAllListeners();
      child.stdin.end();
      killProcessTree(child);
      if (child.pid && process.platform !== "win32") child.unref();
    };

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const succeed = (value: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const timer = setTimeout(() => {
      fail(new Error("codex app-server timed out"));
    }, TIMEOUT_MS);

    const send = (message: unknown) => {
      if (settled) return;
      child.stdin.write(`${JSON.stringify(message)}\n`);
    };

    child.on("error", (error) => fail(error));
    child.on("exit", (code, signal) => {
      if (!settled) {
        fail(
          new Error(
            `codex app-server exited (${code ?? signal ?? "unknown"})${stderr ? `: ${stderr.trim()}` : ""}`,
          ),
        );
      }
    });
    child.stdin.on("error", () => undefined);
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
        if (!line) continue;

        let message: {
          id?: number;
          result?: unknown;
          error?: { message?: string };
        };
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }

        if (message.id === 1) {
          if (message.error) {
            fail(
              new Error(
                `codex initialize failed: ${message.error.message ?? "unknown error"}`,
              ),
            );
            return;
          }
          send({ jsonrpc: "2.0", method: "initialized", params: {} });
          send({
            jsonrpc: "2.0",
            id: 2,
            method: "account/rateLimits/read",
            params: {},
          });
        } else if (message.id === 2) {
          if (message.error) {
            fail(
              new Error(
                `codex rate limits failed: ${message.error.message ?? "unknown error"}`,
              ),
            );
            return;
          }
          succeed(JSON.stringify(message.result));
        }
      }
    });

    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        clientInfo: {
          name: "ai-quota-clock",
          title: "AI Quota Clock",
          version: "1.0.0",
        },
      },
    });
  });
}

function readBoundless(): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(NODE_BIN, [BOUNDLESS_SCRIPT, "credits"], {
      ...spawnOptions(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let settled = false;
    let stdout = "";
    let stderr = "";

    const cleanup = () => {
      clearTimeout(timer);
      child.stdout.removeAllListeners();
      child.stderr.removeAllListeners();
      child.removeAllListeners();
      killProcessTree(child);
      if (child.pid && process.platform !== "win32") child.unref();
    };

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const succeed = (value: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const timer = setTimeout(() => {
      fail(new Error("boundless credits timed out"));
    }, TIMEOUT_MS);

    child.on("error", (error) => fail(error));
    child.on("close", (code, signal) => {
      if (settled) return;
      if (code === 0) {
        succeed(stdout);
      } else {
        fail(
          new Error(
            `boundless credits exited (${code ?? signal ?? "unknown"})${stderr ? `: ${stderr.trim()}` : ""}`,
          ),
        );
      }
    });
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
  });
}

export async function readSources(): Promise<UsageRawSources> {
  const [claude, codex, boundless] = await Promise.all([
    readClaude().catch(() => []),
    readCodex().catch(() => ""),
    readBoundless().catch(() => ""),
  ]);
  return { claude, codex, boundless };
}
