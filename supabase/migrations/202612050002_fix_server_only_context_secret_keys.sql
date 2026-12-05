-- Correção: suportar chaves opacas sb_secret_... do Supabase (onde current_user = 'service_role' e jwt.claim.role é vazio)
CREATE OR REPLACE FUNCTION public.assert_server_only_context(p_operation text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_trusted  text := COALESCE(current_setting('nexa.trusted_rpc', true), 'false');
  v_uid      uuid := auth.uid();
BEGIN
  IF v_uid IS NOT NULL
     OR (
       v_jwt_role <> 'service_role'
       AND current_user NOT IN ('service_role', 'postgres', 'supabase_admin')
       AND session_user NOT IN ('service_role', 'postgres', 'supabase_admin')
       AND v_trusted <> 'true'
     ) THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.7): A operação "%" é exclusiva do servidor (service_role).', p_operation;
  END IF;
END;
$$;
