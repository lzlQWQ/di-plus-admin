import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig, loadEnv } from 'vite';
import customVariables from './src/theme/custom-variables';

const root = fileURLToPath(new URL('.', import.meta.url));
// 浏览器只接收这些公开配置，运行环境和后端凭据不会展开到产物。
const publicEnvNames = ['VITE_APP_TITLE', 'VITE_APP_API_URL', 'VITE_API_ENCRYPT_KEY'] as const;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, 'VITE_');
  const publicEnv = Object.fromEntries(publicEnvNames.map((name) => [`import.meta.env.${name}`, JSON.stringify(env[name] || '')]));
  return {
    root,
    base: '/',
    envPrefix: [],
    define: { __INTLIFY_PROD_DEVTOOLS__: false, ...publicEnv },
    resolve: {
      alias: [
        { find: 'vue-i18n', replacement: 'vue-i18n/dist/vue-i18n.cjs.js' },
        { find: /\/@\//, replacement: fileURLToPath(new URL('./src/', import.meta.url)) },
        { find: /^~/, replacement: '' },
      ],
    },
    server: {
      host: '0.0.0.0',
      port: 18300,
      strictPort: true,
      open: true,
      // 只代理接口前缀，页面与静态资源继续交给 Vite。
      proxy: Object.fromEntries(
        ['/admin', '/support'].map((prefix) => [prefix, { target: env.VITE_APP_API_URL || 'http://localhost:8300', changeOrigin: true }]),
      ),
    },
    plugins: [
      vue(),
      {
        // vue3-json-viewer 2.3.1 漏发了折叠箭头，仅在包内缺图时补齐背景。
        name: 'json-viewer-toggle',
        enforce: 'pre',
        transform(css, id) {
          const file = id.split('?', 1)[0];
          if (!file.endsWith('/node_modules/vue3-json-viewer/dist/index.css') || existsSync(join(dirname(file), 'icon.svg'))) return;
          const caret = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path fill="#888" d="M2 0L9 5 2 10Z"/></svg>';
          return css.replace('url(./icon.svg)', `url("data:image/svg+xml,${encodeURIComponent(caret)}")`);
        },
      },
    ],
    optimizeDeps: {
      include: ['ant-design-vue/es/locale/zh_CN', 'dayjs/locale/zh-cn', 'ant-design-vue/es/locale/en_US'],
      exclude: ['vue-demi'],
    },
    build: {
      terserOptions: { compress: { drop_console: true, drop_debugger: true } },
      rollupOptions: {
        output: {
          chunkFileNames: 'js/[name]-[hash].js',
          entryFileNames: 'js/[name]-[hash].js',
          assetFileNames: '[ext]/[name]-[hash].[ext]',
          manualChunks(id) {
            if (id.includes('node_modules')) return id.split('node_modules/')[1].split('/')[0];
          },
        },
      },
      target: 'esnext',
      outDir: 'dist',
      assetsDir: 'assets',
      assetsInlineLimit: 4096,
      chunkSizeWarningLimit: 500,
      minify: 'terser',
      emptyOutDir: true,
    },
    css: { preprocessorOptions: { less: { modifyVars: customVariables, javascriptEnabled: true } } },
  };
});
