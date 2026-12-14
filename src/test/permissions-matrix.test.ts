import { describe, expect, it } from "vitest";
import { resolvePermissions } from "@/lib/permissions";
import type { UserPermissions } from "@/types/permissions";

function perms(partial: Partial<UserPermissions>): UserPermissions {
  return {
    user_id: "u1",
    company_id: "c1",
    full_name: null,
    email: "a@b.c",
    status: "ativo",
    role_id: "r1",
    role_slug: "caixa",
    role_name: "Caixa",
    can_sell: false,
    can_manage_products: false,
    can_move_stock: false,
    can_view_costs: false,
    cancel_sale_mode: "none",
    refund_sale_mode: "none",
    discount_mode: "none",
    max_discount_percent: 0,
    close_cash_mode: "none",
    can_view_profits: false,
    manage_users_mode: "none",
    can_configure_company: false,
    ...partial,
  };
}

describe("matriz de permissões", () => {
  it("proprietário tem acesso total mesmo com flags do cargo zeradas", () => {
    const r = resolvePermissions(perms({ role_slug: "proprietario" }), false);
    expect(r.isOwner).toBe(true);
    expect(r.canSell && r.canManageProducts && r.canMoveStock).toBe(true);
    expect(r.canViewCosts && r.canViewProfits && r.canConfigureCompany).toBe(true);
    expect(r.cancelSaleMode).toBe("direct");
    expect(r.refundSaleMode).toBe("direct");
    expect(r.discountMode).toBe("all");
    expect(r.maxDiscountPercent).toBe(100);
    expect(r.closeCashMode).toBe("any");
    expect(r.manageUsersMode).toBe("all");
  });

  it("superadmin tem acesso total", () => {
    expect(resolvePermissions(null, true).cancelSaleMode).toBe("direct");
  });

  it("cargo sem flags fica bloqueado em tudo", () => {
    const r = resolvePermissions(perms({}), false);
    expect(r.isOwner).toBe(false);
    expect(r.canSell).toBe(false);
    expect(r.cancelSaleMode).toBe("none");
    expect(r.refundSaleMode).toBe("none");
    expect(r.discountMode).toBe("none");
    expect(r.closeCashMode).toBe("none");
    expect(r.manageUsersMode).toBe("none");
  });

  it("caixa segue exatamente a matriz do cargo e normaliza vocabulário legado", () => {
    const r = resolvePermissions(
      perms({
        can_sell: true,
        cancel_sale_mode: "auth_required",
        refund_sale_mode: "pin",
        discount_mode: "limited",
        max_discount_percent: 5,
        close_cash_mode: "own",
      }),
      false,
    );
    expect(r.canSell).toBe(true);
    expect(r.canManageProducts).toBe(false);
    expect(r.cancelSaleMode).toBe("pin");
    expect(r.refundSaleMode).toBe("pin");
    expect(r.discountMode).toBe("limited");
    expect(r.maxDiscountPercent).toBe(5);
    expect(r.closeCashMode).toBe("own");
    expect(r.manageUsersMode).toBe("none");
  });

  it("gerente com valores legados unlimited/all normaliza para canônico", () => {
    const r = resolvePermissions(
      perms({
        role_slug: "gerente",
        cancel_sale_mode: "all",
        discount_mode: "unlimited",
        max_discount_percent: 100,
        close_cash_mode: "all",
        manage_users_mode: "limited",
      }),
      false,
    );
    expect(r.isOwner).toBe(false);
    expect(r.cancelSaleMode).toBe("direct");
    expect(r.discountMode).toBe("all");
    expect(r.closeCashMode).toBe("any");
    expect(r.manageUsersMode).toBe("limited");
  });
});
