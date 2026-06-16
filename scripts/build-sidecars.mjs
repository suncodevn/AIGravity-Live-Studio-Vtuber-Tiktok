import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const resourcesDir = join(root, "electron", "resources");
const isWindows = process.platform === "win32";
const exe = isWindows ? ".exe" : "";

function run(command, args, options = {}) {
  console.log(`> ${command} ${args.join(" ")}`);
  execFileSync(command, args, {
    cwd: root,
    stdio: "inherit",
    shell: isWindows,
    ...options,
  });
}

function pkgTargetForPlatform() {
  if (process.platform === "win32") return "node20-win-x64";
  if (process.platform === "darwin") return process.arch === "arm64" ? "node20-macos-arm64" : "node20-macos-x64";
  if (process.platform === "linux") return process.arch === "arm64" ? "node20-linux-arm64" : "node20-linux-x64";
  throw new Error(`Unsupported platform for Node sidecar: ${process.platform}`);
}

function pythonCommand() {
  return process.env.OMNIVOICE_PYTHON || "python";
}

mkdirSync(resourcesDir, { recursive: true });

const tiktokOutput = join(resourcesDir, `tiktok-connector${exe}`);
const omnivoiceOutput = join(resourcesDir, `omnivoice_server${exe}`);

run("npx", [
  "--yes",
  "@yao-pkg/pkg@latest",
  "tiktok-connector/index.js",
  "--targets",
  pkgTargetForPlatform(),
  "--output",
  tiktokOutput,
]);

const omnivoiceEntry = resolve(process.env.OMNIVOICE_ENTRY || join(root, "omnivoice", "plugin.py"));
if (!existsSync(omnivoiceEntry)) {
  throw new Error(
    [
      `Missing Omnivoice Python entry: ${omnivoiceEntry}`,
      "Add Omnivoice Python plugin source to the repo, or set OMNIVOICE_ENTRY to the plugin entry file.",
      "The installer build is intentionally stopped so users do not receive an app that requires Python.",
    ].join("\n")
  );
}

const pyInstallerWorkDir = dirname(omnivoiceEntry);
const tempDist = join(pyInstallerWorkDir, "dist");
const tempBuild = join(pyInstallerWorkDir, "build");
const tempSpec = join(pyInstallerWorkDir, "omnivoice_plugin.spec");
rmSync(tempDist, { recursive: true, force: true });
rmSync(tempBuild, { recursive: true, force: true });
rmSync(tempSpec, { force: true });

run(
  pythonCommand(),
  [
    "-m",
    "PyInstaller",
    "--onefile",
    "--clean",
    "--collect-all",
    "omnivoice",
    "--hidden-import",
    "soundfile",
    "--hidden-import",
    "torch",
    "--hidden-import",
    "torchaudio",
    "--hidden-import",
    "transformers",
    "--hidden-import",
    "huggingface_hub",
    "--name",
    "omnivoice_server",
    "--distpath",
    resourcesDir,
    omnivoiceEntry,
  ],
  { cwd: pyInstallerWorkDir }
);

if (!existsSync(omnivoiceOutput)) {
  throw new Error(`PyInstaller did not produce expected output: ${omnivoiceOutput}`);
}

console.log("Electron resources ready:");
console.log(`- ${tiktokOutput}`);
console.log(`- ${omnivoiceOutput}`);
