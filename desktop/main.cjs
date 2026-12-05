/**
 * Visor catastral · app de escritorio portable (Electron).
 *
 * Arranca el servidor Next autónomo (.next/standalone) en un puerto libre de
 * 127.0.0.1 dentro de un proceso de utilidad y abre la interfaz en una ventana.
 * El servidor hace de proxy al WFS del Catastro, igual que en la versión web.
 */
const { app, BrowserWindow, Menu, dialog, shell, utilityProcess } = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

const APP_NAME = "Visor catastral";
const START_TIMEOUT_MS = 60_000;

// Portable de verdad: la caché de Chromium va a la carpeta temporal, no a %APPDATA%.
app.setName(APP_NAME);
app.setPath("userData", path.join(app.getPath("temp"), "visor-catastral"));

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

/** Carpeta del servidor: dentro de resources al empaquetar, o la de la build local. */
const serverDir = app.isPackaged
  ? path.join(process.resourcesPath, "server")
  : path.join(__dirname, "server");

const iconPath = path.join(__dirname, "icon.png");

let mainWindow = null;
let server = null;
let serverLog = "";

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** Espera a que el servidor responda (cualquier código HTTP vale). */
function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() > deadline) reject(new Error("El servidor interno no respondió a tiempo."));
        else setTimeout(attempt, 250);
      });
      req.setTimeout(2000, () => req.destroy());
    };
    attempt();
  });
}

function startServer(port) {
  const entry = path.join(serverDir, "server.js");
  if (!fs.existsSync(entry)) {
    throw new Error(`No se encuentra el servidor interno (${entry}).`);
  }
  server = utilityProcess.fork(entry, [], {
    cwd: serverDir,
    serviceName: "Visor catastral (servidor)",
    stdio: "pipe",
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  });
  const keep = (chunk) => {
    serverLog = (serverLog + chunk.toString()).slice(-4000);
  };
  server.stdout?.on("data", keep);
  server.stderr?.on("data", keep);
  server.on("exit", (code) => {
    server = null;
    if (code !== 0 && mainWindow && !mainWindow.isDestroyed()) {
      dialog.showErrorBox(
        APP_NAME,
        `El servidor interno se ha detenido (código ${code}).\n\n${serverLog.slice(-1500)}`,
      );
      app.quit();
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    title: APP_NAME,
    icon: iconPath,
    backgroundColor: "#F8F9FA",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  return mainWindow;
}

/** Enlaces externos (Cómo llegar, Catastro, My Maps…) en el navegador del sistema. */
function guardNavigation(win, origin) {
  const isExternal = (url) => /^https?:/i.test(url) && !url.startsWith(origin);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (isExternal(url)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });
  // La página avisa al cerrar si hay parcelas sin exportar (beforeunload).
  win.webContents.on("will-prevent-unload", (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: "question",
      buttons: ["Salir", "Cancelar"],
      defaultId: 1,
      cancelId: 1,
      title: APP_NAME,
      message: "¿Salir del Visor catastral?",
      detail: "Las parcelas de la tabla se perderán si no las has descargado en Excel o KML.",
    });
    if (choice === 0) event.preventDefault();
  });
}

async function boot() {
  Menu.setApplicationMenu(null);
  const win = createWindow();
  await win.loadFile(path.join(__dirname, "loading.html"));

  try {
    const port = await freePort();
    const origin = `http://127.0.0.1:${port}`;
    startServer(port);
    await waitForServer(origin, START_TIMEOUT_MS);
    guardNavigation(win, origin);
    // "/" es la landing de descarga de la web; el visor vive en /visor.
    await win.loadURL(`${origin}/visor`);
  } catch (err) {
    dialog.showErrorBox(
      APP_NAME,
      `No se pudo iniciar la aplicación.\n\n${err instanceof Error ? err.message : err}\n\n${serverLog.slice(-1500)}`,
    );
    app.quit();
  }
}

app.on("second-instance", () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

app.on("window-all-closed", () => app.quit());

app.on("will-quit", () => {
  server?.kill();
});

app.whenReady().then(boot);
