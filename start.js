#!/usr/bin/env node
const { spawn } = require('child_process');
const path = require('path');

// Change to the correct directory
process.chdir(path.join(__dirname));

// Spawn the server process with clean stdio
const server = spawn('node', ['dist/index.js'], {
  stdio: ['pipe', 'pipe', 'pipe'], // stdin, stdout, stderr
  env: { ...process.env, NODE_ENV: 'production' }
});

// Forward stdin from parent to child
process.stdin.pipe(server.stdin);

// Forward stdout from child to parent (clean MCP protocol)
server.stdout.pipe(process.stdout);

// Log stderr to console for debugging (won't interfere with MCP protocol)
server.stderr.on('data', (data) => {
  // Only log to stderr, not stdout
  process.stderr.write(data);
});

// Handle process termination
server.on('close', (code) => {
  process.exit(code);
});

server.on('error', (err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});