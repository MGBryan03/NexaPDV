CREATE OR REPLACE FUNCTION public.superadmin_inspect_company(_company_id uuid, _justification text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_role text := public.get_platform_role();
  v_sess public.support_access_sessions%ROWTYPE;
  v_company jsonb;
  v_members jsonb := '[]'::jsonb;
  v_doc text;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
  IF length(trim(coalesce(_justification, ''))) < 15 THEN
    RAISE EXCEPTION 'Informe uma justificativa detalhada (mínimo 15 caracteres) antes de acessar dados do cliente.';
  END IF;

  SELECT * INTO v_sess FROM public.support_access_sessions
  WHERE staff_user_id = auth.uid() AND company_id = _company_id AND revoked_at IS NULL AND expires_at > now()
  ORDER BY expires_at DESC LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inicie uma Sessão de Suporte temporária com motivo e prazo antes de inspecionar dados do cliente.';
  END IF;

  SELECT
    COALESCE(to_jsonb(c) ->> 'document', to_jsonb(c) ->> 'cnpj'),
    jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'created_at', c.created_at,
      'document', CASE
        WHEN 'view_pii' = ANY(v_sess.permissions) THEN COALESCE(to_jsonb(c) ->> 'document', to_jsonb(c) ->> 'cnpj')
        ELSE public.mask_pii_value(COALESCE(to_jsonb(c) ->> 'document', to_jsonb(c) ->> 'cnpj'), 'doc')
      END
    )
  INTO v_doc, v_company
  FROM public.companies c WHERE c.id = _company_id;

  IF 'view_members' = ANY(v_sess.permissions) OR 'view_pii' = ANY(v_sess.permissions) THEN
    SELECT coalesce(jsonb_agg(row_to_json(m)), '[]'::jsonb) INTO v_members FROM (
      SELECT id AS user_id, full_name, role, status, created_at,
        CASE WHEN 'view_pii' = ANY(v_sess.permissions) THEN email ELSE public.mask_pii_value(email, 'email') END AS email
      FROM public.user_profiles WHERE company_id = _company_id
    ) m;
  END IF;

  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification, metadata
  ) VALUES (
    auth.uid(), coalesce(auth.jwt() ->> 'email', v_role), _company_id, 'INSPECT_COMPANY_DATA', trim(_justification),
    jsonb_build_object('session_id', v_sess.id, 'permissions', v_sess.permissions, 'expires_at', v_sess.expires_at)
  );

  RETURN jsonb_build_object('company', v_company, 'members', v_members,
    'support_session', jsonb_build_object('id', v_sess.id, 'permissions', v_sess.permissions, 'expires_at', v_sess.expires_at));
END;
$$;
