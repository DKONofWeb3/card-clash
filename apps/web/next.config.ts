/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { turbo: false },  // use stable builder
  output: 'standalone'
};
module.exports = nextConfig;
