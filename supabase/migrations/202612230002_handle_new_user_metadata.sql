-- Migration 75 — handle_new_user versionado: persiste plano/origem/telefone
-- do cadastro e garante trigger no oficial (ausente no inventário 23/12).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $function$
DECLARE _invite record; _new_comp_id uuid; _owner_role_id uuid; _role_slug text;
BEGIN
  -- Sem metadados de cadastro (ex.: usuário criado pelo painel) não cria empresa.
  IF coalesce(NEW.raw_user_meta_data->>'company_name','')='' AND NOT EXISTS (SELECT 1 FROM public.company_invites WHERE lower(email)=lower(NEW.email) AND status='pendente') THEN RETURN NEW; END IF;
  SELECT * INTO _invite FROM public.company_invites
   WHERE lower(email)=lower(NEW.email) AND status='pendente'
   ORDER BY created_at DESC LIMIT 1;
  IF FOUND THEN
    SELECT slug INTO _role_slug FROM public.company_roles WHERE id=_invite.role_id;
    INSERT INTO public.user_profiles (id,company_id,full_name,email,role,role_id,status)
    VALUES (NEW.id,_invite.company_id,COALESCE(_invite.full_name,NEW.raw_user_meta_data->>'full_name'),
      lower(NEW.email),COALESCE(_role_slug,'caixa'),_invite.role_id,'ativo')
    ON CONFLICT (id) DO NOTHING;
    UPDATE public.company_invites SET status='aceito' WHERE id=_invite.id;
  ELSE
    INSERT INTO public.companies (name,phone,signup_source,desired_plan_code,registration_status)
    VALUES (COALESCE(NULLIF(NEW.raw_user_meta_data->>'company_name',''),'Meu Estabelecimento'),
      NULLIF(NEW.raw_user_meta_data->>'owner_phone',''),
      COALESCE(NULLIF(NEW.raw_user_meta_data->>'signup_source',''),'site'),
      COALESCE(NULLIF(NEW.raw_user_meta_data->>'desired_plan_code',''),'essencial'),
      'pending')
    RETURNING id INTO _new_comp_id;
    SELECT id INTO _owner_role_id FROM public.company_roles
     WHERE company_id=_new_comp_id AND slug='proprietario';
    INSERT INTO public.user_profiles (id,company_id,full_name,email,role,role_id,status)
    VALUES (NEW.id,_new_comp_id,NEW.raw_user_meta_data->>'full_name',lower(NEW.email),
      'proprietario',_owner_role_id,'pendente')
    ON CONFLICT (id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;
DO $do$ BEGIN
  IF to_regclass('auth.users') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END $do$;
