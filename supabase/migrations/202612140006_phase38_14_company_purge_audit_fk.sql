-- ============================================================================
-- FASE 38.14 — Correção do expurgo: FK da auditoria de plataforma
--
-- superadmin_audit_logs.target_company_id tem ON DELETE SET NULL. Ao apagar
-- a empresa, o PostgreSQL tenta anular essa coluna no registro do expurgo e
-- os guards de imutabilidade bloqueavam esse UPDATE interno. A exceção é
-- mínima: durante purge_company_tx (papel privilegiado + GUC com UUID exato),
-- apenas target_company_id pode ir de <empresa expurgada> para NULL, com
-- todos os demais campos idênticos. Qualquer outro UPDATE continua barrado.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid := NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid;
BEGIN
  IF TG_OP = 'DELETE'
     AND TG_TABLE_NAME <> 'superadmin_audit_logs'
     AND public.company_purge_delete_authorized(v_company_id) THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE'
     AND TG_TABLE_NAME = 'superadmin_audit_logs'
     AND public.company_purge_delete_authorized(OLD.target_company_id)
     AND NEW.target_company_id IS NULL
     AND (to_jsonb(NEW) - 'target_company_id')
         = (to_jsonb(OLD) - 'target_company_id') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Registros de auditoria são imutáveis (append-only) e protegidos por política de integridade.';
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_immutable_audit_logs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid := NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid;
BEGIN
  IF TG_OP = 'DELETE'
     AND TG_TABLE_NAME <> 'superadmin_audit_logs'
     AND public.company_purge_delete_authorized(v_company_id) THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE'
     AND TG_TABLE_NAME = 'superadmin_audit_logs'
     AND public.company_purge_delete_authorized(OLD.target_company_id)
     AND NEW.target_company_id IS NULL
     AND (to_jsonb(NEW) - 'target_company_id')
         = (to_jsonb(OLD) - 'target_company_id') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Registros de auditoria (%) são imutáveis e não podem ser alterados ou excluídos.', TG_TABLE_NAME;
END;
$$;
