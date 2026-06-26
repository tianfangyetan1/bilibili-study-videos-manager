import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import monkey, { cdn } from 'vite-plugin-monkey'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    monkey({
      entry: 'src/main.ts',
      userscript: {
        name: 'B站学习视频管理',
        description: '在学习视频中自动关闭弹幕、开启字幕',
        author: 'tianfangyetan1',
        icon: 'https://www.bilibili.com/favicon.ico',
        namespace:
          'https://github.com/tianfangyetan1/bilibili-study-videos-manager',
        match: ['https://*.bilibili.com/*'],
        'run-at': 'document-end',
        noframes: true,
        license: 'MIT',
      },
      build: {
        externalGlobals: {
          vue: cdn.jsdelivr('Vue', 'dist/vue.global.prod.js'),
        },
      },
    }),
  ],
})
