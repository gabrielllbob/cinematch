const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..', 'backend');
const log = path.join(__dirname, '..', 'cache', 'backend.log');
fs.mkdirSync(path.dirname(log), { recursive: true });
fs.writeFileSync(log, `inicio ${new Date().toISOString()}\n`);

const child = spawn(process.execPath, ['src/server.js'], {
  cwd: root,
  detached: true,
  stdio: ['ignore', fs.openSync(log, 'a'), fs.openSync(log, 'a')],
});
child.unref();
console.log('backend pid', child.pid, '| log:', log);
