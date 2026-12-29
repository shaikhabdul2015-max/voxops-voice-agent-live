import './server.js';
import { spawn } from 'child_process';

setTimeout(() => {
  const agent = spawn('node', ['--max-old-space-size=350', 'agent.js', 'start'], { stdio: 'inherit' });
  agent.on('exit', (code) => console.log('Agent exited with code:', code));
}, 3000);
