// ===== mkt-admin/test.ts =====
// Zkoušky spojení pro Velín (jen čtení): Meta (Facebook stránka + Instagram účet), YouTube (kanál),
// GitHub (workflow pracovníka). Vrací { success, ok, lines: [text] } — texty jdou rovnou obsluze.
import { apiError, call, env } from '../_shared/mkt/core.ts';
import { githubHeaders, workflowUrl } from './kick.ts';
import { graph, youtubeToken } from '../_shared/mkt/net.ts';
import { clean } from './mediaLib.ts';
export async function testService(s, service) {
  const lines = [];
  let ok = true;
  const fail = (t)=>{
    ok = false;
    lines.push(`✗ ${t}`);
  };
  const pub = s.publish;
  if (service === 'meta') {
    if (!env('MKT_META_TOKEN')) return {
      success: true,
      ok: false,
      lines: [
        '✗ Chybí přístup MKT_META_TOKEN.'
      ]
    };
    const pageId = String(pub.facebook?.page_id || '');
    const igId = String(pub.instagram?.ig_user_id || '');
    if (pageId) {
      const r = await call(graph(s, `${pageId}?fields=name,instagram_business_account&access_token=${encodeURIComponent(env('MKT_META_TOKEN'))}`));
      if (r.ok) {
        lines.push(`✓ Facebook stránka: ${r.data.name}`);
        const linked = r.data.instagram_business_account?.id;
        if (linked) lines.push(`✓ Propojený Instagram účet má ID ${linked}${igId && igId !== linked ? ' — ve Velínu je vyplněné jiné ID!' : ''}`);
        else lines.push('• Stránka nemá propojený Instagram účet (nebo token nemá oprávnění ho číst).');
      } else fail(`Facebook stránka ${pageId}: ${apiError(r)}`);
    } else lines.push('• ID Facebook stránky není vyplněné.');
    if (igId) {
      const r = await call(graph(s, `${igId}?fields=username,media_count&access_token=${encodeURIComponent(env('MKT_META_TOKEN'))}`));
      if (r.ok) lines.push(`✓ Instagram: @${r.data.username} (${r.data.media_count} příspěvků)`);
      else fail(`Instagram účet ${igId}: ${apiError(r)}`);
    } else lines.push('• ID Instagram účtu není vyplněné.');
    // co token vidí (jen čte, jen názvy): stránky, ke kterým má přístup, a stránky firemního portfolia
    const tok = encodeURIComponent(env('MKT_META_TOKEN'));
    const names = (r)=>(r.data.data || []).map((p)=>String(p.name || p.id)).slice(0, 40);
    const show = (label, r)=>lines.push(r.ok ? `• ${label} (${names(r).length}): ${names(r).join(', ') || 'žádná'}` : `• ${label}: nepodařilo se načíst — ${clean(apiError(r))}`);
    show('Stránky, ke kterým má token přístup', await call(graph(s, `me/accounts?fields=name&limit=100&access_token=${tok}`)));
    const acc = await call(graph(s, `me/adaccounts?fields=business{id,name}&limit=50&access_token=${tok}`));
    const biz = new Map();
    for (const a of acc.data.data || []){
      const b = a.business;
      if (b?.id) biz.set(String(b.id), String(b.name || ''));
    }
    for (const [id, name] of [
      ...biz
    ].slice(0, 3)){
      show(`Firemní portfolio „${name}“ — vlastní stránky`, await call(graph(s, `${id}/owned_pages?fields=name&limit=100&access_token=${tok}`)));
      show(`Firemní portfolio „${name}“ — stránky sdílené od jiných`, await call(graph(s, `${id}/client_pages?fields=name&limit=100&access_token=${tok}`)));
    }
    return {
      success: true,
      ok,
      lines
    };
  }
  if (service === 'youtube') {
    const t = await youtubeToken();
    if (!t.ok) return {
      success: true,
      ok: false,
      lines: [
        `✗ ${t.error}`
      ]
    };
    const r = await call('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true', {
      headers: {
        Authorization: `Bearer ${t.token}`
      }
    });
    if (!r.ok) return {
      success: true,
      ok: false,
      lines: [
        `✗ YouTube: ${apiError(r)}`
      ]
    };
    const ch = (r.data.items || [])[0];
    if (!ch) return {
      success: true,
      ok: false,
      lines: [
        '✗ Účet nemá žádný YouTube kanál.'
      ]
    };
    return {
      success: true,
      ok: true,
      lines: [
        `✓ YouTube kanál: ${ch.snippet?.title} (${ch.statistics?.subscriberCount ?? '?'} odběratelů)`
      ]
    };
  }
  if (service === 'github') {
    if (!env('MKT_GITHUB_TOKEN')) return {
      success: true,
      ok: false,
      lines: [
        '✗ Chybí přístup MKT_GITHUB_TOKEN.'
      ]
    };
    const r = await call(workflowUrl(), {
      headers: githubHeaders()
    });
    if (r.ok) return {
      success: true,
      ok: true,
      lines: [
        `✓ Workflow pracovníka nalezen (${r.data.state}).`
      ]
    };
    return {
      success: true,
      ok: false,
      lines: [
        `✗ GitHub: ${apiError(r)} — workflow je v repozitáři až po sloučení do main.`
      ]
    };
  }
  return {
    success: false,
    error: 'unknown_service'
  };
}
