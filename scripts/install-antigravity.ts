/** Build from canonical sources, validate with the receiving host, then install.
 * The same command updates an existing installation through Antigravity's CLI. */
import { execFileSync, spawnSync } from "node:child_process";
import { access, readFile, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseBuildConfig } from "./build-config.ts";
import { outputPathForTarget } from "./target-output.ts";

const ROOT = resolve(import.meta.dirname, "..");

export function installOptions(args: string[]) {
  let config = "config.antigravity.example.json";
  let agy: string | undefined;
  let dryRun = false;
  for (let i = 0; i < args.length; i++) {
    const option = args[i];
    if (option === "--") continue;
    if (option === "--dry-run") { dryRun = true; continue; }
    if (option !== "--config" && option !== "--agy") throw new Error(`Unknown option: ${option}`);
    const value = args[++i];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${option}`);
    if (option === "--config") config = value;
    else agy = value;
  }
  return { config, agy, dryRun };
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function isRetryableWindowsInstallError(error: unknown): boolean {
  const stderrVal =
    typeof error === "object" && error !== null && "stderr" in error
      ? (error as { stderr?: unknown }).stderr
      : undefined;
  const stderrText =
    typeof stderrVal === "string"
      ? stderrVal
      : Buffer.isBuffer(stderrVal)
        ? stderrVal.toString("utf8")
        : "";
  const msg = error instanceof Error ? `${error.message} ${stderrText}` : String(error);
  return /EACCES|EPERM|EBUSY|Access is denied|being used by another process/i.test(msg);
}

export function runWithCapturedStderr(command: string, args: string[]): void {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["inherit", "inherit", "pipe"],
  });
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const code = result.status !== null ? String(result.status) : (result.signal ?? "unknown");
    const error = new Error(
      `Command failed (${code}): ${command} ${args.join(" ")}`,
    ) as Error & { status?: number | null; stderr?: string };
    error.status = result.status;
    error.stderr = result.stderr;
    throw error;
  }
}

/** A rejected package must never reach the install step. */
export function installValidatedPackage(
  agy: string, output: string, dryRun: boolean,
  run: (command: string, args: string[]) => void = runWithCapturedStderr,
  options?: { platform?: NodeJS.Platform; sleep?: (ms: number) => void },
): void {
  run(agy, ["plugin", "validate", "--strict", output]);
  if (dryRun) return;
  const platform = options?.platform ?? process.platform;
  const sleep = options?.sleep ?? sleepSync;
  const maxAttempts = platform === "win32" ? 4 : 1;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      run(agy, ["plugin", "install", output]);
      return;
    } catch (error: unknown) {
      if (attempt < maxAttempts && isRetryableWindowsInstallError(error)) {
        sleep(250 * attempt);
        continue;
      }
      throw error;
    }
  }
}

async function main() {
  if (process.argv.includes("--help")) {
    console.log("Usage: pnpm install:antigravity [--config <path>] [--agy <executable>] [--dry-run]\nBuilds and validates before installing. --dry-run builds and validates only.");
    return;
  }
  const options = installOptions(process.argv.slice(2));
  const config = resolve(ROOT, options.config);
  const parsed = parseBuildConfig(JSON.parse(await readFile(config, "utf8")) as unknown);
  if (parsed.target !== "antigravity") throw new Error("install:antigravity requires an antigravity build config");
  let agy = options.agy ?? process.env.ANTIGRAVITY_CLI;
  if (!agy) {
    const bundled = join(homedir(), ".gemini", "bin", process.platform === "win32" ? "agy.exe" : "agy");
    try {
      if (!(await stat(bundled)).isFile()) throw new Error("Bundled CLI is not a file");
      await access(bundled, constants.X_OK);
      agy = bundled;
    }
    catch { agy = "agy"; }
  }
  // Verify the CLI is available before doing build work. No inference is invoked.
  execFileSync(agy, ["plugin", "--help"], { stdio: "pipe" });
  execFileSync(process.execPath, [join(ROOT, "scripts/build.ts"), "--config", config], { cwd: ROOT, stdio: "inherit" });
  const output = outputPathForTarget(ROOT, "antigravity");
  installValidatedPackage(agy, output, options.dryRun);
  if (options.dryRun) {
    console.log("Validated build; installation unchanged.");
    return;
  }
  console.log("Start a new Antigravity conversation to use the updated plugin.");
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
}
