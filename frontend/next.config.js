/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  experimental: {
    workerThreads: true,
  },
  async rewrites() {
    // Use 127.0.0.1 explicitly: on Windows, Node resolves 'localhost' to
    // IPv6 ::1 first, but the backend binds to 0.0.0.0 (IPv4 only), so
    // the proxy would fail with ECONNREFUSED on ::1 before trying 127.0.0.1.
    const backendUrl =
      process.env.NEXT_PUBLIC_API_URL
        ? process.env.NEXT_PUBLIC_API_URL.replace('localhost', '127.0.0.1')
        : 'http://127.0.0.1:3001';

    return [
      {
        source: '/api/:path*',
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
