
export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  // 👉 Passando a configuração do Vite de forma correta e segura aqui dentro:
  vite: {
    server: {
      port: 8181,
      strictPort: true
    }
  }
});