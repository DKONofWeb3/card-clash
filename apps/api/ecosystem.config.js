module.exports = {
  apps: [
    {
      name: 'cardclash-api',
      cwd: 'apps/api',
      script: 'dist/index.js',           // <— compiled output
      instances: 1,
      env: {
        NODE_ENV: 'production',
        PORT: 4000
      }
    }
  ]
}
