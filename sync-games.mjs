import fs from 'node:fs';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';

const DEV_ID = '7267278986585366626';
const FALLBACK_IDS = [
  'com.redsun.bts2trucksimulator',
  'com.redsun.btstruckmanager',
  'com.redsun.mazeb',
  'com.redsun.rackivo'
];
const validId = id => typeof id === 'string' && /^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+$/.test(id);
// Google Play can return HTML, HTML entities, or entities escaped twice.
const entities = {
  amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ',
  ndash:'–', mdash:'—', hellip:'…', lsquo:'‘', rsquo:'’',
  ldquo:'“', rdquo:'”', bull:'•', middot:'·', copy:'©', reg:'®',
  ccedil:'ç', Ccedil:'Ç', ouml:'ö', Ouml:'Ö', uuml:'ü', Uuml:'Ü',
  aacute:'á', eacute:'é', Eacute:'É', ecirc:'ê', agrave:'à',
  ocirc:'ô', szlig:'ß', trade:'™'
};
function decodeEntities(value) {
  let output = typeof value === 'string' ? value : '';
  for (let pass = 0; pass < 3; pass++) {
    const decoded = output.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, entity) => {
      if (entity[0] !== '#') return Object.hasOwn(entities,entity) ? entities[entity] : match;
      const hex = entity[1]?.toLowerCase() === 'x';
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ' ';
    });
    if (decoded === output) break;
    output = decoded;
  }
  return output;
}
function shorten(text, max) {
  if (text.length <= max) return text;
  const chunk = text.slice(0,max-1);
  const lastSentence = Math.max(chunk.lastIndexOf('. '), chunk.lastIndexOf('! '), chunk.lastIndexOf('? '));
  if (lastSentence >= Math.floor(max*0.68)) return chunk.slice(0,lastSentence+1);
  const lastSpace = chunk.lastIndexOf(' ');
  return (lastSpace > 0 ? chunk.slice(0,lastSpace) : chunk).trimEnd() + '…';
}
function clean(s, max = 220) {
  const text = decodeEntities(s)
    .replace(/<!--[^]*?-->/g,' ')
    .replace(/<(script|style)\b[^>]*>[^]*?<\/\1\s*>/gi,' ')
    .replace(/<\s*br\b[^>]*>|<\s*\/?(?:p|div|li|ul|ol|h[1-6])\b[^>]*>/gi,'\n')
    .replace(/<\/?[a-z][^>]*>/gi,'')
    .replace(/[\t\r\f\v]+/g,' ')
    .split(/\n+/).map(x => x.trim()).filter(Boolean)
    .reduce((result,line) => result ? result + (/[.!?…;:–—]$/.test(result) ? ' ' : '. ') + line : line, '')
    .replace(/\s+/g,' ').trim();
  return shorten(text,max);
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const trans = (tr, en) => 'data-tr="' + esc(tr) + '" data-en="' + esc(en) + '"';
const langText = (a, b, fallback) => [a || b || fallback, b || a || fallback];
const boot = s => shorten(decodeEntities(s).replace(/\s+/g,' ').trim(),120);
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
function sanitizeOldCard(card) {
  return card.replace(/<p data-tr="([^"]*)" data-en="([^"]*)">[^]*?<\/p>/, (match,tr,en) => {
    const trText = clean(tr), enText = clean(en);
    if (!trText && !enText) return match;
    const [a,b] = langText(trText,enText,'');
    return '<p ' + trans(a,b) + '>' + esc(a) + '</p>';
  });
}
function renderCard(id, tr, en, old) {
  const [titleTR,titleEN] = langText(boot(tr?.title), boot(en?.title), id);
  const [summaryTR,summaryEN] = langText(clean(tr?.summary), clean(en?.summary), '');
  // If neither locale includes a usable description, keep the old card.
  if (!summaryTR && old) return sanitizeOldCard(old);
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
  const newCards = ids.map(id => found.has(id) ? renderCard(id,tr.get(id),en.get(id),old.get(id)) : sanitizeOldCard(old.get(id)));
  // No deletion based solely on a temporary missing/region-specific result.
  const content = '\n      ' + newCards.join('\n      ');
  const replacement = m[1] + content + m[3];
  return { html: html.slice(0,m.index) + replacement + html.slice(m.index+m[0].length), found:found.size, retained:ids.length, added:ids.filter(id => !old.has(id)) };
}
async function fetchList(gplay,lang,country) {
  let timer;
  try {
    const list = await Promise.race([
      gplay.developer({devId:DEV_ID,lang,country,num:100,throttle:1,requestOptions:{timeout:{request:10000},retry:{limit:0}}}),
      new Promise((_,reject) => { timer = setTimeout(() => reject(new Error('timeout')), 12000); })
    ]);
    const valid = validApps(list);
    if (!valid.length) console.warn(`::warning::Google Play ${lang}/${country} bos sonuc dondu.`);
    return valid;
  } catch(e) {
    console.warn(`::warning::Google Play ${lang}/${country} okunamadi; bulunan diger kayitlar kullanilacak.`);
    return [];
  } finally { clearTimeout(timer); }
}
// Optional detail enrichment: an unavailable app or locale never erases cached content.
async function enrichDetails(gplay, result, tr, en, filename = 'game-details.json') {
  const deadline = Date.now() + 120_000;
  const cached = fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8')) : {};
  if (!cached || typeof cached !== 'object' || Array.isArray(cached)) throw new Error('Gecersiz detay onbellegi');
  const found = new Set([...tr, ...en].map(a => a.appId));
  const ids = [...result.html.matchAll(/<article class="game">[\s\S]*?<\/article>/g)].map(m => idFromCard(m[0]));
  const next = {};
  for (const id of ids) {
    const previous = cached[id] || {};
    next[id] = {...previous};
    if (!found.has(id)) continue;
    for (const [lang,country] of [['tr','tr'],['en','us']]) {
      if (Date.now() >= deadline) break;
      let timer;
      try {
        const app = await Promise.race([
          gplay.app({appId:id,lang,country,throttle:1,requestOptions:{timeout:{request:7000},retry:{limit:0}}}),
          new Promise((_,reject) => { timer = setTimeout(() => reject(new Error('timeout')), 8000); })
        ]);
        if (app?.appId !== id || (/^\d+$/.test(String(app.developerId ?? '')) && String(app.developerId) !== DEV_ID)) continue;
        const description = clean(app.description, 4000);
        const screenshots = (Array.isArray(app.screenshots) ? app.screenshots : []).map(safeIcon).filter(Boolean).slice(0,6);
        if (description) next[id][lang] = {description, screenshots: screenshots.length ? screenshots : (previous[lang]?.screenshots || [])};
      } catch {
        console.warn(`::warning::${id} ${lang} detaylari okunamadi; onbellek korunuyor.`);
      } finally { clearTimeout(timer); }
    }
    // Google Play sometimes returns the same fallback locale twice.
    // Preserve known translations instead of replacing them with duplicates.
    if (next[id].tr?.description && next[id].tr.description === next[id].en?.description &&
        previous.tr?.description && previous.en?.description && previous.tr.description !== previous.en.description) {
      const same = next[id].tr.description;
      const keep = lang => ({...previous[lang],screenshots:next[id][lang]?.screenshots || previous[lang].screenshots || []});
      if (same === previous.en.description) next[id].tr = keep('tr');
      else if (same === previous.tr.description) next[id].en = keep('en');
      else { next[id].tr = keep('tr'); next[id].en = keep('en'); }
    }
  }
  const json = JSON.stringify(next, null, 2) + '\n';
  if (!fs.existsSync(filename) || fs.readFileSync(filename,'utf8') !== json) fs.writeFileSync(filename,json,'utf8');
}
async function selfTest() {
  const html = fs.readFileSync('index.html','utf8');
  const fake = [
    {appId:FALLBACK_IDS[0],title:'Test & <truck>',summary:'Sürüşü öğren<br>Dokuz eğitim dersi. BTS Truck Manager&#39;da &amp; test &lt;br&gt; ve daha fazlası.',icon:'https://play-lh.googleusercontent.com/test',developerId:DEV_ID},
    {appId:'com.redsun.testnew',title:'New <game>',summary:'A & B',icon:'javascript:alert(1)',developerId:DEV_ID}
  ];
  const r = updateHtml(html,fake,fake);
  assert.equal(r.added.length,1);
  assert.match(r.html,/com\.redsun\.testnew/);
  assert.match(r.html,/Test &amp; &lt;truck&gt;/);
  assert.ok(!r.html.includes('javascript:alert(1)'));
  assert.match(r.html,/Sürüşü öğren\. Dokuz eğitim dersi\. BTS Truck Manager&#39;da &amp; test\. ve daha fazlası\./);
  const firstCard = [...r.html.matchAll(/<article class="game">[\s\S]*?<\/article>/g)].map(m=>m[0]).find(c=>idFromCard(c)===FALLBACK_IDS[0]);
  assert.ok(firstCard && !firstCard.includes('&lt;br&gt;') && !firstCard.includes('&amp;#39;'));
  for (const match of r.html.matchAll(/<p data-tr="([^"]*)" data-en="([^"]*)">/g)) {
    assert.ok(!match[0].includes('&lt;br&gt;') && !match[0].includes('&amp;#39;'));
  }
  assert.equal(clean('Merhaba&lt;br /&gt;BTS&#39;de &amp;amp; test'),"Merhaba. BTS'de & test");
  assert.equal(clean('Bir <b>kelime</b> ve &#x15F;'), 'Bir kelime ve ş');
  assert.ok(clean('uzun '.repeat(100)).length <= 220);
  assert.ok(clean('uzun '.repeat(100)).endsWith('…'));
  assert.ok(r.html.includes(FALLBACK_IDS[1]) && r.html.includes(FALLBACK_IDS[2]));
  assert.ok(r.html.includes('redsungamedevelop@gmail.com'));
  assert.equal(updateHtml(r.html,fake,fake).html,r.html);
  assert.throws(() => updateHtml(html,[],[]));
  assert.throws(() => updateHtml(html,[{appId:'com.unrelated.app',title:'Other'}],[]));
  assert.equal(safeIcon('https://googleusercontent.com.evil.example/x'),'');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'redsun-details-'));
  try {
    const file = path.join(dir,'cache.json');
    const id = FALLBACK_IDS[0];
    const seed = {[id]:{tr:{description:'Türkçe önceki',screenshots:[]},en:{description:'English previous',screenshots:[]}}};
    fs.writeFileSync(file,JSON.stringify(seed));
    await enrichDetails({app:async()=>{throw new Error('offline');}},r,[fake[0]],[],file);
    assert.deepEqual(JSON.parse(fs.readFileSync(file))[id],seed[id]);
    await enrichDetails({app:async({appId,lang})=>({appId,developerId:DEV_ID,description:lang==='tr'?'Yeni bilgi':'New information',screenshots:['https://play-lh.googleusercontent.com/valid','javascript:alert(1)']})},r,[fake[0]],[],file);
    const saved=JSON.parse(fs.readFileSync(file))[id];
    assert.equal(saved.en.description,'New information');
    assert.equal(saved.en.screenshots.length,1);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
  console.log('Kendi kendine test: PASSED');
}
if (process.argv.includes('--self-test')) {
  await selfTest();
} else {
  const {default:gplay} = await import('google-play-scraper');
  const tr = await fetchList(gplay,'tr','tr');
  const en = await fetchList(gplay,'en','tr');
  // The US list catches additional public listings not visible in Turkey.
  const extra = await fetchList(gplay,'en','us');
  const mergedEN = [...new Map([...extra,...en].map(a=>[a.appId,a])).values()];
  const original = fs.readFileSync('index.html','utf8');
  const result = updateHtml(original,tr,mergedEN);
  await enrichDetails(gplay,result,tr,mergedEN);
  if (result.html !== original) fs.writeFileSync('index.html',result.html,'utf8');
  console.log(`Google Play: ${result.found} oyun bulundu; toplam ${result.retained} kart; yeni: ${result.added.join(', ') || 'yok'}`);
  // All writes above are synchronous. Flush logs and exit the CLI explicitly:
  // timed-out third-party scraper calls can otherwise leave pending handles alive.
  await Promise.all([process.stdout,process.stderr].map(stream => new Promise(resolve => stream.write('',resolve))));
  process.exit(0);
}
