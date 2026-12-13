const { app, BrowserWindow, session, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const { createBackupManager } = require('./backup');
const live = require('./live');

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    backgroundColor: '#0a0a0c',
    autoHideMenuBar: true,
    title: 'SB Gold Pro',
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  // Allow the app's pop-up windows (e.g. the packing manifest print view)
  win.webContents.setWindowOpenHandler(() => ({
    action: 'allow',
    overrideBrowserWindowOptions: { autoHideMenuBar: true }
  }));

  win.loadFile(path.join(__dirname, 'index.html'));
}

// ---- Label printing -------------------------------------------------------
ipcMain.handle('sb:list-printers', async (event) => {
  const printers = await event.sender.getPrintersAsync();
  return printers.map(p => ({ name: p.name, isDefault: !!p.isDefault }));
});

ipcMain.handle('sb:print-labels', async (_event, opts) => {
  const { html, printer, showDialog, widthMm, heightMm } = opts;
  const tmpFile = path.join(os.tmpdir(), `sbgold-labels-${Date.now()}.html`);
  fs.writeFileSync(tmpFile, html, 'utf-8');

  const printWin = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true } });
  try {
    await printWin.loadFile(tmpFile);
    // give the page a moment to lay out before printing
    await new Promise(r => setTimeout(r, 400));

    return await new Promise((resolve) => {
      const printOptions = {
        silent: !showDialog,
        printBackground: true,
        color: false,
        margins: { marginType: 'none' },
        landscape: false,
        pageSize: { width: Math.round(widthMm * 1000), height: Math.round(heightMm * 1000) }
      };
      if (printer) printOptions.deviceName = printer;
      printWin.webContents.print(printOptions, (success, failureReason) => {
        resolve({ success, reason: failureReason });
      });
    });
  } catch (err) {
    return { success: false, reason: err.message };
  } finally {
    setTimeout(() => {
      try { printWin.destroy(); } catch (e) {}
      try { fs.unlinkSync(tmpFile); } catch (e) {}
    }, 5000);
  }
});


// Sends raw ZPL straight to the printer queue (bypasses paper-size handling in the Windows driver)
const RAW_PS = `
param([string]$Printer,[string]$File)
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class SbRaw {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Ansi)]
  public class DOCINFO { [MarshalAs(UnmanagedType.LPStr)] public string pDocName; [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile; [MarshalAs(UnmanagedType.LPStr)] public string pDataType; }
  [DllImport("winspool.Drv", EntryPoint="OpenPrinterA", SetLastError=true, CharSet=CharSet.Ansi)] public static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.Drv", SetLastError=true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.Drv", EntryPoint="StartDocPrinterA", SetLastError=true, CharSet=CharSet.Ansi)] public static extern bool StartDocPrinter(IntPtr h, int l, [In] DOCINFO di);
  [DllImport("winspool.Drv", SetLastError=true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.Drv", SetLastError=true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.Drv", SetLastError=true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.Drv", SetLastError=true)] public static extern bool WritePrinter(IntPtr h, IntPtr b, int n, out int w);
  public static string Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) return "Could not open printer (error " + Marshal.GetLastWin32Error() + ")";
    DOCINFO di = new DOCINFO(); di.pDocName = "SB Gold Pro labels"; di.pDataType = "RAW";
    if (!StartDocPrinter(h, 1, di)) { int e = Marshal.GetLastWin32Error(); ClosePrinter(h); return "StartDoc failed (error " + e + ")"; }
    StartPagePrinter(h);
    IntPtr p = Marshal.AllocCoTaskMem(data.Length); Marshal.Copy(data, 0, p, data.Length);
    int w; bool ok = WritePrinter(h, p, data.Length, out w);
    Marshal.FreeCoTaskMem(p);
    EndPagePrinter(h); EndDocPrinter(h); ClosePrinter(h);
    return ok ? "OK" : "Write failed (error " + Marshal.GetLastWin32Error() + ")";
  }
}
"@
$bytes = [System.IO.File]::ReadAllBytes($File)
Write-Output ([SbRaw]::Send($Printer, $bytes))
`;

ipcMain.handle('sb:print-zpl', async (_event, opts) => {
  const { zpl, printer } = opts || {};
  if (!zpl || !printer) return { success: false, reason: 'No printer selected.' };
  if (process.platform !== 'win32') return { success: false, reason: 'Direct printing only works on Windows.' };
  const stamp = Date.now();
  const zplFile = path.join(os.tmpdir(), `sbgold-${stamp}.zpl`);
  const psFile = path.join(os.tmpdir(), `sbgold-raw-${stamp}.ps1`);
  fs.writeFileSync(zplFile, zpl, 'latin1');
  fs.writeFileSync(psFile, RAW_PS, 'utf8');
  return await new Promise((resolve) => {
    execFile('powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psFile, '-Printer', printer, '-File', zplFile],
      { windowsHide: true, timeout: 30000 },
      (err, stdout, stderr) => {
        try { fs.unlinkSync(zplFile); } catch (e) {}
        try { fs.unlinkSync(psFile); } catch (e) {}
        const out = String(stdout || '').trim();
        if (err) return resolve({ success: false, reason: (stderr || err.message || '').toString().trim().slice(0, 300) });
        resolve(out.endsWith('OK') ? { success: true } : { success: false, reason: out || 'Unknown printer error' });
      });
  });
});


// ---- Backups --------------------------------------------------------------
let backups = null;
const getBackups = () => backups || (backups = createBackupManager({
  documentsDir: app.getPath('documents'),
  userDataDir: app.getPath('userData')
}));

ipcMain.handle('sb:backup-auto', (_e, { json, tag }) => {
  try { return getBackups().autoBackup(json, tag || 'auto'); }
  catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('sb:backup-info', () => {
  try { return { ok: true, ...getBackups().info() }; }
  catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('sb:backup-save', async (event, { json, name }) => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    fs.mkdirSync(getBackups().getFolder(), { recursive: true });
    const res = await dialog.showSaveDialog(win, {
      title: 'Save SB Gold Pro backup',
      defaultPath: path.join(getBackups().getFolder(), name),
      filters: [{ name: 'SB Gold Pro backup', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(res.filePath, json, 'utf8');
    return { ok: true, path: res.filePath };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('sb:backup-open', async (event) => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    const res = await dialog.showOpenDialog(win, {
      title: 'Choose an SB Gold Pro backup',
      defaultPath: getBackups().getFolder(),
      properties: ['openFile'],
      filters: [{ name: 'SB Gold Pro backup', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
    return { ok: true, path: res.filePaths[0], text: fs.readFileSync(res.filePaths[0], 'utf8') };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('sb:backup-choose-folder', async (event) => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    const res = await dialog.showOpenDialog(win, {
      title: 'Choose a folder for automatic backups',
      defaultPath: getBackups().getFolder(),
      properties: ['openDirectory', 'createDirectory']
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
    getBackups().setFolder(res.filePaths[0]);
    return { ok: true, folder: res.filePaths[0] };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('sb:backup-open-folder', async () => {
  const folder = getBackups().getFolder();
  fs.mkdirSync(folder, { recursive: true });
  const err = await shell.openPath(folder);
  return { ok: !err, error: err || undefined };
});


// ---- Automatic updates ----------------------------------------------------
// Works once an update web address is set in package.json (see UPDATES.txt).
// Until then it does nothing, and the app behaves exactly as before.
function updatesConfigured() {
  try {
    if (!app.isPackaged) return false;
    const cfg = path.join(process.resourcesPath, 'app-update.yml');
    if (!fs.existsSync(cfg)) return false;
    return !fs.readFileSync(cfg, 'utf8').includes('REPLACE_WITH_YOUR');
  } catch (e) { return false; }
}

let updater = null;
function getUpdater() {
  if (updater) return updater;
  try {
    const { autoUpdater } = require('electron-updater');   // loaded lazily so a missing package can't stop the app opening
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('error', (e) => console.warn('Update check failed:', e && e.message));
    autoUpdater.on('update-downloaded', (info) => {
      const win = BrowserWindow.getAllWindows()[0];
      dialog.showMessageBox(win, {
        type: 'info',
        buttons: ['Restart now', 'Later'],
        defaultId: 1,
        cancelId: 1,
        title: 'SB Gold Pro update',
        message: `Version ${info.version} is ready to install.`,
        detail: 'Your show data is saved automatically. If you choose Later, it installs the next time you close the app.'
      }).then((r) => { if (r.response === 0) autoUpdater.quitAndInstall(); });
    });
    updater = autoUpdater;
  } catch (e) { updater = null; }
  return updater;
}

function startUpdateChecks() {
  if (!updatesConfigured()) return;
  const u = getUpdater();
  if (!u) return;
  const check = () => u.checkForUpdates().catch(() => {});
  setTimeout(check, 20000);
  setInterval(check, 4 * 60 * 60 * 1000);
}

ipcMain.handle('sb:app-info', () => ({ version: app.getVersion(), updatesConfigured: updatesConfigured() }));

ipcMain.handle('sb:check-updates', async () => {
  if (!updatesConfigured()) return { ok: false, message: 'Automatic updates are not set up yet. See UPDATES.txt.' };
  const u = getUpdater();
  if (!u) return { ok: false, message: 'The update system is not installed in this build. Run npm install, then rebuild.' };
  try {
    const r = await u.checkForUpdates();
    const available = r && (r.isUpdateAvailable || (r.updateInfo && r.updateInfo.version !== app.getVersion()));
    return available
      ? { ok: true, message: `Version ${r.updateInfo.version} found. Downloading it now, you'll be asked when it's ready.` }
      : { ok: true, message: `You're up to date (v${app.getVersion()}).` };
  } catch (err) { return { ok: false, message: 'Could not check for updates: ' + err.message }; }
});

/* ---- licence (Lemon Squeezy) ---- */
const LIC_FILE = () => path.join(app.getPath('userData'), 'sbgold-license.json');
ipcMain.handle('sb:license-file', (_e, { op, data } = {}) => {
  try {
    if (op === 'set') { fs.writeFileSync(LIC_FILE(), JSON.stringify(data || {})); return { ok: true }; }
    return { ok: true, data: fs.existsSync(LIC_FILE()) ? JSON.parse(fs.readFileSync(LIC_FILE(), 'utf8')) : null };
  } catch (e) { return { ok: false }; }
});
ipcMain.handle('sb:license-api', async (_e, { action, params } = {}) => {
  if (!['activate', 'validate', 'deactivate'].includes(action)) return { error: 'Unknown action' };
  try {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 10000);
    const res = await fetch('https://api.lemonsqueezy.com/v1/licenses/' + action, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params || {}).toString(), signal: ctl.signal
    });
    clearTimeout(timer);
    return await res.json().catch(() => ({ error: 'Unexpected reply from the licence server (' + res.status + ')' }));
  } catch (e) { return { offline: true, error: 'Could not reach the licence server.' }; }
});
ipcMain.handle('sb:open-external', (_e, url) => { if (/^https:\/\//i.test(String(url))) { shell.openExternal(String(url)); return true; } return false; });

app.whenReady().then(() => {
  // Allow camera access (for the html5-qrcode scanner)
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(['media', 'mediaKeySystem'].includes(permission));
  });
  createWindow();
  startUpdateChecks();
});

// ---- Phone view (read-only live copy of the Scan screen on the local network) ----
ipcMain.handle('sb:live-start', (_e, opts) => live.start(opts));
ipcMain.handle('sb:live-stop', () => { live.stop(); return true; });
ipcMain.handle('sb:live-info', () => live.info());
ipcMain.on('sb:live-push', (_e, snap) => { live.push(snap); });
app.on('before-quit', () => live.stop());

app.on('window-all-closed', () => app.quit());
