import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const allowedHosts = [
    'localhost',
    '127.0.0.1',
    ...(env.ALLOWED_HOSTS || '').split(',').map(host => host.trim()).filter(Boolean),
  ];

  return {
    plugins: [react()],
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
    },
    server: {
      host: '0.0.0.0',
      port: 3012,
      strictPort: true,
      allowedHosts,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:5174',
          changeOrigin: true,
        },
      },
    },
    preview: {
      host: '0.0.0.0',
      port: 3012,
      allowedHosts,
    },
  };
});
