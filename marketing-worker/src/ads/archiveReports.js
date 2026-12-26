// Záloha historie Google Ads — co všechno se stahuje. Každý přehled = jeden dotaz (GAQL):
//   n název souboru, t český popis, f zdroj, k pole, bez kterých přehled nemá smysl,
//   a ostatní pole (když některé Google nezná nebo ho v dané kombinaci nedovolí, vynechá se a přehled se stáhne bez něj),
//   p období: 'den' / 'mesic' (řádek za den / měsíc), 'rok' (součet za rok), nic = dnešní stav bez čísel.
import { MORE_STATS, MORE_STATE, MORE_CAMPAIGN } from './archiveReportsMore.js'

const M = ['impressions', 'clicks', 'cost_micros', 'conversions', 'conversions_value', 'all_conversions', 'all_conversions_value', 'view_through_conversions', 'interactions'].map((x) => `metrics.${x}`)
const SHARE = ['search_impression_share', 'search_top_impression_share', 'search_absolute_top_impression_share', 'search_budget_lost_impression_share',
  'search_rank_lost_impression_share', 'content_impression_share', 'content_budget_lost_impression_share', 'content_rank_lost_impression_share'].map((x) => `metrics.${x}`)
const pre = (p, list) => list.split(' ').map((x) => `${p}.${x}`)
const CAMP = ['campaign.name', 'campaign.advertising_channel_type']
const GROUP = [...CAMP, 'ad_group.name']

/** Čísla v čase (celá historie účtu, po rocích). */
export const STATS = [
  { n: 'ucet_mesic', t: 'Celý účet po měsících', f: 'customer', p: 'mesic', k: ['customer.id'], a: M },
  { n: 'ucet_den', t: 'Celý účet den po dni', f: 'customer', p: 'den', k: ['customer.id'], a: M },
  { n: 'kampane_den', t: 'Kampaně den po dni: zobrazení, kliky, útrata, konverze, podíl zobrazení', f: 'campaign', p: 'den', k: ['campaign.id'], a: [...CAMP, 'campaign.status', ...M, ...SHARE] },
  { n: 'kampane_zarizeni_mesic', t: 'Kampaně podle zařízení (mobil / počítač / tablet) po měsících', f: 'campaign', p: 'mesic', k: ['campaign.id', 'segments.device'], a: [...CAMP, ...M] },
  { n: 'kampane_sit_mesic', t: 'Kampaně podle sítě (vyhledávání, partneři, obsahová síť, YouTube) po měsících', f: 'campaign', p: 'mesic', k: ['campaign.id', 'segments.ad_network_type'], a: [...CAMP, ...M] },
  { n: 'kampane_hodiny_rok', t: 'Kampaně podle dne v týdnu a hodiny (součet za rok)', f: 'campaign', p: 'rok', k: ['campaign.id', 'segments.day_of_week', 'segments.hour'], a: [...CAMP, ...M.slice(0, 5)] },
  { n: 'kampane_konverze_mesic', t: 'Jaké konverze kampaně přinesly (podle konverzní akce) po měsících', f: 'campaign', p: 'mesic', k: ['campaign.id', 'segments.conversion_action_name'],
    a: [...CAMP, 'segments.conversion_action_category', 'metrics.conversions', 'metrics.conversions_value', 'metrics.all_conversions', 'metrics.all_conversions_value'] },
  { n: 'sestavy_mesic', t: 'Reklamní sestavy po měsících', f: 'ad_group', p: 'mesic', k: ['ad_group.id', 'campaign.id'], a: [...GROUP, 'ad_group.status', ...M] },
  { n: 'klicova_slova_mesic', t: 'Klíčová slova po měsících (i skóre kvality)', f: 'keyword_view', p: 'mesic', k: ['ad_group_criterion.criterion_id', 'ad_group.id', 'campaign.id'],
    a: [...GROUP, ...pre('ad_group_criterion', 'keyword.text keyword.match_type status quality_info.quality_score'), ...M, ...SHARE.slice(0, 3)] },
  { n: 'hledane_vyrazy_mesic', t: 'Co lidé skutečně hledali (hledané výrazy) po měsících', f: 'search_term_view', p: 'mesic', k: ['search_term_view.search_term', 'ad_group.id', 'campaign.id'],
    a: [...GROUP, 'search_term_view.status', 'segments.search_term_match_type', ...M] },
  { n: 'inzeraty_mesic', t: 'Inzeráty po měsících', f: 'ad_group_ad', p: 'mesic', k: ['ad_group_ad.ad.id', 'ad_group.id', 'campaign.id'], a: [...GROUP, 'ad_group_ad.ad.type', 'ad_group_ad.status', ...M] },
  { n: 'texty_a_obrazky_v_inzeratech_rok', t: 'Jak si vedly jednotlivé nadpisy, popisky a obrázky v inzerátech', f: 'ad_group_ad_asset_view', p: 'rok',
    k: pre('ad_group_ad_asset_view', 'ad_group_ad asset field_type'), a: [...GROUP, 'campaign.id', 'ad_group.id', ...pre('ad_group_ad_asset_view', 'performance_label enabled'), ...M.slice(0, 5)] },
  { n: 'skupiny_podkladu_mesic', t: 'Performance Max — skupiny podkladů po měsících', f: 'asset_group', p: 'mesic', k: ['asset_group.id', 'campaign.id'], a: [...CAMP, 'asset_group.name', 'asset_group.status', ...M] },
  { n: 'mista_cileni_rok', t: 'Odkud byly kliky — podle cílených míst (kraj, město)', f: 'geographic_view', p: 'rok', k: [...pre('geographic_view', 'country_criterion_id location_type'), 'campaign.id'],
    a: [...CAMP, 'segments.geo_target_region', 'segments.geo_target_city', ...M] },
  { n: 'mista_uzivatelu_rok', t: 'Kde lidé skutečně byli (kraj, město)', f: 'user_location_view', p: 'rok', k: [...pre('user_location_view', 'country_criterion_id targeting_location'), 'campaign.id'],
    a: [...CAMP, 'segments.geo_target_region', 'segments.geo_target_city', ...M] },
  { n: 'vek_rok', t: 'Výsledky podle věku', f: 'age_range_view', p: 'rok', k: ['ad_group_criterion.age_range.type', 'ad_group.id', 'campaign.id'], a: [...GROUP, ...M] },
  { n: 'pohlavi_rok', t: 'Výsledky podle pohlaví', f: 'gender_view', p: 'rok', k: ['ad_group_criterion.gender.type', 'ad_group.id', 'campaign.id'], a: [...GROUP, ...M] },
  { n: 'vstupni_stranky_rok', t: 'Vstupní stránky webu', f: 'landing_page_view', p: 'rok', k: ['landing_page_view.unexpanded_final_url', 'campaign.id'], a: [...CAMP, ...M] },
  { n: 'umisteni_rok', t: 'Weby, aplikace a kanály, kde se reklama zobrazila (obsahová síť, YouTube)', f: 'group_placement_view', p: 'rok', k: [...pre('group_placement_view', 'placement placement_type'), 'campaign.id'],
    a: [...CAMP, ...pre('group_placement_view', 'display_name target_url'), ...M] },
  { n: 'publika_kampane_rok', t: 'Výsledky podle publik (úroveň kampaně)', f: 'campaign_audience_view', p: 'rok', k: ['campaign_criterion.criterion_id', 'campaign.id'], a: [...CAMP, 'campaign_criterion.type', 'campaign_criterion.display_name', ...M] },
  { n: 'publika_sestavy_rok', t: 'Výsledky podle publik (úroveň sestavy)', f: 'ad_group_audience_view', p: 'rok', k: ['ad_group_criterion.criterion_id', 'ad_group.id', 'campaign.id'], a: [...GROUP, 'ad_group_criterion.type', 'ad_group_criterion.display_name', ...M] },
  { n: 'produkty_rok', t: 'Nákupy Google — produkty', f: 'shopping_performance_view', p: 'rok', k: ['segments.product_item_id', 'campaign.id'], a: [...CAMP, 'segments.product_title', ...M] },
  { n: 'videa_rok', t: 'Videoreklamy', f: 'video', p: 'rok', k: ['video.id', 'campaign.id'], a: [...CAMP, 'video.title', 'video.duration_millis', 'metrics.video_trueview_views', ...M.slice(0, 5)] },
  ...MORE_STATS,
]

/** Dnešní stav účtu: nastavení, texty a podklady (včetně odstraněných). */
export const STATE = [
  { n: 'ucet', t: 'Nastavení účtu', f: 'customer', k: ['customer.id'], a: pre('customer', 'descriptive_name currency_code time_zone manager test_account status auto_tagging_enabled tracking_url_template final_url_suffix optimization_score conversion_tracking_setting.conversion_tracking_status') },
  { n: 'kampane', t: 'Všechny kampaně a jejich nastavení (i odstraněné)', f: 'campaign', k: ['campaign.id'], a: [...pre('campaign', 'name status serving_status primary_status advertising_channel_type advertising_channel_sub_type bidding_strategy_type bidding_strategy start_date_time end_date_time campaign_budget network_settings.target_google_search network_settings.target_search_network network_settings.target_content_network network_settings.target_partner_search_network geo_target_type_setting.positive_geo_target_type geo_target_type_setting.negative_geo_target_type target_cpa.target_cpa_micros target_roas.target_roas maximize_conversions.target_cpa_micros maximize_conversion_value.target_roas manual_cpc.enhanced_cpc_enabled target_spend.cpc_bid_ceiling_micros tracking_url_template final_url_suffix optimization_score labels'), ...MORE_CAMPAIGN,
    ...pre('campaign_budget', 'name amount_micros period explicitly_shared')] },
  { n: 'rozpocty', t: 'Rozpočty kampaní (dnešní výše)', f: 'campaign_budget', k: ['campaign_budget.id'], a: pre('campaign_budget', 'name amount_micros total_amount_micros status delivery_method period explicitly_shared reference_count recommended_budget_amount_micros') },
  { n: 'strategie_nabidek', t: 'Sdílené strategie nabídek', f: 'bidding_strategy', k: ['bidding_strategy.id'], a: pre('bidding_strategy', 'name type status campaign_count target_cpa.target_cpa_micros target_roas.target_roas') },
  { n: 'sestavy', t: 'Reklamní sestavy', f: 'ad_group', k: ['ad_group.id', 'campaign.id'], a: [...CAMP, ...pre('ad_group', 'name status type cpc_bid_micros cpm_bid_micros target_cpa_micros target_roas tracking_url_template final_url_suffix')] },
  { n: 'inzeraty', t: 'Všechny inzeráty — nadpisy, popisky, odkazy, obrázky', f: 'ad_group_ad', k: ['ad_group_ad.ad.id', 'ad_group.id', 'campaign.id'], a: [...GROUP, ...pre('ad_group_ad', 'status ad_strength policy_summary.approval_status'),
    ...pre('ad_group_ad.ad', 'type name final_urls final_mobile_urls display_url tracking_url_template added_by_google_ads responsive_search_ad.headlines responsive_search_ad.descriptions responsive_search_ad.path1 responsive_search_ad.path2 expanded_text_ad.headline_part1 expanded_text_ad.headline_part2 expanded_text_ad.headline_part3 expanded_text_ad.description expanded_text_ad.description2 expanded_text_ad.path1 expanded_text_ad.path2 text_ad.headline text_ad.description1 text_ad.description2 expanded_dynamic_search_ad.description expanded_dynamic_search_ad.description2 responsive_display_ad.headlines responsive_display_ad.long_headline responsive_display_ad.descriptions responsive_display_ad.business_name responsive_display_ad.call_to_action_text responsive_display_ad.marketing_images responsive_display_ad.square_marketing_images responsive_display_ad.logo_images responsive_display_ad.youtube_videos legacy_responsive_display_ad.short_headline legacy_responsive_display_ad.long_headline legacy_responsive_display_ad.description legacy_responsive_display_ad.business_name legacy_responsive_display_ad.marketing_image image_ad.image_url image_ad.name image_ad.pixel_width image_ad.pixel_height video_responsive_ad.headlines video_responsive_ad.descriptions video_responsive_ad.videos')] },
  { n: 'klicova_slova_a_cileni_sestav', t: 'Klíčová slova (i vylučující), nabídky, skóre kvality a další cílení sestav', f: 'ad_group_criterion', k: ['ad_group_criterion.criterion_id', 'ad_group.id', 'campaign.id'], a: [...GROUP,
    ...pre('ad_group_criterion', 'type status negative display_name keyword.text keyword.match_type cpc_bid_micros effective_cpc_bid_micros final_urls approval_status system_serving_status quality_info.quality_score quality_info.creative_quality_score quality_info.post_click_quality_score quality_info.search_predicted_ctr position_estimates.first_page_cpc_micros position_estimates.top_of_page_cpc_micros placement.url user_list.user_list age_range.type gender.type webpage.criterion_name')] },
  { n: 'cileni_kampani', t: 'Cílení kampaní: místa, jazyky, časy, zařízení, vylučující slova', f: 'campaign_criterion', k: ['campaign_criterion.criterion_id', 'campaign.id'], a: [...CAMP,
    ...pre('campaign_criterion', 'type status negative bid_modifier display_name keyword.text keyword.match_type location.geo_target_constant language.language_constant proximity.address.city_name proximity.radius proximity.radius_units ad_schedule.day_of_week ad_schedule.start_hour ad_schedule.start_minute ad_schedule.end_hour ad_schedule.end_minute device.type placement.url user_list.user_list')] },
  { n: 'seznamy_vylucujicich', t: 'Sdílené seznamy vylučujících slov', f: 'shared_set', k: ['shared_set.id'], a: pre('shared_set', 'name type status member_count reference_count') },
  { n: 'seznamy_vylucujicich_slova', t: 'Slova ve sdílených seznamech', f: 'shared_criterion', k: ['shared_criterion.criterion_id', 'shared_set.id'], a: ['shared_set.name', ...pre('shared_criterion', 'type keyword.text keyword.match_type')] },
  { n: 'seznamy_vylucujicich_kampane', t: 'Které kampaně seznamy používají', f: 'campaign_shared_set', k: ['campaign.id', 'shared_set.id'], a: ['campaign.name', 'shared_set.name', 'campaign_shared_set.status'] },
  { n: 'podklady', t: 'Podklady: texty, obrázky, videa, odkazy na podstránky, popisky', f: 'asset', k: ['asset.id'], a: pre('asset', 'name type source final_urls text_asset.text image_asset.full_size.url image_asset.full_size.width_pixels image_asset.full_size.height_pixels image_asset.file_size image_asset.mime_type youtube_video_asset.youtube_video_id youtube_video_asset.youtube_video_title sitelink_asset.link_text sitelink_asset.description1 sitelink_asset.description2 callout_asset.callout_text structured_snippet_asset.header structured_snippet_asset.values call_asset.phone_number call_asset.country_code promotion_asset.promotion_target price_asset.type lead_form_asset.headline policy_summary.approval_status') },
  { n: 'podklady_kampani', t: 'Podklady připojené ke kampaním', f: 'campaign_asset', k: ['campaign.id', 'asset.id', 'campaign_asset.field_type'], a: ['campaign.name', 'asset.name', 'asset.type', 'campaign_asset.status', 'campaign_asset.source'] },
  { n: 'podklady_sestav', t: 'Podklady připojené k sestavám', f: 'ad_group_asset', k: ['ad_group.id', 'asset.id', 'ad_group_asset.field_type'], a: ['ad_group.name', 'campaign.id', 'asset.name', 'asset.type', 'ad_group_asset.status', 'ad_group_asset.source'] },
  { n: 'podklady_uctu', t: 'Podklady připojené k celému účtu', f: 'customer_asset', k: ['asset.id', 'customer_asset.field_type'], a: ['asset.name', 'asset.type', 'customer_asset.status', 'customer_asset.source'] },
  { n: 'skupiny_podkladu', t: 'Performance Max — skupiny podkladů', f: 'asset_group', k: ['asset_group.id', 'campaign.id'], a: ['campaign.name', ...pre('asset_group', 'name status primary_status final_urls final_mobile_urls path1 path2 ad_strength')] },
  { n: 'skupiny_podkladu_obsah', t: 'Performance Max — co je ve skupinách (texty, obrázky, videa) a hodnocení', f: 'asset_group_asset', k: ['asset_group.id', 'asset.id', 'asset_group_asset.field_type'], a: ['asset_group.name', 'campaign.id', 'asset.name', 'asset.type', ...pre('asset_group_asset', 'status primary_status source')] },
  { n: 'skupiny_podkladu_signaly', t: 'Performance Max — signály (témata vyhledávání, publika)', f: 'asset_group_signal', k: ['asset_group_signal.resource_name', 'asset_group.id'], a: ['asset_group.name', 'asset_group_signal.search_theme.text', 'asset_group_signal.audience.audience'] },
  { n: 'konverzni_akce', t: 'Konverzní akce (co se počítá jako výsledek a s jakou hodnotou)', f: 'conversion_action', k: ['conversion_action.id'], a: pre('conversion_action', 'name type category status origin counting_type primary_for_goal include_in_conversions_metric click_through_lookback_window_days view_through_lookback_window_days value_settings.default_value value_settings.default_currency_code value_settings.always_use_default_value attribution_model_settings.attribution_model') },
  { n: 'seznamy_uzivatelu', t: 'Seznamy uživatelů (remarketing)', f: 'user_list', k: ['user_list.id'], a: pre('user_list', 'name type description membership_status membership_life_span size_for_search size_for_display eligible_for_search eligible_for_display') },
  { n: 'publika', t: 'Publika', f: 'audience', k: ['audience.id'], a: pre('audience', 'name status description') },
  { n: 'stitky', t: 'Štítky', f: 'label', k: ['label.id'], a: ['label.name', 'label.status'] },
  { n: 'stitky_kampani', t: 'Štítky u kampaní', f: 'campaign_label', k: ['campaign.id', 'label.id'], a: ['campaign.name', 'label.name'] },
  { n: 'nazvy_jazyku', t: 'Číselník jazyků (k cílení kampaní)', f: 'language_constant', k: ['language_constant.id'], a: ['language_constant.code', 'language_constant.name'] },
  { n: 'rozpocty_uctu', t: 'Rozpočty účtu (fakturační limity)', f: 'account_budget', k: ['account_budget.id'], a: pre('account_budget', 'name status approved_spending_limit_micros adjusted_spending_limit_micros amount_served_micros approved_start_date_time approved_end_date_time purchase_order_number') },
  { n: 'doporuceni', t: 'Dnešní doporučení Googlu', f: 'recommendation', k: ['recommendation.resource_name'], a: pre('recommendation', 'type campaign ad_group dismissed') },
  { n: 'zmeny_30_dni', t: 'Kdo co změnil za posledních 30 dní (starší historii změn Google přes rozhraní nevydává)', f: 'change_event', recent: ['change_event.change_date_time', 29], k: ['change_event.change_date_time', 'change_event.change_resource_type'],
    a: pre('change_event', 'change_resource_name resource_change_operation client_type user_email changed_fields old_resource new_resource campaign ad_group') },
  { n: 'zmeny_90_dni', t: 'Co se změnilo za posledních 90 dní (bez podrobností)', f: 'change_status', recent: ['change_status.last_change_date_time', 89], k: ['change_status.last_change_date_time', 'change_status.resource_type'],
    a: pre('change_status', 'resource_status campaign ad_group') },
  ...MORE_STATE,
]
