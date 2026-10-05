const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const log = path.join(root, 'cache', 'frontend.log');
fs.mkdirSync(path.dirname(log), { recursive: true });
fs.writeFileSync(log, `inicio ${new Date().toISOString()}\n`);

const out = fs.openSync(log, 'a');
const child = spawn('npx', ['ng', 'serve', '--port', '4200'], {
  cwd: root,
  detached: true,
  stdio: ['ignore', out, out],
  shell: true,
});
child.unref();
console.log('frontend pid', child.pid, '| log:', log);
