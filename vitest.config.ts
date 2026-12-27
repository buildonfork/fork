import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], /* some tests replay whole chains. On a busy computer that takes longer than the usual 5 seconds */ testTimeout: 30000 }, resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } } });
