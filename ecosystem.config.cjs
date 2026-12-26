module.exports = {
  apps: [
    {
      name: 'bottom-line-work-backend',
      script: 'server.js',
      cwd: __dirname + '\\backend',
      interpreter: 'node',
      autorestart: true,
      watch: false,
      max_restarts: 10,
      restart_delay: 3000
    },
    {
      name: 'bottom-line-work-frontend',
      // Vite run directly with node (same as "npm run dev") — the old start-dev.bat →
      // npm → "cmd /c vite" chain opened a visible console window on every start.
      script: __dirname + '\\frontend\\node_modules\\vite\\bin\\vite.js',
      cwd: __dirname + '\\frontend',
      interpreter: 'node',
      windowsHide: true,
      autorestart: true,
      watch: false,
      max_restarts: 10,
      restart_delay: 3000
    }
  ]
};
