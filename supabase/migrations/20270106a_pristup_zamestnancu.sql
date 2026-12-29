-- Zaměstnanec vidí v sekci to, co má vidět. Dnes má v databázi přístup jen majitel (superadmin) nebo účet s vyplněnými
-- pobočkami (admin_users.branch_access) — to pole ale ve Velínu nikde nejde nastavit a centrální sklad pobočku nemá.
-- Výsledek: zaměstnanec se sekcí Sklad vidí PRÁZDNÝ sklad, se sekcí Finance vidí výdaje 0 Kč (a tedy špatný zisk)
-- a u Textů webu se úprava potichu neuloží. Co kdo uvidí, dál určuje menu (admin_users.permissions.sections).
-- Přepínače funkcí (feature_flags), krypto peněženky a účty zaměstnanců zůstávají jen majiteli.
-- Zákazníků ani nepřihlášených se nic netýká. Spustitelné opakovaně.

DROP POLICY IF EXISTS "Admins can manage inventory" ON public.inventory;
CREATE POLICY "Admins can manage inventory" ON public.inventory
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage accounting entries" ON public.accounting_entries;
CREATE POLICY "Admins can manage accounting entries" ON public.accounting_entries
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage CMS variables" ON public.cms_variables;
CREATE POLICY "Admins can manage CMS variables" ON public.cms_variables
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage CMS pages" ON public.cms_pages;
CREATE POLICY "Admins can manage CMS pages" ON public.cms_pages
  USING (public.is_admin()) WITH CHECK (public.is_admin());
