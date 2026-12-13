/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next', // verificação em dev usa outra pasta e não toca no build do servidor
  serverExternalPackages: ['@prisma/client'],
  experimental: { serverActions: { bodySizeLimit: '30mb' } },
};
export default nextConfig;
