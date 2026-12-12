import { defineConfig } from 'vite';
import mkcert from 'vite-plugin-mkcert';
import { visualizer } from 'rollup-plugin-visualizer';

export default defineConfig(({ mode }) => ({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts'],
  },
  plugins: [
    mkcert(),
    ...(mode === 'analyze'
      ? [visualizer({
          filename: 'dist/bundle-analysis.html',
          template: 'treemap',
          gzipSize: true,
          brotliSize: true,
          emitFile: false,
        })]
      : []),
  ],
  server: {
    host: '0.0.0.0',
    port: 3000,
    open: true,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
  build: {
    minify: 'terser',
    // Large engine bundles are intentionally lazy-loaded. 450 KiB keeps the
    // warning useful for accidental main-bundle growth without flagging those engines.
    chunkSizeWarningLimit: 450,
    terserOptions: {
      compress: {
        passes: 2,
      },
      mangle: true,
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return;
          }

          const normalizedId = id.replace(/\\/g, '/');

          if (normalizedId.includes('/pdfjs-dist/build/pdf.worker')) return 'pdfjs-worker';
          if (normalizedId.includes('/pdfjs-dist/build/pdf.renderer')) return 'pdfjs-renderer';
          if (normalizedId.includes('/pdfjs-dist/build/pdf.sandbox')) return 'pdfjs-sandbox';
          if (normalizedId.includes('/pdfjs-dist/build/pdf')) return 'pdfjs-core';

          if (normalizedId.includes('/pdf-lib/es/api/')) return 'pdf-lib-api';
          if (normalizedId.includes('/pdf-lib/es/')) return 'pdf-lib-core';
          if (normalizedId.includes('/pdf-lib/cjs/api/')) return 'pdf-lib-api';
          if (normalizedId.includes('/pdf-lib/cjs/')) return 'pdf-lib-core';

          if (normalizedId.includes('/jspdf/dist/polyfills')) return 'jspdf-polyfills';
          if (normalizedId.includes('/jspdf/dist/jspdf')) return 'jspdf-core';

          if (normalizedId.includes('/html2canvas/')) return 'html2canvas';
          if (normalizedId.includes('/dompurify/')) return 'dompurify';
          if (normalizedId.includes('/canvg/')) return 'pdf-canvg';
          if (normalizedId.includes('/fast-png/')) return 'pdf-fast-png';
          if (normalizedId.includes('/fflate/')) return 'pdf-fflate';
          if (normalizedId.includes('/iobuffer/')) return 'pdf-iobuffer';
          if (normalizedId.includes('/pako/')) return 'pdf-pako';
          if (normalizedId.includes('/rgbcolor/')) return 'pdf-rgbcolor';
          if (normalizedId.includes('/core-js/')) return 'pdf-core-js';

          if (normalizedId.includes('/tesseract.js-core/')) return 'tesseract-core';
          if (normalizedId.includes('/tesseract.js/')) return 'tesseract';

          return 'vendor';
        },
      },
    },
  },
}));