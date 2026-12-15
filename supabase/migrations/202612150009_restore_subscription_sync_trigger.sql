-- Drift no dev (15/12/2026): trg_fn_sync_subscription_plan_modules
-- tinha sido substituída fora das migrations por uma versão que
-- gravava enabled_modules = módulos do plano direto, sem preservar
-- concessões individuais (segment_ops/nexacommerce/nexa_payments) e
-- sem gravar company_plan_history. Restaura a função da
-- 202612150007, que delega para sync_company_plan_modules (estrito
-- desde a 202612150008: downgrade remove, upgrade adiciona,
-- concessões documentadas preservadas, histórico consultável).

CREATE OR REPLACE FUNCTION public.trg_fn_sync_subscription_plan_modules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.sync_company_plan_modules(NEW.company_id, NEW.plan_code, NULL);
  ELSIF NEW.plan_code IS DISTINCT FROM OLD.plan_code THEN
    PERFORM public.sync_company_plan_modules(NEW.company_id, NEW.plan_code, OLD.plan_code);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_subscription_plan_modules ON public.saas_subscriptions;
CREATE TRIGGER trg_sync_subscription_plan_modules
  AFTER INSERT OR UPDATE OF plan_code ON public.saas_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_sync_subscription_plan_modules();

-- Reconcilia de novo pelo plano vigente (idempotente).
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT comp.id, coalesce(s.plan_code, 'essencial') AS plan_code
      FROM public.companies comp
      LEFT JOIN public.saas_subscriptions s ON s.company_id = comp.id
  LOOP
    PERFORM public.sync_company_plan_modules(c.id, c.plan_code, NULL);
  END LOOP;
END $$;
