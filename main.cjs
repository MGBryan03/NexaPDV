const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: "NexaPDV — Sistema de Caixa Comercial", // <-- Adicionado o título oficial do seu SaaS
    autoHideMenuBar: true, // Esconde a barra de menu de navegador (File, Edit, etc)
    icon: path.join(__dirname, 'public/favicon.ico'), // Aponta para o novo ícone do NexaPDV
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    }
  });

  // Ajustado para a porta 8081 que o seu terminal está abrindo nos testes locais:
win.loadURL('http://localhost:8181/auth');

  // Quando você colocar na Hostinger mais para frente, mudamos para a URL real:
  // win.loadURL('https://nexapdv.com.br');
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