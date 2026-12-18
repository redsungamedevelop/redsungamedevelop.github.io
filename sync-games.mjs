import fs from 'node:fs';
import assert from 'node:assert/strict';

const DEV_ID = '7267278986585366626';
const FALLBACK_IDS = [
  'com.redsun.bts2trucksimulator',
  'com.redsun.btstruckmanager',
  'com.redsun.mazeb'
];
const validId = id => typeof id === 'string' && /^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+$/.test(id);
const clean = (s, max = 400) => typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const trans = (tr, en) => 'data-tr="' + esc(tr) + '" data-en="' + esc(en) + '"';
const langText = (a, b, fallback) => [a || b || fallback, b || a || fallback];
const boot = (s) => clean(s, 120);
const idFromCard = card => {
  const raw = /play\.google\.com\/store\/apps\/details\?id=([a-zA-Z0-9_.]+)/.exec(card)?.[1];
  return validId(raw) ? raw : null;
};
function safeIcon(raw) {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
    if (!['googleusercontent.com','ggpht.com'].some(base => host === base || host.endsWith('.' + base))) return '';
    return u.href;
  } catch { return ''; }
}
function validApps(list) {
  if (!Array.isArray(list) || !list.length) return [];
  return list.filter(a => {
    if (!a || !validId(a.appId) || !boot(a.title)) return false;
    // Reject an explicitly different numeric developer ID.
    const d = String(a.developerId ?? '');
    return !/^\d+$/.test(d) || d === DEV_ID;
  });
}
function existingCover(card) {
  // The current RedSun card markup separates the cover and the game-body.
  const match = card?.match(/<div class="cover\b[\s\S]*?(?=<div class="game-body">)/);
  return match ? match[0].trim() : '';
}
function existingTag(card) {
  return card?.match(/<div class="tag"[^>]*>[\s\S]*?<\/div>/)?.[0] || '<div class="tag">Android</div>';
}
function renderCard(id, tr, en, old) {
  const [titleTR,titleEN] = langText(boot(tr?.title), boot(en?.title), id);
  const [summaryTR,summaryEN] = langText(clean(tr?.summary), clean(en?.summary), '');
  // If neither locale includes a usable description, keep the old card.
  if (!summaryTR && old) return old;
  const descTR = summaryTR || 'Google Play üzerinden oyun hakkında bilgi al.';
  const descEN = summaryEN || 'Learn more about this game on Google Play.';
  const icon = safeIcon(tr?.icon) || safeIcon(en?.icon);
  const cover = icon ? `<div class="cover" style="background:linear-gradient(135deg,#272431,#15151e);align-items:center;justify-content:center;padding:18px">
          <img src="${esc(icon)}" alt="" width="140" height="140" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="width:140px;height:140px;max-width:100%;object-fit:contain;border-radius:22px;box-shadow:0 8px 28px #0006" onerror="this.style.visibility='hidden'">
          </div>` : existingCover(old) || `<div class="cover sim" aria-hidden="true"><div class="cover-title" ${trans(titleTR,titleEN)}>${esc(titleTR)}</div></div>`;
  return `<article class="game">
          ${cover}
          <div class="game-body">${existingTag(old)}<h3 ${trans(titleTR,titleEN)}>${esc(titleTR)}</h3><p ${trans(descTR,descEN)}>${esc(descTR)}</p><a class="btn play" href="https://play.google.com/store/apps/details?id=${esc(id)}" rel="noopener noreferrer" target="_blank"><span class="triangle" aria-hidden="true">▶</span><span data-tr="Google Play'de incele" data-en="View on Google Play">Google Play'de incele</span></a></div>
        </article>`;
}
function updateHtml(html, trList, enList) {
  // Only replace the game card region of the supplied RedSun index.
  const region = /(<div class="games">)([\s\S]*?)(\s*<\/div>\s*<\/section>)/g;
  const candidates = [...html.matchAll(region)];
  if (candidates.length !== 1) throw new Error('Oyun karti bolumu bulunamadi veya birden fazla: index.html degistirilmedi.');
  const m = candidates[0];
  const cards = [...m[2].matchAll(/<article class="game">[\s\S]*?<\/article>/g)].map(x => x[0]);
  if (!cards.length || m[2].replace(/<article class="game">[\s\S]*?<\/article>/g,'').trim()) throw new Error('Oyun karti yapisi degismis: index.html korunuyor.');
  const old = new Map();
  for (const card of cards) {
    const id = idFromCard(card);
    if (!id || old.has(id)) throw new Error('Mevcut kart kimligi eksik veya tekrarli.');
    old.set(id,card);
  }
  const tr = new Map(validApps(trList).map(a => [a.appId,a]));
  const en = new Map(validApps(enList).map(a => [a.appId,a]));
  const found = new Set([...tr.keys(),...en.keys()]);
  if (!found.size) throw new Error('Magaza bos veya erisilemiyor; mevcut oyunlar korundu.');
  // An unrelated or malformed discovery must never replace the list.
  if (![...old.keys(),...FALLBACK_IDS].some(id => found.has(id))) throw new Error('Bilinen oyunlarin hicbiri dogrulanamadi; listeye dokunulmadi.');
  const ids = [...old.keys(), ...[...found].filter(id => !old.has(id)).sort()];
  const newCards = ids.map(id => found.has(id) ? renderCard(id,tr.get(id),en.get(id),old.get(id)) : old.get(id));
  // No deletion based solely on a temporary missing/region-specific result.
  const content = '\n      ' + newCards.join('\n      ');
  const replacement = m[1] + content + m[3];
  return { html: html.slice(0,m.index) + replacement + html.slice(m.index+m[0].length), found:found.size, retained:ids.length, added:ids.filter(id => !old.has(id)) };
}
async function fetchList(gplay,lang,country) {
  try {
    const list = await gplay.developer({devId:DEV_ID,lang,country,num:100,throttle:1});
    const valid = validApps(list);
    if (!valid.length) console.warn(`::warning::Google Play ${lang}/${country} bos sonuc dondu.`);
    return valid;
  } catch(e) {
    console.warn(`::warning::Google Play ${lang}/${country} okunamadi; bulunan diger kayitlar kullanilacak.`);
    return [];
  }
}
function selfTest() {
  const html = fs.readFileSync('index.html','utf8');
  const fake = [
    {appId:FALLBACK_IDS[0],title:'Test & <truck>',summary:'Description "quoted"',icon:'https://play-lh.googleusercontent.com/test',developerId:DEV_ID},
    {appId:'com.redsun.testnew',title:'New <game>',summary:'A & B',icon:'javascript:alert(1)',developerId:DEV_ID}
  ];
  const r = updateHtml(html,fake,fake);
  assert.equal(r.added.length,1);
  assert.match(r.html,/com\.redsun\.testnew/);
  assert.match(r.html,/Test &amp; &lt;truck&gt;/);
  assert.ok(!r.html.includes('javascript:alert(1)'));
  assert.ok(r.html.includes(FALLBACK_IDS[1]) && r.html.includes(FALLBACK_IDS[2]));
  assert.ok(r.html.includes('redsungamedevelop@gmail.com'));
  assert.equal(updateHtml(r.html,fake,fake).html,r.html);
  assert.throws(() => updateHtml(html,[],[]));
  assert.throws(() => updateHtml(html,[{appId:'com.unrelated.app',title:'Other'}],[]));
  assert.equal(safeIcon('https://googleusercontent.com.evil.example/x'),'');
  console.log('Kendi kendine test: PASSED');
}
if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  const {default:gplay} = await import('google-play-scraper');
  const tr = await fetchList(gplay,'tr','tr');
  const en = await fetchList(gplay,'en','tr');
  // The US list catches additional public listings not visible in Turkey.
  const extra = await fetchList(gplay,'en','us');
  const mergedEN = [...new Map([...extra,...en].map(a=>[a.appId,a])).values()];
  const original = fs.readFileSync('index.html','utf8');
  const result = updateHtml(original,tr,mergedEN);
  if (result.html !== original) fs.writeFileSync('index.html',result.html,'utf8');
  console.log(`Google Play: ${result.found} oyun bulundu; toplam ${result.retained} kart; yeni: ${result.added.join(', ') || 'yok'}`);
}
