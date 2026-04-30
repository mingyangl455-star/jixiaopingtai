import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  const repoBase = '/jixiaopingtai/';
  return {
    base: mode === 'production' ? repoBase : '/',
    plugins: [react(), tailwindcss()],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      /** 固定端口，避免与 Cursor Simple Browser 里填写的 http://localhost:3000 不一致 */
      port: 3000,
      /** 监听所有网卡，本机 / Cursor 内置浏览器 / 局域网均可访问 */
      host: true,
      strictPort: true,
      /** 部分云 IDE / 反代环境会带非常规 Host，避免被 Vite 默认校验拦下 */
      allowedHosts: true,
      /**
       * Cursor 内置浏览器等环境：HMR WebSocket 与页面同源，避免连错端口导致白屏或断连。
       * 若在 AI Studio 等环境需关 HMR，可设置 DISABLE_HMR=true。
       */
      hmr:
        process.env.DISABLE_HMR === 'true'
          ? false
          : {
              protocol: 'ws',
              host: 'localhost',
              port: 3000,
              clientPort: 3000,
            },
    },
    preview: {
      port: 3000,
      host: true,
      strictPort: false,
    },
  };
});
