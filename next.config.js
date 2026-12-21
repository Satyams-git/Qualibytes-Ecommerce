/** @type {import('next').NextConfig} */
const config = {
  // Produces .next/standalone, a minimal server used by the Docker image
  output: 'standalone',

  // Don't advertise the framework in every response header
  poweredByHeader: false,

  images: {
    // All product images are small static files in /public, so the
    // Image Optimization API is not needed. Turning it off also removes
    // its known vulnerabilities from the attack surface.
    unoptimized: true,
  },
};

module.exports = config;
