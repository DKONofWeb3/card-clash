/** PM2 config for Card Clash (CommonJS) */
module.exports = {
  apps: [
    // --- API SERVER ---
    {
      name: 'cardclash-server',
      cwd: 'apps/server',
      script: 'node',
      args: 'dist/index.js',
      env: {
        NODE_ENV: 'production',
        PORT: 4000
      }
    },

    // --- NEXT.JS WEB APP (standalone) ---
    {
      name: 'cardclash-web',
      // keep cwd at repo root so relative paths below are valid
      cwd: '/root/card-clash',
      script: 'node',
      // IMPORTANT: Next standalone entry is under apps/web/... not at .next/standalone/server.js
      args: 'apps/web/.next/standalone/apps/web/server.js',
      env: {
        NODE_ENV: 'production',
        HOSTNAME: '0.0.0.0',
        PORT: 3000
      }
    }
  ]
}

