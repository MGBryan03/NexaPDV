import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: () => {
    throw redirect({ to: "/pdv" });
  },
  head: () => ({
    meta: [
      { title: "Bar do Naldo — Sistema de Caixa" },
      { name: "description", content: "PDV e controle de caixa e estoque do Bar do Naldo." },
      { property: "og:title", content: "Bar do Naldo — Sistema de Caixa" },
      { property: "og:description", content: "PDV e controle de caixa e estoque do Bar do Naldo." },
    ],
  }),
});
