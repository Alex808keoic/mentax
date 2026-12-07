/** @type {import('next').NextConfig} */
const nextConfig = {
  // Para probar en el móvil con pnpm dev, desde la misma wifi.
  allowedDevOrigins: ['192.168.1.88'],
  images: {
    unoptimized: true,
  },
}

export default nextConfig
