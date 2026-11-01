import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    proxy: {
      '/data': 'http://localhost:8080'
    }
  }
});
