-- 20261221c_branch_mezna_gps.sql — přesná poloha pobočky Mezná (adresní bod Mezná 9)
-- Dřív uložený bod (49.3464, 15.2119) ležel ~100 m od domu č. p. 9; Mapy.com i RÚIAN/OSM
-- shodně dávají 49.34728, 15.21063. Mění jen řádek, který má pořád starou polohu (idempotentní).
UPDATE public.branches
   SET gps_lat = 49.3472804,
       gps_lng = 15.2106288,
       coordinates = point(15.2106288, 49.3472804),
       updated_at = now()
 WHERE id = '11111111-1111-1111-1111-111111111111'
   AND gps_lat = 49.3464000
   AND gps_lng = 15.2119000;
