/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@auction/engine'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
