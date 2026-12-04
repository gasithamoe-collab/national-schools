import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2022',
    sourcemap: false, // Prevent source leakage in production builds
    chunkSizeWarningLimit: 600, // jspdf+exceljs are inherently large; warn only above 600 kB
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Fine-grained splitting for better caching
          if (id.includes('node_modules/react-dom')) return 'vendor-react-dom';
          if (id.includes('node_modules/react')) return 'vendor-react';
          if (id.includes('node_modules/@fullcalendar')) return 'vendor-calendar';
          if (id.includes('node_modules/jspdf') || id.includes('node_modules/jspdf-autotable'))
            return 'vendor-jspdf';
          if (id.includes('node_modules/exceljs')) return 'vendor-exceljs';
          if (id.includes('node_modules/html2canvas')) return 'vendor-html2canvas';
          if (id.includes('node_modules/dompurify')) return 'vendor-dompurify';
          if (id.includes('node_modules/leaflet')) return 'vendor-leaflet';
          if (id.includes('node_modules/@supabase')) return 'vendor-supabase';
          if (id.includes('node_modules/lucide-react')) return 'vendor-lucide';
        },
      },
    },
  },
});
