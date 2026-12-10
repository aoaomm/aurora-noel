import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/* 把 3D 那个大包（scene-*.js，~640KB）在 <head> 里就 modulepreload 出去。
   原因：它是动态 import，要等主脚本执行到那一行才发起请求，这时候往往已经过了 1~2 秒，
   浏览器也已经从 HTML 响应里学到 alt-svc、切到 HTTP/3（QUIC）去了。
   实测有的网络到 Cloudflare 的 UDP 通道基本走不通，Chrome 会硬等十几秒才回落到 TCP——
   表现就是"点开贺卡后一片黑"。改成在解析 HTML 时就并行预载，趁的还是那条 TCP 连接。

   文件名带 hash，不能在 index.html 里写死，所以用一个 transformIndexHtml 钩子：
   post 阶段 bundle 已经生成，按 fileName 找到这个 chunk 再塞进去。 */
function preloadSceneChunk() {
  return {
    name: 'preload-scene-chunk',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const files = Object.values(ctx.bundle || {})
        const base = ctx.server ? '/' : './'
        const tags = []
        // 3D 包
        const chunk = files.find(file => file.type === 'chunk' && /(^|\/)scene-[^/]+\.js$/.test(file.fileName))
        if (chunk) tags.push(`  <link rel="modulepreload" href="${base}${chunk.fileName}">`)
        if (!tags.length) return html
        const block = tags.join('\n') + '\n'
        return html.includes('</head>') ? html.replace('</head>', block + '</head>') : html + block
      },
    },
  }
}

export default defineConfig({ base: './', plugins: [react(), preloadSceneChunk()] })
