import { spawn } from 'child_process';
import path from 'path';

const mode = (process.argv[2] || 'dev').toLowerCase();
const env = { ...process.env };

if (mode === 'prod' || mode === 'production') {
  env.NODE_ENV = 'production';
  delete env.BACKEND_ONLY;
} else if (mode === 'backend') {
  env.NODE_ENV = env.NODE_ENV || 'development';
  env.BACKEND_ONLY = 'true';
} else {
  env.NODE_ENV = env.NODE_ENV || 'development';
  delete env.BACKEND_ONLY;
}

const tsxCli = path.resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
const child = spawn(process.execPath, [tsxCli, 'server.ts'], {
  stdio: 'inherit',
  env,
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (!child.killed) {
      child.kill(sig);
    }
  });
}

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
