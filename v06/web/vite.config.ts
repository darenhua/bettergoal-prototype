import { defineConfig, type Plugin } from 'vite';
import devServer from '@hono/vite-dev-server';

// Run the core and build the view-model when the server starts listening, not on the first request.
const warm = (): Plugin => ({
  name: 'warm-view-model',
  configureServer(server) {
    server.httpServer?.once('listening', () => { void server.ssrLoadModule('server/app.ts'); });
  },
});

export default defineConfig({
  plugins: [warm(), devServer({ entry: 'server/app.ts' })],
  build: { rollupOptions: { input: ['src/main.js', 'src/about.js'] }, outDir: 'dist' },
});
