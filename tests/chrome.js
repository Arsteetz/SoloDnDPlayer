// The Chrome the browser tests launch: CHROME_PATH or PUPPETEER_EXECUTABLE_PATH first, then the usual install places on
// Windows (Chrome, then Edge), macOS and Linux. Used as: puppeteer.launch({ executablePath: require('./chrome'), ... })
const fs = require('fs'), path = require('path');
const env = process.env, win = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
const places = [
  ...win.map(d => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')),
  ...win.map(d => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'
];
module.exports = env.CHROME_PATH || env.PUPPETEER_EXECUTABLE_PATH || places.find(p => fs.existsSync(p)) || '/usr/bin/google-chrome';
