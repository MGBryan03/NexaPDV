const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    autoHideMenuBar: true, // Esconde a barra de menu de navegador (File, Edit, etc)
    icon: path.join(__dirname, 'public/favicon.ico'), // Usa o ícone da canequinha de chopp
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    }
  });

  // Se você for rodar local na casa dele para testar:
  win.loadURL('http://localhost:8080');

  // Quando você colocar na Hostinger mais para frente, mudamos para a URL real:
  // win.loadURL('https://bardonaldo.com.br');
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});