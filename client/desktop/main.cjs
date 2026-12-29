const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');

const APP_URL = 'https://chatbox-frontend-xpert2009.vercel.app';
const APP_HOST = new URL(APP_URL).hostname;
const WINDOW_OPTIONS = {
  width: 1440,
  height: 900,
  minWidth: 360,
  minHeight: 600,
  autoHideMenuBar: true,
  backgroundColor: '#EAF0F8',
  icon: path.join(__dirname, 'dreamchat-logo.ico'),
  webPreferences: {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
  },
};

function isTrustedAppOrAuthUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (url.protocol !== 'https:') return false;
  return url.hostname === APP_HOST
    || url.hostname === 'google.com'
    || url.hostname.endsWith('.google.com')
    || url.hostname.endsWith('.gstatic.com')
    || url.hostname.endsWith('.firebaseapp.com')
    || url.hostname.endsWith('.web.app');
}

function configureWindow(window) {
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isTrustedAppOrAuthUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          ...WINDOW_OPTIONS,
          width: 600,
          height: 760,
        },
      };
    }

    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  window.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedAppOrAuthUrl(url)) {
      event.preventDefault();
      if (url.startsWith('https://')) void shell.openExternal(url);
    }
  });

  window.webContents.on('did-create-window', configureWindow);
}

function createMainWindow() {
  const window = new BrowserWindow(WINDOW_OPTIONS);
  configureWindow(window);
  void window.loadURL(APP_URL);
}

app.whenReady().then(() => {
  app.setAppUserModelId('com.dreamchat.desktop');
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
