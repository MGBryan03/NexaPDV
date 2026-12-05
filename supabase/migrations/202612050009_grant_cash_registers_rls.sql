GRANT SELECT, INSERT, UPDATE ON public.cash_registers TO authenticated;
ALTER TABLE public.cash_registers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_cash_registers" ON public.cash_registers;
CREATE POLICY "tenant_select_cash_registers" ON public.cash_registers
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

DROP POLICY IF EXISTS "tenant_manage_cash_registers" ON public.cash_registers;
CREATE POLICY "tenant_manage_cash_registers" ON public.cash_registers
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());
