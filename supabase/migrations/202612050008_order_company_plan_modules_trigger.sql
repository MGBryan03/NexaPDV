DROP TRIGGER IF EXISTS trg_enforce_company_plan_modules ON public.companies;
CREATE TRIGGER trg_01_enforce_company_plan_modules
  BEFORE UPDATE ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_company_plan_modules();
