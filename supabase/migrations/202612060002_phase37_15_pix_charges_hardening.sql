-- Etapa 37.15: Blindagem contra confirmação manual de Pix fora de webhook verificado
CREATE OR REPLACE FUNCTION public.enforce_verified_pix_confirmation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       AND lower(coalesce(NEW.status, '')) IN ('paid', 'confirmed', 'approved', 'concluido') THEN
      IF auth.role() <> 'service_role'
         AND coalesce(current_setting('nexa.pix_webhook_verified', true), '') <> 'true' THEN
        RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.15): Confirmação manual de Pix bloqueada. Utilize apenas o webhook assinado do provedor.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_verified_pix_confirmation ON public.pix_charges;
CREATE TRIGGER trg_enforce_verified_pix_confirmation
  BEFORE UPDATE ON public.pix_charges
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_verified_pix_confirmation();
