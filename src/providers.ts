import { execFile, spawn } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { isSourceEnabled, type QuotaPreferences, type UsageRawSources } from "./usage";

const TIMEOUT_MS = 6000;
const NODE_BIN = join(homedir(), ".local/share/mise/installs/node/lts/bin/node");
const CODEX_BIN = join(homedir(), ".local/bin/codex");
const BOUNDLESS_SCRIPT = join(
  homedir(),
  ".agents/skills/boundless/scripts/boundless.mjs",
);
const execFileAsync = promisify(execFile);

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
      { shell: false, stdio: ["pipe", "pipe", "ignore"] },
    );
    const lines = createInterface({
      input: child.stdout,
      crlfDelay: Infinity,
    });
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      lines.close();
      try {
        child.stdin.end();
      } catch {}
      child.kill("SIGKILL");
    };

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };

    const succeed = (value: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const timer = setTimeout(
      () => fail("codex app-server timed out"),
      TIMEOUT_MS,
    );

    const send = (message: unknown) => {
      if (settled) return;
      child.stdin.write(`${JSON.stringify(message)}\n`, (error) => {
        if (error) fail("codex app-server failed");
      });
    };

    child.on("error", () => fail("codex app-server failed"));
    child.on("exit", () => fail("codex app-server exited"));
    child.stdin.on("error", () => fail("codex app-server failed"));

    lines.on("line", (rawLine) => {
      if (settled) return;
      const line = rawLine.trim();
      if (!line) return;

      let message: {
        id?: number;
        result?: unknown;
        error?: unknown;
      };
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }

      if (message.id === 1) {
        if (message.error) {
          fail("codex initialize failed");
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
          fail("codex rate limits failed");
          return;
        }
        succeed(JSON.stringify(message.result));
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

async function readBoundless(): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      NODE_BIN,
      [BOUNDLESS_SCRIPT, "credits"],
      {
        encoding: "utf8",
        timeout: TIMEOUT_MS,
        killSignal: "SIGKILL",
        shell: false,
      },
    );
    return stdout;
  } catch {
    throw new Error("boundless credits failed");
  }
}

export type SourceReaders = {
  claude: () => Promise<UsageRawSources["claude"]>;
  codex: () => Promise<string>;
  boundless: () => Promise<string>;
};

const DEFAULT_READERS: SourceReaders = {
  claude: readClaude,
  codex: readCodex,
  boundless: readBoundless,
};

export async function readSources(
  preferences?: QuotaPreferences,
  readers: SourceReaders = DEFAULT_READERS,
): Promise<UsageRawSources> {
  const readClaudeSource = isSourceEnabled(preferences?.showClaude);
  const readCodexSource = isSourceEnabled(preferences?.showCodex);
  const readBoundlessSource = isSourceEnabled(preferences?.showBoundless);
  const [claude, codex, boundless] = await Promise.all([
    readClaudeSource ? readers.claude().catch(() => []) : [],
    readCodexSource ? readers.codex().catch(() => "") : "",
    readBoundlessSource ? readers.boundless().catch(() => "") : "",
  ]);
  return { claude, codex, boundless };
}
