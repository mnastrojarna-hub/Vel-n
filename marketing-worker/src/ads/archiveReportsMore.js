// Záloha historie Google Ads — doplněk přehledů (2026-12-27): Performance Max do hloubky a měření konverzí.
// Stejný zápis jako v archiveReports.js (n, t, f, k, a, p); pole z `a`, která Google odmítne, se vynechají.
const NUM = ['impressions', 'clicks', 'cost_micros', 'conversions', 'conversions_value', 'all_conversions'].map((x) => `metrics.${x}`)
const CAMP = ['campaign.name', 'campaign.advertising_channel_type']
const CONV = ['segments.conversion_action_category', 'metrics.conversions', 'metrics.conversions_value', 'metrics.all_conversions', 'metrics.all_conversions_value']
const pre = (p, list) => list.split(' ').map((x) => `${p}.${x}`)

/** Další nastavení kampaně: co si Google smí tvořit a měnit sám (texty, obrázky, videa, cílové stránky). */
export const MORE_CAMPAIGN = pre('campaign', 'asset_automation_settings brand_guidelines_enabled keyword_match_type ai_max_setting.enable_ai_max performance_max_upgrade.status '
  + 'text_guidelines.term_exclusions text_guidelines.messaging_restrictions url_custom_parameters')

export const MORE_STATS = [
  { n: 'hledane_vyrazy_vsech_kampani_mesic', t: 'Co lidé hledali u všech kampaní včetně Performance Max, po měsících', f: 'campaign_search_term_view', p: 'mesic',
    k: ['campaign_search_term_view.search_term', 'campaign.id'], a: [...CAMP, ...NUM] },
  { n: 'skupiny_podkladu_obsah_cisla_rok', t: 'Performance Max — jak si vedl každý nadpis, popisek, obrázek a video', f: 'asset_group_asset', p: 'rok',
    k: ['asset_group.id', 'asset.id', 'asset_group_asset.field_type'], a: ['campaign.id', 'asset_group.name', 'asset.name', 'asset.type', 'asset_group_asset.status', 'asset_group_asset.source', ...NUM] },
  { n: 'umisteni_performance_max_rok', t: 'Performance Max — weby, aplikace a kanály, kde se reklama zobrazila (jen počty zobrazení)', f: 'performance_max_placement_view', p: 'rok',
    k: [...pre('performance_max_placement_view', 'placement placement_type'), 'campaign.id'], a: ['campaign.name', ...pre('performance_max_placement_view', 'display_name target_url'), 'metrics.impressions'] },
  { n: 'ucet_konverze_den', t: 'Konverze celého účtu den po dni podle konverzní akce (kdy která přestala chodit)', f: 'customer', p: 'den',
    k: ['customer.id', 'segments.conversion_action_name'], a: CONV },
  { n: 'kampane_konverze_sit_mesic', t: 'Konverze kampaní podle konverzní akce a sítě po měsících', f: 'campaign', p: 'mesic',
    k: ['campaign.id', 'segments.conversion_action_name', 'segments.ad_network_type'], a: [...CAMP, ...CONV] },
  { n: 'mista_konverze_rok', t: 'Kde lidé byli podle konverzní akce (kraj, město)', f: 'user_location_view', p: 'rok',
    k: [...pre('user_location_view', 'country_criterion_id targeting_location'), 'campaign.id', 'segments.conversion_action_name'], a: [...CAMP, 'segments.geo_target_region', 'segments.geo_target_city', ...CONV] },
]

export const MORE_STATE = [
  { n: 'cile_konverzi_uctu', t: 'Které druhy konverzí účet používá k řízení nabídek', f: 'customer_conversion_goal', k: pre('customer_conversion_goal', 'category origin'), a: ['customer_conversion_goal.biddable'] },
  { n: 'cile_konverzi_kampani', t: 'Které druhy konverzí řídí nabídky jednotlivých kampaní', f: 'campaign_conversion_goal', k: ['campaign.id', ...pre('campaign_conversion_goal', 'category origin')],
    a: ['campaign.name', 'campaign_conversion_goal.biddable'] },
  { n: 'automaticka_doporuceni', t: 'Doporučení, která si Google smí zavádět sám', f: 'recommendation_subscription', k: ['recommendation_subscription.type'],
    a: pre('recommendation_subscription', 'status create_date_time modify_date_time') },
]
