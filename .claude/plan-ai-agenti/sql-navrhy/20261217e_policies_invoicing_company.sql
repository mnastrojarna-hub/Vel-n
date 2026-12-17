-- =============================================================================
-- Zásada fakturace pro AI agenty (odpověď majitele 2026-12-17: „Faktura na firmu — na webu to určitě jde“)
-- =============================================================================
-- `app_settings.site.policies.invoicing` (čtou ji agenti nástrojem get_policies) dosud tvrdila, že pronájem
-- na firmu / IČO fakturovat nelze. Web přitom firemní údaje v rezervaci má („Firemní údaje“ →
-- set_web_booking_company → generate-invoice), stejně u výpůjčky výbavy, dárkového poukazu a e-shopu;
-- aplikace je má jen u výpůjčky samotné výbavy. Text se sjednocuje se skutečností.
-- Bezpečnost: mění JEN text ve znění ověřeném proti živé DB (REST, anon, 2026-12-17; md5 níže) — co mezitím
-- někdo upravil, se přeskočí s NOTICE. Idempotentní (2. běh nic nezmění). Jiné klíče ani schéma nemění.

DO $$
DECLARE cnt integer;
  v_new CONSTANT text := $t$Fakturu s firemními údaji (název firmy, IČO, případně DIČ) vystavíme. Na webu je zákazník vyplní při rezervaci motorky v části „Firemní údaje“; stejně u výpůjčky samotné výbavy, u dárkového poukazu a v e-shopu. V aplikaci jdou firemní údaje zadat jen u výpůjčky samotné výbavy — kdo chce fakturu na firmu za pronájem motorky, rezervuje na webu, nebo se ozve na info@motogo24.cz. Předplatné se uzavírá na jméno zákazníka; fakturu na firmu k němu ověří obsluha. Faktury posíláme jen elektronicky (e-mail, „Moje rezervace“ na webu, aplikace), poštou ne. (Plátcovství DPH bot neuvádí z hlavy — řídí se údaji provozovatele.)$t$;
BEGIN
  UPDATE public.app_settings
     SET value = jsonb_set(value, '{invoicing}', to_jsonb(v_new), false), updated_at = now()
   WHERE key = 'site.policies' AND jsonb_typeof(value) = 'object'
     AND jsonb_typeof(value -> 'invoicing') = 'string'
     AND md5(value ->> 'invoicing') = '765d532411554f06dad01a592bc0dfb1';
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt = 0 THEN
    RAISE NOTICE 'site.policies.invoicing: text se nezměnil (už je nový, nebo ho mezitím někdo upravil)';
  END IF;
END $$;
