/**
 * Starts every service with one command (npm start).
 * The registry starts first so the others can register immediately.
 * Services whose code is not in the project yet are skipped.
 */
const fs = require('fs');
const { spawn } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const services = [
  { name: 'registry', file: 'services/registry/server.js', color: 35 },
  { name: 'payment', file: 'services/payment-soap/server.js', color: 33 },
  { name: 'delivery', file: 'services/delivery/server.js', color: 36 },
  { name: 'api', file: 'services/api/server.js', color: 32 },
];

const children = [];
let shuttingDown = false;

function start({ name, file, color }) {
  const child = spawn(process.execPath, [path.join(root, file)], { cwd: root, env: process.env });
  // Services already prefix their own log lines, so only colour them here.
  const paint = (line) => `\x1b[${color}m${line}\x1b[0m\n`;
  const pipe = (stream, target) => {
    let buffered = '';
    stream.on('data', (chunk) => {
      buffered += chunk;
      const lines = buffered.split(/\r?\n/);
      buffered = lines.pop();
      for (const line of lines) target.write(paint(line));
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (!shuttingDown) console.log(paint(`[${name}] exited with code ${code}`).trimEnd());
  });
  children.push(child);
}

function shutdown() {
  shuttingDown = true;
  for (const child of children) child.kill();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const available = services.filter((s) => {
  const exists = fs.existsSync(path.join(root, s.file));
  if (!exists) console.log(`[launcher] ${s.name} not added to the project yet; skipping`);
  return exists;
});

const [first, ...rest] = available[0] && available[0].name === 'registry' ? available : [null, ...available];
if (first) start(first);
setTimeout(() => {
  rest.forEach(start);
  setTimeout(() => {
    console.log('\n  Website:   http://localhost:3000');
    console.log('  Press Ctrl+C to stop all services.\n');
  }, 1500);
}, first ? 800 : 0);
