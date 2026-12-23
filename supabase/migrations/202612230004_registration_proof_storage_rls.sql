-- Migration 77 — Corrige RLS do comprovante de cadastro pending.
-- current_company_id() exige perfil/membership 'ativo' e empresa
-- operacional; o dono pending (status 'pendente') retornava NULL e o
-- upload em payment-proofs falhava com violação de RLS.
-- Helper dedicado: só o dono vinculado à empresa pending (não demo),
-- com fatura aberta daquela empresa, no caminho company/invoice/arquivo.

CREATE OR REPLACE FUNCTION public.can_access_registration_proof(_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.user_profiles up
      JOIN public.companies c ON c.id = up.company_id
      JOIN public.saas_invoices i ON i.company_id = c.id
     WHERE up.id = auth.uid()
       AND NOT c.is_demo
       AND c.registration_status = 'pending'
       AND i.status IN ('pending','overdue')
       AND _path LIKE c.id::text || '/' || i.id::text || '/%'
       AND length(_path) > length(c.id::text) + length(i.id::text) + 2
  );
$$;
REVOKE ALL ON FUNCTION public.can_access_registration_proof(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_registration_proof(text) TO authenticated;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    DROP POLICY IF EXISTS payment_proofs_insert_own ON storage.objects;
    CREATE POLICY payment_proofs_insert_own ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'payment-proofs'
        AND public.can_access_registration_proof(name));
    DROP POLICY IF EXISTS payment_proofs_select_own_or_admin ON storage.objects;
    CREATE POLICY payment_proofs_select_own_or_admin ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'payment-proofs'
        AND (public.can_access_registration_proof(name)
             OR public.is_nexa_admin()));
    DROP POLICY IF EXISTS payment_proofs_update_own ON storage.objects;
    CREATE POLICY payment_proofs_update_own ON storage.objects
      FOR UPDATE TO authenticated
      USING (bucket_id = 'payment-proofs'
        AND public.can_access_registration_proof(name))
      WITH CHECK (bucket_id = 'payment-proofs'
        AND public.can_access_registration_proof(name));
    DROP POLICY IF EXISTS payment_proofs_delete_own ON storage.objects;
    CREATE POLICY payment_proofs_delete_own ON storage.objects
      FOR DELETE TO authenticated
      USING (bucket_id = 'payment-proofs'
        AND public.can_access_registration_proof(name));
  END IF;
END $$;
