CREATE SCHEMA IF NOT EXISTS private_security;
REVOKE ALL ON SCHEMA private_security FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private_security TO service_role;

CREATE TABLE IF NOT EXISTS private_security.offline_signing_keys (
  kid text PRIMARY KEY,
  private_jwk jsonb NOT NULL,
  public_jwk jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE private_security.offline_signing_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE private_security.offline_signing_keys TO service_role;

CREATE TABLE IF NOT EXISTS public.offline_verification_keys (
  kid text PRIMARY KEY,
  public_jwk jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.offline_verification_keys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_offline_verification_keys" ON public.offline_verification_keys;
CREATE POLICY "authenticated_read_offline_verification_keys" ON public.offline_verification_keys
  FOR SELECT TO authenticated
  USING (active = true);

GRANT SELECT ON TABLE public.offline_verification_keys TO authenticated;
GRANT ALL ON TABLE public.offline_verification_keys TO service_role;
