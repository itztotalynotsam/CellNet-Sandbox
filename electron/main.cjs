// Electron main process for CellNet Sandbox.
// The built web app in dist/ is served from a custom app:// origin. This gives
// the game a normal secure web origin, so IndexedDB, localStorage, web workers
// (MapLibre, Cesium) and fetch work the same way as in a browser.
// Saves stay on this computer (Electron user-data folder / IndexedDB).
const { app, BrowserWindow, Menu, protocol, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

const APP_SCHEME = 'app';
const APP_HOST = 'cellnet';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const DIST_DIR = path.join(__dirname, '..', 'dist');
const DEV_URL = process.env.CELLNET_DEV_URL || '';
const REPO_URL = 'https://github.com/itztotalynotsam/CellNet-Sandbox';
// Headless smoke test: prints the loaded page result and exits (no window shown).
const SMOKE = process.env.CELLNET_SMOKE === '1';

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
  },
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.geojson': 'application/geo+json',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
};

async function serveAppFile(request) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  const filePath = path.normalize(path.join(DIST_DIR, pathname));
  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
    return new Response('Not found', { status: 404 });
  }
  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const cacheable = pathname.startsWith('/assets/') || pathname.startsWith('/cesium/');
    return new Response(data, {
      status: 200,
      headers: {
        'content-type': MIME[ext] || 'application/octet-stream',
        'cache-control': cacheable ? 'public, max-age=86400' : 'no-cache',
      },
    });
  } catch (err) {
    if (err && err.code === 'ENOENT' && path.extname(pathname) === '') {
      try {
        const html = await fs.readFile(path.join(DIST_DIR, 'index.html'));
        return new Response(html, { status: 200, headers: { 'content-type': MIME['.html'], 'cache-control': 'no-cache' } });
      } catch {
        /* fall through */
      }
    }
    return new Response('Not found', { status: 404 });
  }
}

function openExternal(url) {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
}

function buildMenu() {
  const template = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { role: 'close', label: 'Close window' },
        { type: 'separator' },
        process.platform === 'darwin' ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'GitHub repository', click: () => openExternal(REPO_URL) },
        { label: 'Report an issue', click: () => openExternal(`${REPO_URL}/issues`) },
        {
          label: 'About CellNet Sandbox',
          click: () => {
            app.showAboutPanel();
          },
        },
      ],
    },
  ];
  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#070d1a',
    title: 'CellNet Sandbox',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => {
    if (!SMOKE) win.show();
  });

  if (SMOKE) {
    win.webContents.once('did-fail-load', (_e, code, desc) => {
      console.error(`[smoke] did-fail-load ${code} ${desc}`);
      app.exit(1);
    });
    win.webContents.once('did-finish-load', async () => {
      try {
        const result = await win.webContents.executeJavaScript(`(async () => {
          const root = document.getElementById('root');
          const css = await fetch('cesium/Widgets/widgets.css').then((r) => r.status).catch(() => 0);
          const cesiumAsset = await fetch('cesium/Assets/approximateTerrainHeights.json').then((r) => r.status).catch(() => 0);
          const idb = await new Promise((resolve) => {
            try {
              const req = indexedDB.open('cellnet-smoke', 1);
              req.onsuccess = () => { req.result.close(); indexedDB.deleteDatabase('cellnet-smoke'); resolve('ok'); };
              req.onerror = () => resolve('error');
            } catch (e) { resolve('error'); }
          });
          return { title: document.title, rootChildren: root ? root.children.length : 0, text: (root?.innerText || '').slice(0, 60), css, cesiumAsset, idb, protocol: location.protocol };
        })()`);
        console.log('[smoke] ' + JSON.stringify(result));
        const ok = result.rootChildren > 0 && result.css === 200 && result.cesiumAsset === 200 && result.idb === 'ok';
        setTimeout(() => app.exit(ok ? 0 : 1), 500);
      } catch (err) {
        console.error('[smoke] failed', err);
        app.exit(1);
      }
    });
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const allowed = url.startsWith(APP_ORIGIN) || (DEV_URL !== '' && url.startsWith(DEV_URL));
    if (!allowed) {
      event.preventDefault();
      openExternal(url);
    }
  });

  const target = DEV_URL || `${APP_ORIGIN}/index.html`;
  void win.loadURL(target);
  if (process.env.CELLNET_DEVTOOLS === '1') win.webContents.openDevTools({ mode: 'detach' });
  return win;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  if (SMOKE) {
    // Use a throw-away profile so the smoke test never touches real saves.
    app.setPath('userData', path.join(require('node:os').tmpdir(), `cellnet-smoke-${process.pid}`));
  }
  app.setAppUserModelId('com.itztotalynotsam.cellnet-sandbox');
  app.setAboutPanelOptions({
    applicationName: 'CellNet Sandbox',
    applicationVersion: app.getVersion(),
    copyright: 'Open-source cellular network builder game. Apache-2.0 license.',
    website: REPO_URL,
  });

  app.whenReady().then(() => {
    protocol.handle(APP_SCHEME, serveAppFile);
    buildMenu();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
