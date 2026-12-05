DROP POLICY IF EXISTS "tenant_sync_offline_sales" ON public.sales;
CREATE POLICY "tenant_sync_offline_sales" ON public.sales
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = public.current_company_id()
    AND (coalesce(synced_from_offline, false) = true OR client_operation_id IS NOT NULL)
  );

DROP POLICY IF EXISTS "tenant_sync_offline_sale_items" ON public.sale_items;
CREATE POLICY "tenant_sync_offline_sale_items" ON public.sale_items
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.sales s
      WHERE s.id = sale_items.sale_id
        AND s.company_id = public.current_company_id()
        AND (coalesce(s.synced_from_offline, false) = true OR s.client_operation_id IS NOT NULL)
    )
  );
