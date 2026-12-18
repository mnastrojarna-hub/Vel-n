-- =============================================================================
-- 20261217c_sub_contract_documents_name.sql — NÁVRH (čeká na „ano“ majitele; patří do supabase/migrations až po schválení)
-- Smlouva o předplatném / dodatek / smlouva o nájmu výbavy v „Dokumentech“ zákazníka pod SPRÁVNÝM názvem.
--
-- Zadání majitele 2026-12-17: smlouva je vždy na jméno zákazníka a chová se stejně jako smlouva o výpůjčce.
-- Edge (_shared/subscription/contract.ts) ukládá smlouvu o předplatném stejně jako nájemní smlouvu do
-- generated_documents (customer_id = zákazník) a trigger trg_sync_generated_doc_to_documents z ní dělá řádek
-- v `documents` (appka → Dokumenty a smlouvy, Velín → Zákazník → Dokumenty). Trigger ale každé šabloně obsahující
-- „contract“ dával název „Smlouva o pronájmu.pdf“ — smlouva o předplatném, dodatek i smlouva o nájmu výbavy se tak
-- zákazníkovi v appce (česky se ukazuje název z DB) jmenovaly „Smlouva o pronájmu“.
--
-- Mění se: sync_generated_doc_to_documents() — názvy pro subscription_contract* („Smlouva o předplatném.pdf“),
-- subscription_amendment („Dodatek ke smlouvě o předplatném.pdf“) a gear_rental_contract („Smlouva o nájmu
-- výbavy.pdf“); typ zůstává 'contract' (appka i Velín je řadí mezi smlouvy). Vše ostatní beze změny (živé znění
-- ověřeno 2026-12-17). + oprava názvů už vzniklých řádků `documents` těchto smluv (jen file_name).
-- Idempotentní, bez BEGIN/COMMIT. STATE po nasazení: 3 (funkce), 4 (trigger beze změny), 6.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.sync_generated_doc_to_documents()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_user_id uuid;
  v_template_type text;
  v_doc_type text;
  v_file_name text;
BEGIN
  SELECT user_id INTO v_user_id
  FROM bookings WHERE id = NEW.booking_id;
  IF v_user_id IS NULL THEN
    v_user_id := NEW.customer_id;
  END IF;
  IF v_user_id IS NULL THEN RETURN NEW; END IF;

  IF NEW.template_id IS NOT NULL THEN
    SELECT type INTO v_template_type
    FROM document_templates WHERE id = NEW.template_id;
  ELSE
    -- El. protokol / vestavěný text smlouvy o předplatném (bez šablony) → typ z filled_data._doc_type
    v_template_type := NEW.filled_data->>'_doc_type';
  END IF;

  IF v_template_type = 'damage_protocol' THEN
    v_doc_type := 'protocol_damage';
    v_file_name := 'Protokol o poškození.pdf';
  -- 2026-12-17: smlouvy, které nejsou nájemní smlouvou motorky, pod vlastním názvem (typ zůstává 'contract')
  ELSIF v_template_type LIKE 'subscription_contract%' THEN
    v_doc_type := 'contract';
    v_file_name := 'Smlouva o předplatném.pdf';
  ELSIF v_template_type = 'subscription_amendment' THEN
    v_doc_type := 'contract';
    v_file_name := 'Dodatek ke smlouvě o předplatném.pdf';
  ELSIF v_template_type = 'gear_rental_contract' THEN
    v_doc_type := 'contract';
    v_file_name := 'Smlouva o nájmu výbavy.pdf';
  ELSIF v_template_type = 'rental_contract' OR v_template_type ILIKE '%contract%' THEN
    v_doc_type := 'contract';
    v_file_name := 'Smlouva o pronájmu.pdf';
  ELSIF v_template_type = 'handover_protocol' OR v_template_type ILIKE '%protocol%' THEN
    v_doc_type := 'protocol';
    v_file_name := 'Předávací protokol.pdf';
  ELSE
    v_doc_type := 'contract';
    v_file_name := 'Dokument.pdf';
  END IF;

  INSERT INTO documents (booking_id, user_id, type, file_name, file_path)
  SELECT NEW.booking_id, v_user_id, v_doc_type, v_file_name,
    COALESCE(NEW.pdf_path, 'generated/' || NEW.id || '.html')
  WHERE NOT EXISTS (
    SELECT 1 FROM documents
    WHERE booking_id = NEW.booking_id
      AND user_id = v_user_id
      AND type = v_doc_type
  );
  RETURN NEW;
END;
$function$;

-- Už vzniklé řádky: název podle typu šablony / _doc_type dokumentu, ze kterého řádek vznikl (shoda cesty k souboru).
UPDATE public.documents d
   SET file_name = x.new_name
  FROM (
    SELECT COALESCE(g.pdf_path, 'generated/' || g.id || '.html') AS path, g.customer_id,
           CASE WHEN COALESCE(t.type, g.filled_data->>'_doc_type') LIKE 'subscription_contract%' THEN 'Smlouva o předplatném.pdf'
                WHEN COALESCE(t.type, g.filled_data->>'_doc_type') = 'subscription_amendment' THEN 'Dodatek ke smlouvě o předplatném.pdf'
                ELSE 'Smlouva o nájmu výbavy.pdf' END AS new_name
      FROM public.generated_documents g
      LEFT JOIN public.document_templates t ON t.id = g.template_id
     WHERE COALESCE(t.type, g.filled_data->>'_doc_type') LIKE 'subscription_contract%'
        OR COALESCE(t.type, g.filled_data->>'_doc_type') IN ('subscription_amendment', 'gear_rental_contract')
  ) x
 WHERE d.file_path = x.path
   AND d.type = 'contract'
   AND d.file_name = 'Smlouva o pronájmu.pdf'
   AND d.file_name IS DISTINCT FROM x.new_name;
