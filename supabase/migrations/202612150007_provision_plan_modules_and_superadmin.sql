-- Provisionamento automatico dos modulos do plano contratado (jsonb) para toda empresa
-- usando os nomes canonicos de saas_plans.allowed_modules + Super Admin miguel2002.oliveira@outlook.com (15/12/2026).

CREATE OR REPLACE FUNCTION public.default_enabled_modules_for_plan(_plan_code text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_plan text := lower(trim(coalesce(_plan_code, 'essencial')));
BEGIN
  IF v_plan LIKE '%enterprise%' OR v_plan LIKE '%empresarial%' THEN
    RETURN jsonb_build_array(
      'pdv', 'sales', 'cash', 'products', 'reports',
      'finance', 'purchases', 'customers',
      'integrations', 'omnichannel', 'api'
    );
  ELSIF v_plan LIKE '%business%' THEN
    RETURN jsonb_build_array(
      'pdv', 'sales', 'cash', 'products', 'reports',
      'finance', 'purchases', 'customers',
      'integrations', 'omnichannel'
    );
  ELSIF v_plan LIKE '%pro%' OR v_plan LIKE '%profissional%' THEN
    RETURN jsonb_build_array(
      'pdv', 'sales', 'cash', 'products', 'reports',
      'finance', 'purchases', 'customers'
    );
  ELSE
    RETURN jsonb_build_array('pdv', 'sales', 'cash', 'products', 'reports');
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.default_enabled_modules_for_plan(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.default_enabled_modules_for_plan(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trg_fn_sync_subscription_plan_modules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_defaults jsonb;
BEGIN
  v_defaults := public.default_enabled_modules_for_plan(NEW.plan_code);

  UPDATE public.companies c
     SET enabled_modules = (
           SELECT coalesce(jsonb_agg(DISTINCT elem), '[]'::jsonb)
             FROM (
               SELECT jsonb_array_elements_text(
                 CASE
                   WHEN c.enabled_modules IS NOT NULL AND jsonb_typeof(c.enabled_modules) = 'array'
                   THEN c.enabled_modules
                   ELSE '[]'::jsonb
                 END
               ) AS elem
               UNION
               SELECT jsonb_array_elements_text(v_defaults) AS elem
             ) sub
            WHERE lower(trim(sub.elem)) NOT IN ('nexa_fiscal', 'fiscal', 'offline')
               OR (
                 c.enabled_modules IS NOT NULL
                 AND jsonb_typeof(c.enabled_modules) = 'array'
                 AND c.enabled_modules ? sub.elem
               )
         )
   WHERE c.id = NEW.company_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_subscription_plan_modules ON public.saas_subscriptions;
CREATE TRIGGER trg_sync_subscription_plan_modules
  AFTER INSERT OR UPDATE OF plan_code ON public.saas_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_sync_subscription_plan_modules();

UPDATE public.companies c
   SET enabled_modules = (
         SELECT coalesce(jsonb_agg(DISTINCT elem), '[]'::jsonb)
           FROM (
             SELECT jsonb_array_elements_text(
               CASE
                 WHEN c.enabled_modules IS NOT NULL AND jsonb_typeof(c.enabled_modules) = 'array'
                 THEN c.enabled_modules
                 ELSE '[]'::jsonb
               END
             ) AS elem
             UNION
             SELECT jsonb_array_elements_text(public.default_enabled_modules_for_plan(s.plan_code)) AS elem
           ) sub
          WHERE lower(trim(sub.elem)) NOT IN ('nexa_fiscal', 'fiscal', 'offline')
             OR (
               c.enabled_modules IS NOT NULL
               AND jsonb_typeof(c.enabled_modules) = 'array'
               AND c.enabled_modules ? sub.elem
             )
       )
  FROM public.saas_subscriptions s
 WHERE s.company_id = c.id;

DO $$
DECLARE
  v_uid uuid;
BEGIN
  SELECT id INTO v_uid
    FROM auth.users
   WHERE lower(email) = 'miguel2002.oliveira@outlook.com'
   LIMIT 1;

  IF v_uid IS NOT NULL THEN
    IF to_regclass('public.platform_staff') IS NOT NULL THEN
      INSERT INTO public.platform_staff (user_id, role, is_active)
      VALUES (v_uid, 'nexa_admin', true)
      ON CONFLICT (user_id) DO UPDATE SET role = 'nexa_admin', is_active = true;
    END IF;

    UPDATE public.user_profiles
       SET is_superadmin = true,
           status = 'ativo'
     WHERE id = v_uid;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.trg_fn_promote_official_superadmin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF lower(coalesce(NEW.email, '')) = 'miguel2002.oliveira@outlook.com' THEN
    NEW.is_superadmin := true;
    NEW.status := 'ativo';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_promote_official_superadmin ON public.user_profiles;
CREATE TRIGGER trg_promote_official_superadmin
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_promote_official_superadmin();
