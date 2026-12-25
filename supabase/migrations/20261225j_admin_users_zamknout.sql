-- BEZPEČNOST (kritické): tři tabulky měly vypnuté RLS a přitom plná práva pro roli anon / authenticated,
-- takže kdokoli s veřejným klíčem mohl číst i ZAPISOVAT: admin_users (přidat si řádek = stát se správcem,
-- číst jména, e-maily a telefony obsluhy), document_number_counters (číselné řady dokladů) a _git_migrations
-- (evidence nasazených migrací). Server (service_role, vlastník tabulek, funkce SECURITY DEFINER) RLS obchází,
-- takže Velín, edge funkce, číslování dokladů ani nasazování se nemění.

-- admin_users: dvě staré politiky se dotazují samy na sebe (při zapnutém RLS = nekonečná rekurze), nahrazují je
-- existující admin_users_read / admin_users_write přes is_admin() / is_superadmin() a „Admin can view own record“.
DROP POLICY IF EXISTS "Admins can view admin users" ON public.admin_users;
DROP POLICY IF EXISTS "Superadmin can manage admin users" ON public.admin_users;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
-- SELECT roli anon zůstává (bez řádků): politiky jiných tabulek se na admin_users ptají a bez práva by padaly.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.admin_users FROM anon;

ALTER TABLE public.document_number_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.document_number_counters FROM anon, authenticated;

ALTER TABLE public._git_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._git_migrations FROM anon, authenticated;
