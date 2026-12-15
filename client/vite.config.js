import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 개발 모드(npm run dev)일 때 /api 와 /socket.io 요청을 서버(4000번 포트)로 넘겨줌
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
});
