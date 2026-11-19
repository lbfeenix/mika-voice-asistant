const { spawn } = require('node:child_process');
const path = require('node:path');

try {
  const electron = require('electron');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electron, [path.join(__dirname, 'desktop/main.cjs')], {
    cwd: path.resolve(__dirname, '..'),
    env,
    windowsHide: true,
    stdio: 'inherit',
  });
  child.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    process.exitCode = code ?? 1;
  });
} catch (error) {
  console.error('Desktop runtime is unavailable. Run npm ci and npm run setup:desktop.');
  process.exitCode = 1;
}
