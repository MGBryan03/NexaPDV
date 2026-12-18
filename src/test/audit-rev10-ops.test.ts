import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Auditoria Revisão 10 §5–§8 — guardas estruturais dos roteiros da
 * janela (sem migration/funcionalidade nova). A execução de
 * sexta/sábado é o checklist de docs/AUDITORIA_REV10_RESPOSTA.md.
 */
const vps = readFileSync("docs/IMPLANTACAO-VPS-SABADO.md", "utf8");
const janela = readFileSync("docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md", "utf8");
const deployment = readFileSync("docs/DEPLOYMENT.md", "utf8");
const resposta = readFileSync("docs/AUDITORIA_REV10_RESPOSTA.md", "utf8");
const operativos = [vps, janela, deployment];

describe("Rev10 §5.1 workflow financeiro: instrução, prazo e gate", () => {
  it("instrução executável de sexta e aviso de aprovação anterior", () => {
    for (const doc of [resposta, janela]) {
      expect(doc).toContain("billing-database");
      expect(doc).toContain("commercial-approval");
    }
    expect(resposta).toContain("Aprovação anterior à cópia NÃO autoriza");
    expect(janela).toContain("11f. **Workflow financeiro ativo");
    const docsCi = readFileSync("docs/ci/ci-quality-gate.yml", "utf8");
    expect(docsCi).toContain("AÇÃO DO MIGUEL, sexta 18/12");
    expect(docsCi).toContain("NÃO autoriza publicar");
  });

  it("release:check (--publication --probe) bloqueia sem billing no ativo", () => {
    const active = readFileSync(".github/workflows/ci-quality-gate.yml", "utf8");
    if (/^\s*billing-database:/m.test(active)) {
      // Após a cópia de sexta o gate de workflow não bloqueia mais;
      // a igualdade total é garantida no teste residual-prepilot.
      expect(active).toContain("needs: [quality, database, billing-database, e2e]");
      return;
    }
    const run = spawnSync("node", ["scripts/check-env.mjs", "--publication", "--probe"], {
      encoding: "utf8",
      env: {
        ...process.env,
        VITE_APP_ENV: "staging",
        VITE_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
        VITE_SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        VITE_SUPABASE_ANON_KEY: "sb_publishable_abcdefghijklmnop",
      },
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("billing-database");
    expect(run.stderr).toContain("não autoriza a publicação");
  });
});

describe("Rev10 §5.2 DNS preservado, sem instruções conflitantes", () => {
  it("nenhum T+40, baixar TTL ou espera de propagação nos operativos", () => {
    for (const doc of operativos) {
      expect(doc).not.toContain("T+40");
      expect(doc).not.toMatch(/baixar o TTL para|TTL em 300s|2× o TTL|TTL baixado/);
      expect(doc).not.toMatch(/apontamento só acontece|DNS só no/);
    }
    expect(vps).toContain("DNS preservado");
    expect(vps).toContain("sem baixar TTL, sem novo certificado");
    expect(deployment).toContain("Liberação (sem troca de DNS");
  });
});

describe("Rev10 §5.3 portas definitivas legado 3000 x novo 3001", () => {
  it("unit, proxy, túnel e smoke do novo em 3001; nada novo em 3000", () => {
    expect(vps).toContain("Environment=PORT=3001");
    expect(vps).toContain("proxy_pass http://127.0.0.1:3001;");
    expect(vps).toContain("ssh -L 3001:127.0.0.1:3001");
    expect(janela).toContain("`127.0.0.1:3001`");
    for (const doc of operativos) {
      expect(doc).not.toContain("PORT=3000");
      expect(doc).not.toContain("proxy_pass http://127.0.0.1:3000");
      expect(doc).not.toContain("ssh -L 3000:");
    }
    expect(vps).toContain("| Eventual rollback completo | Legado — 3000");
    expect(vps).toContain("não");
    expect(vps).toContain("torna privada uma");
    expect(vps).toContain("só listener privado/túnel");
  });
});

describe("Rev10 §5.4/§5.5 + Rev11 §5.2 contagem derivada e hashes", () => {
  it("docs operativos = nº real de arquivos de migration", () => {
    // Rev11 5.2: nada de número fixo aprovando doc velha; a contagem
    // oficial é a dos arquivos em supabase/migrations.
    const n = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).length;
    expect(deployment).toContain(`Histórico das ${n}`);
    expect(deployment).toContain(`# exatamente ${n}`);
    expect(deployment).toContain(`# precisa ser exatamente ${n}`);
    expect(deployment).toContain(`Runner das ${n} migrations`);
    expect(janela).toContain(`lista das ${n}`);
    expect(janela).toContain(`${n} migrations pelo runner`);
    expect(vps).toContain(`${n} migrations pelo runner`);
    const readme = readFileSync("supabase/implantacao-oficial/README.md", "utf8");
    expect(readme).toContain(`(${n} migrations)`);
    expect(readme).toContain(`≠ ${n} homologadas`);
    for (const doc of [deployment, janela, vps, readme]) {
      expect(doc).not.toMatch(new RegExp(`\\b${n - 1} migrations\\b`));
      expect(doc).not.toMatch(new RegExp(`\\b${n - 2} migrations\\b`));
    }
  });

  it("item 21a: cada arquivo contra o próprio manifesto", () => {
    expect(janela).toContain("Hashes explícitos, cada arquivo");
    expect(janela).toContain("backup definitivo de sábado × manifesto do próprio");
    expect(janela).toContain("hash diferente do de sexta é normal");
  });
});

describe("Rev10 §6/§7/§8 congelamento, snapshot e checklist", () => {
  it("T0 efetivo, restore antes do destrutivo, 120min referência", () => {
    for (const doc of [vps, janela]) {
      expect(doc).toContain("congelamento efetivo");
      expect(doc).toContain("validade dos JWTs");
    }
    expect(janela).toContain("antes de qualquer passo destrutivo");
    expect(janela).toContain("referência, não prazo máximo");
    expect(janela).toContain("Sem PITR");
    expect(janela).toContain("automático próprio é pós-virada");
  });

  it("snapshot novo sexta, diferente do backup do Supabase", () => {
    expect(vps).toContain("não é o backup do Supabase");
    expect(resposta).toContain("Snapshot da VPS ≠ backup do");
  });

  it("checklist de 30 itens A-D com dono/data/status", () => {
    for (const id of ["A1", "A7", "B1", "B7", "C1", "C10", "D1", "D6"]) {
      expect(resposta).toContain(`| ${id} |`);
    }
    expect(resposta).toContain("Feito hoje");
    expect(resposta).toContain("Aprovações/ações que restam do Miguel");
  });
});
