const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { spawn } = require("node:child_process");

const rootDir = path.resolve(__dirname, "..");
const defaultOmnivoiceModel = "k2-fsa/OmniVoice";

let mainWindow = null;
let tiktokProcess = null;
let ffmpegProcess = null;

function isDev() {
  return !app.isPackaged;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#070b16",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev()) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL || "http://127.0.0.1:1420");
  } else {
    mainWindow.loadFile(path.join(rootDir, "dist", "index.html"));
  }
}

function stripAnsi(value) {
  return value.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, "");
}

function spawnCollect(command, args, options = {}, onLine) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      windowsHide: true,
      env: process.env,
      ...options,
    });

    let stdout = "";
    let stderr = "";
    let stdoutBuffer = "";
    let stderrBuffer = "";

    const handleChunk = (source, chunk) => {
      const text = stripAnsi(chunk.toString());
      if (source === "stdout") stdout += text;
      else stderr += text;

      const buffer = source === "stdout" ? stdoutBuffer + text : stderrBuffer + text;
      const parts = buffer.split(/\r?\n/);
      const rest = parts.pop() || "";
      if (source === "stdout") stdoutBuffer = rest;
      else stderrBuffer = rest;

      for (const line of parts) {
        const trimmed = line.trim();
        if (trimmed && onLine) onLine(trimmed);
      }
    };

    child.stdout?.on("data", (chunk) => handleChunk("stdout", chunk));
    child.stderr?.on("data", (chunk) => handleChunk("stderr", chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      for (const tail of [stdoutBuffer, stderrBuffer]) {
        const trimmed = tail.trim();
        if (trimmed && onLine) onLine(trimmed);
      }

      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error((stderr || stdout || `${command} exited with code ${code}`).trim()));
      }
    });
  });
}

function getPythonCommand() {
  return process.env.OMNIVOICE_PYTHON || "python";
}

function getPackagedOmnivoiceExe() {
  const resourcesDir = process.resourcesPath || rootDir;
  const candidates = [
    path.join(rootDir, "electron", "resources", "omnivoice_server.exe"),
    path.join(resourcesDir, "omnivoice", "omnivoice_server.exe"),
    path.join(resourcesDir, "omnivoice_server.exe"),
    path.join(rootDir, "omnivoice", "dist", "omnivoice_server.exe"),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function runOmnivoice(args, onLine) {
  const packagedExe = getPackagedOmnivoiceExe();
  if (packagedExe) {
    return spawnCollect(packagedExe, args, { cwd: path.dirname(packagedExe) }, onLine);
  }

  return spawnCollect(getPythonCommand(), [path.join("omnivoice", "plugin.py"), ...args], {}, onLine);
}

function normalizeModelStatus(output) {
  const text = String(output || "");
  if (/^READY\b/m.test(text)) return "INSTALLED";
  if (/^DONE\b/m.test(text)) return "INSTALLED";
  if (/^MISSING\b/m.test(text)) return "MISSING";
  return text.trim() || "UNKNOWN";
}

function normalizeDownloadProgress(line) {
  if (/^START\b/.test(line)) return "Bắt đầu tải model Omnivoice.";
  if (/^DONE\b/.test(line)) return "Tải model Omnivoice xong.";
  return line;
}

function startTikTokConnector() {
  if (tiktokProcess) return;

  const resourcesDir = process.resourcesPath || rootDir;
  const connectorExe = [
    path.join(rootDir, "electron", "resources", "tiktok-connector.exe"),
    path.join(resourcesDir, "tiktok-connector.exe"),
    path.join(resourcesDir, "tiktok-connector", "tiktok-connector.exe"),
  ].find((candidate) => fs.existsSync(candidate));

  if (connectorExe) {
    tiktokProcess = spawn(connectorExe, [], {
      cwd: path.dirname(connectorExe),
      windowsHide: true,
      env: process.env,
      stdio: "ignore",
    });

    tiktokProcess.on("exit", () => {
      tiktokProcess = null;
    });
    return;
  }

  const scriptPath = path.join(rootDir, "tiktok-connector", "index.js");
  if (!fs.existsSync(scriptPath)) return;

  tiktokProcess = spawn("node", [scriptPath], {
    cwd: rootDir,
    windowsHide: true,
    env: process.env,
    stdio: "ignore",
  });

  tiktokProcess.on("exit", () => {
    tiktokProcess = null;
  });
}

function stopChild(child) {
  if (!child || child.killed) return;
  child.kill();
}

ipcMain.handle("start_streaming", async (_event, args = {}) => {
  const { rtmpUrl, streamKey, windowTitle } = args;
  if (!rtmpUrl || !streamKey) {
    throw new Error("Thiếu RTMP URL hoặc Stream Key.");
  }

  if (ffmpegProcess) {
    stopChild(ffmpegProcess);
    ffmpegProcess = null;
  }

  const outputUrl = `${String(rtmpUrl).replace(/\/$/, "")}/${streamKey}`;
  const captureTitle = windowTitle || "AIGravity Live Studio";
  const ffmpegArgs = [
    "-y",
    "-f",
    "gdigrab",
    "-framerate",
    "30",
    "-i",
    `title=${captureTitle}`,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "veryfast",
    "-b:v",
    "2500k",
    "-g",
    "60",
    "-f",
    "flv",
    outputUrl,
  ];

  ffmpegProcess = spawn("ffmpeg", ffmpegArgs, {
    cwd: rootDir,
    windowsHide: true,
    env: process.env,
    stdio: "ignore",
  });

  ffmpegProcess.on("exit", () => {
    ffmpegProcess = null;
  });

  return `FFMPEG đang stream cửa sổ "${captureTitle}".`;
});

ipcMain.handle("stop_streaming", async () => {
  if (!ffmpegProcess) return "Không có luồng FFMPEG nào đang chạy.";
  stopChild(ffmpegProcess);
  ffmpegProcess = null;
  return "Đã dừng FFMPEG.";
});

ipcMain.handle("omnivoice_model_status", async (_event, args = {}) => {
  const model = args.model || defaultOmnivoiceModel;
  try {
    const result = await runOmnivoice(["model-status", "--model", model]);
    return normalizeModelStatus(result.stdout || result.stderr);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return normalizeModelStatus(message);
  }
});

ipcMain.handle("omnivoice_download_model", async (event, args = {}) => {
  const model = args.model || defaultOmnivoiceModel;
  const result = await runOmnivoice(["download-model", "--model", model], (line) => {
    event.sender.send("omnivoice:download-progress", normalizeDownloadProgress(line));
  });
  const status = normalizeModelStatus(result.stdout || result.stderr);
  return status === "UNKNOWN" ? "INSTALLED" : status;
});

ipcMain.handle("omnivoice_synthesize", async (_event, args = {}) => {
  const text = String(args.text || "").trim();
  if (!text) throw new Error("Text TTS đang trống.");

  const outputPath = path.join(os.tmpdir(), `omnivoice-${Date.now()}-${Math.random().toString(16).slice(2)}.wav`);
  const cliArgs = [
    "synthesize",
    "--text",
    text,
    "--voice",
    String(args.voice || "vi_female_premium"),
    "--speed",
    String(args.speed || 1),
    "--model",
    String(args.model || defaultOmnivoiceModel),
    "--output",
    outputPath,
  ];

  await runOmnivoice(cliArgs);

  try {
    return fs.readFileSync(outputPath).toString("base64");
  } finally {
    fs.rmSync(outputPath, { force: true });
  }
});

app.whenReady().then(() => {
  startTikTokConnector();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  stopChild(tiktokProcess);
  stopChild(ffmpegProcess);
});
