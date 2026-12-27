// Only a local copy of Solana with every real program, on 8899. It reads from the real one and sends nothing there. Ctrl C stops it.
import { spawn } from 'node:child_process'; import { homedir } from 'node:os'; import { join } from 'node:path'; import { mkdirSync } from 'node:fs'; import { bundle } from './bundle.mjs';
const dir = process.env.STAND_DATA || join(process.env.TMPDIR || '/tmp', 'solana-copy'); mkdirSync(dir, { recursive: true }); const ask = bundle(4791);
const p = spawn(join(homedir(), '.local/bin/surfpool'), ['start', '-u', 'http://127.0.0.1:4791', '--no-tui', '--no-studio', '--no-deploy', '-y', '-p', '8899', '-w', '8900', '-t', '200', '--log-level', 'warn'], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] });
const end = () => { p.kill('SIGTERM'); ask.close(); ask.closeAllConnections(); setTimeout(() => process.exit(0), 1500); }; process.on('SIGINT', end); process.on('SIGTERM', end); p.on('exit', () => process.exit(0));
