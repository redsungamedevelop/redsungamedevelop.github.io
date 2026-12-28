import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import os from 'node:os';

const BASE = 'https://redsungamedevelop.github.io';
const STUDIO = 'RedSun Game Develop';
const MARKER = '<!-- REDSUN:GENERATED GAME PAGE -->';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const unesc = s => String(s ?? '').replace(/&(?:amp|lt|gt|quot|apos|#39|#x27|#\d+);/gi, e => {
  const known = {'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&#x27;':"'"};
  if (known[e.toLowerCase()]) return known[e.toLowerCase()];
  const n = Number(e.slice(2,-1)); return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
});
const validId = s => /^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+$/.test(s);
const normalize = s => String(s || '').replace(/\s+/g,' ').trim();
const safeImage = s => {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      ['googleusercontent.com','ggpht.com'].some(h => u.hostname === h || u.hostname.endsWith('.'+h)) ? u.href : '';
  } catch { return ''; }
};
const fileFor = (id, lang) => `games/${id}${lang === 'en' ? '-en' : ''}.html`;
const absolute = (id, lang) => BASE + '/' + fileFor(id,lang);
const play = id => 'https://play.google.com/store/apps/details?id=' + id;
const jsonScript = obj => JSON.stringify(obj).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
function localized(card, tag, fallback='') {
  const m = card.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+tag+'>'));
  const opening = card.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>'))?.[0] || '';
  const get = lang => unesc(opening.match(new RegExp('data-'+lang+'="([^"]*)"'))?.[1] || m?.[1] || fallback);
  return {tr:normalize(get('tr')),en:normalize(get('en'))};
}
// Keep editorial card copy independent of Google Play's sometimes duplicated locale summaries.
const cardCopy = {
  'com.redsun.bts2trucksimulator': {
    tr:'Dokuz eğitim dersinde çekici sürmeyi, dorse bağlamayı ve geri manevrayla park etmeyi öğren. İstanbul’da farklı yükleri taşı ve kendi çekicini satın al.',
    en:'Learn truck driving, trailer coupling and reverse parking in nine training lessons. Haul different cargoes in Istanbul and buy your own tractor.'},
  'com.redsun.btstruckmanager': {
    tr:'Kendi lojistik şirketini kur. Teslimatları yönet, sürücüler kirala, kamyon filonu büyüt ve yeni bölgelere açıl.',
    en:'Build your own logistics company. Manage deliveries, hire drivers, grow your truck fleet and expand into new regions.'},
  'com.redsun.mazeb': {
    tr:'İç içe geçmiş okların çıkış yollarını doğru sırayla aç. Mantığını kullan, tahtayı temizle ve zorlu bulmacaları çöz.',
    en:'Free interlocking arrows in the right order. Use logic to clear the board and solve challenging puzzles.'},
  'com.redsun.catflex': {
    tr:'Sevimli kedi taşlarını 8×8 tahtaya yerleştir. Satırları ve sütunları temizle, sonraki hamlene yer aç ve kendi hızında oyna.',
    en:'Place cute cat-shaped tiles on an 8×8 board. Clear rows and columns, make room for your next move and play at your own pace.'},
  'com.redsun.rackivo': {
    tr:'Küçük bir depo çekicisini yönlendir. Koridorlardaki kasaları topla, rotanı planla ve doğru renkteki teslimat kapısına ulaş.',
    en:'Guide a small warehouse tug. Collect crates in the aisles, plan your route and reach the delivery gate of the matching color.'},
  'com.redsun.ziqat': {
    tr:'Orman temalı labirentlerde kaydırarak hareket et. Geçtiğin kareleri boya ve tüm boyanabilir alanları tamamlamak için rotanı planla.',
    en:'Swipe through forest-themed mazes. Paint the squares you pass and plan your route to color every paintable area.'},
  'com.redsun.basketivo': {
    tr:'Renkli bir süpermarkette market ürünlerini sırala ve eşleştir. Zorlu bulmacaları çöz, rafları düzenle ve keyifli eşleşmeler yap.',
    en:'Sort and match colorful groceries in a vibrant supermarket. Solve challenging puzzles and enjoy satisfying matches.'}
};
const fallbackCard = {
  tr:'Oyun hakkında daha fazla bilgi için Google Play veya oyun detayları sayfasını incele.',
  en:'Explore the game details or visit Google Play for more information.'
};
function looksLocalized(s, lang) {
  // Conservative check for unsolicited store data: use neutral copy instead of a wrong-language paragraph.
  const tr = (s.match(/\b(?:bir|ve|ile|için|oyun|oyunu|kendi|daha|olan|her|doğru|başla|yap|senin)\b/gi)||[]).length + (/[çğıöşüÇĞİÖŞÜ]/.test(s)?2:0);
  const en = (s.match(/\b(?:the|and|your|you|with|game|play|to|of|in|each|from|build|solve|collect)\b/gi)||[]).length;
  return lang==='tr' ? tr>=2 && tr>en : en>=2 && en>tr;
}
function shortCard(s) {
  if (s.length <= 220) return s;
  const chunk=s.slice(0,219), cut=chunk.lastIndexOf(' ');
  return (cut>120?chunk.slice(0,cut):chunk)+'…';
}
function sourceSummary(card) {
  const p=card.match(/<p\b[^>]*>/)?.[0]||'';
  if (p.includes('data-source-tr=') && p.includes('data-source-en=')) {
    return Object.fromEntries(['tr','en'].map(lang=>[lang,normalize(unesc(p.match(new RegExp('data-source-'+lang+'="([^"]*)"'))?.[1]||''))]));
  }
  return localized(card,'p');
}
function cardDescription(id, desc, summary) {
  if (Object.hasOwn(cardCopy,id)) return cardCopy[id];
  return Object.fromEntries(['tr','en'].map(lang=>[lang,shortCard([desc[lang],summary[lang]].find(s=>looksLocalized(s,lang))||fallbackCard[lang])]));
}

function cardsFrom(html, details) {
  const region = [...html.matchAll(/(<div class="games">)([\s\S]*?)(\s*<\/div>\s*<\/section>)/g)];
  if (region.length !== 1) throw new Error('Oyun karti alani degismis.');
  const cardRe = /<article class="game">[\s\S]*?<\/article>/g;
  const cards = [...region[0][2].matchAll(cardRe)].map(m=>m[0]);
  if (!cards.length || region[0][2].replace(cardRe,'').trim()) throw new Error('Gecersiz kart yapisi.');
  const seen = new Set();
  return cards.map(card => {
    const id = card.match(/play\.google\.com\/store\/apps\/details\?id=([\w.]+)/)?.[1] || '';
    if (!validId(id) || seen.has(id)) throw new Error('Gecersiz veya tekrarli oyun: '+id);
    seen.add(id);
    const title = localized(card,'h3',id), summary = sourceSummary(card);
    const icon = safeImage(unesc(card.match(/<img\b[^>]*\bsrc="([^"]+)"/)?.[1]));
    const d = details[id] || {};
    const desc = {};
    const screenshots = {};
    for (const lang of ['tr','en']) {
      desc[lang] = normalize(typeof d[lang]?.description === 'string' ? d[lang].description : summary[lang]);
      screenshots[lang] = (Array.isArray(d[lang]?.screenshots) ? d[lang].screenshots : []).map(safeImage).filter(Boolean).slice(0,6);
    }
    const hasEN = !!desc.en && !!desc.tr && desc.en !== desc.tr;
    return {id,card,title,desc,icon,screenshots,hasEN,summary,cardDesc:cardDescription(id,desc,summary)};
  });
}
function metaDesc(s) {
  if (s.length <= 155) return s;
  const v = s.slice(0,154); const cut = v.lastIndexOf(' ');
  return (cut > 105 ? v.slice(0,cut) : v) + '…';
}
const texts = {
  tr:{games:'Oyunlar',back:'← Tüm oyunlar',about:'Oyun hakkında',screens:'Ekran görüntüleri',related:'Diğer oyunlarımız',play:"Google Play’de incele",contact:'İletişim',title:'Android Oyunu',language:'English',skip:'İçeriğe geç',fallback:"Oyun hakkında güncel bilgiler Google Play'de.",screen:'ekran görüntüsü',studio:'Bağımsız Android oyun stüdyosu'},
  en:{games:'Games',back:'← All games',about:'About the game',screens:'Screenshots',related:'More of our games',play:'View on Google Play',contact:'Contact',title:'Android Game',language:'Türkçe',skip:'Skip to content',fallback:'Find current game information on Google Play.',screen:'screenshot',studio:'Independent Android game studio'}
};
const detailCSS = `
.detail{padding:56px 0 36px}.detail-head{display:grid;grid-template-columns:minmax(180px,280px) 1fr;align-items:center;gap:48px;margin:26px 0 50px}.detail-art{aspect-ratio:1;display:grid;place-items:center;background:linear-gradient(135deg,#30252e,#20171f);border:1px solid var(--line);border-radius:24px;padding:20px}.detail-art img{height:auto;width:100%;border-radius:22px;object-fit:contain}.detail h1{font-size:clamp(36px,5vw,65px);line-height:1.08;letter-spacing:-.055em;overflow-wrap:anywhere}.detail-head p{margin:14px 0 24px}.detail section{margin:36px 0}.detail h2{font-size:clamp(25px,3.5vw,36px);line-height:1.2;margin-bottom:15px}.description{max-width:850px;white-space:pre-line;line-height:1.85;overflow-wrap:anywhere}.screenshots{display:flex;gap:14px;overflow-x:auto;padding:4px 0 12px;scroll-snap-type:x mandatory}.screenshots img{height:clamp(200px,40vw,370px);width:auto;max-width:90%;object-fit:contain;border-radius:12px;border:1px solid var(--line);scroll-snap-align:start}.related-links{display:flex;flex-wrap:wrap;gap:12px}.related-links a{border:1px solid var(--line);padding:12px 16px;border-radius:9px;background:var(--surface)}.related-links a:hover{border-color:var(--red)}.langlink{padding:8px 12px;border:1px solid var(--line);border-radius:8px;font-weight:700;font-size:13px}.detail .textlink{white-space:normal}.game-detail{margin-top:0;text-align:center}.game-detail:hover{text-decoration:underline}@media(max-width:650px){.detail{padding-top:28px}.detail-head{grid-template-columns:1fr;gap:22px;margin-bottom:30px}.detail-art{width:min(200px,65vw)}.detail .nav{justify-content:space-between}}
`;
function render(g, lang, games, css) {
  const t = texts[lang], title = g.title[lang] || g.title.tr || g.id, description = g.desc[lang] || t.fallback;
  const canonical = absolute(g.id,lang);
  const pageTitle = title + ' | ' + t.title + ' | ' + STUDIO;
  const meta = metaDesc(description);
  const image = g.icon ? '<meta property="og:image" content="'+esc(g.icon)+'">\n<meta name="twitter:image" content="'+esc(g.icon)+'">' : '';
  const alternate = g.hasEN ? ['tr','en'].map(l=>`<link rel="alternate" hreflang="${l}" href="${absolute(g.id,l)}">`).join('\n')+ `\n<link rel="alternate" hreflang="x-default" href="${absolute(g.id,'tr')}">` : '';
  const shots = g.screenshots[lang].length ? g.screenshots[lang] : g.screenshots[lang==='tr'?'en':'tr'];
  const structured = {'@context':'https://schema.org','@type':'VideoGame',name:title,description,url:canonical,inLanguage:lang,gamePlatform:'Android',publisher:{'@type':'Organization',name:STUDIO,url:BASE+'/'},sameAs:play(g.id),...(g.icon?{image:g.icon}:{}),...(shots.length?{screenshot:shots}:{})};
  return `<!doctype html>
${MARKER}
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#101015">
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(meta)}">
<link rel="canonical" href="${canonical}">
${alternate}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${STUDIO}">
<meta property="og:title" content="${esc(pageTitle)}">
<meta property="og:description" content="${esc(meta)}">
<meta property="og:url" content="${canonical}">
<meta property="og:locale" content="${lang==='tr'?'tr_TR':'en_US'}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(pageTitle)}">
<meta name="twitter:description" content="${esc(meta)}">
${image}
<script type="application/ld+json">${jsonScript(structured)}</script>
<style>${css}\n${detailCSS}</style>
</head>
<body>
<a class="skip" href="#main">${t.skip}</a>
<header class="header"><div class="wrap nav"><a class="brand" href="../index.html"><span class="mark" aria-hidden="true"></span><span>RedSun<small>Game Develop</small></span></a><div class="actions">${g.hasEN?`<a class="langlink" href="${path.basename(fileFor(g.id,lang==='tr'?'en':'tr'))}">${t.language}</a>`:''}</div></div></header>
<main id="main" class="wrap detail">
<a class="textlink" href="../index.html#games">${t.back}</a>
<div class="detail-head">
<div class="detail-art">${g.icon?`<img src="${esc(g.icon)}" alt="${esc(title)}" width="240" height="240" decoding="async" referrerpolicy="no-referrer">`:'<span class="mark" aria-hidden="true"></span>'}</div>
<div><div class="eyebrow">Android · ${STUDIO}</div><h1>${esc(title)}</h1><p>${esc(t.studio)}</p><a class="btn primary" href="${play(g.id)}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">▶</span>${t.play}</a></div>
</div>
<section><h2>${t.about}</h2><p class="description">${esc(description)}</p></section>
${shots.length?`<section><h2>${t.screens}</h2><div class="screenshots">${shots.map((src,i)=>`<img src="${esc(src)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="${esc(title)} ${t.screen} ${i+1}">`).join('')}</div></section>`:''}
<section><h2>${t.related}</h2><div class="related-links">${games.filter(other=>other.id!==g.id).slice(0,6).map(other=>`<a href="${path.basename(fileFor(other.id,lang==='en'&&other.hasEN?'en':'tr'))}">${esc(other.title[lang]||other.title.tr)}</a>`).join('')}</div></section>
</main>
<footer class="footer"><div class="wrap footrow"><span>© ${STUDIO}</span><div class="footlinks"><a href="../index.html#games">${t.games}</a><a href="mailto:redsungamedevelop@gmail.com">${t.contact}</a></div></div></footer>
</body>
</html>
`;
}
function generate(root) {
  const join = p => path.join(root,p);
  let html = fs.readFileSync(join('index.html'),'utf8');
  const details = fs.existsSync(join('game-details.json')) ? JSON.parse(fs.readFileSync(join('game-details.json'),'utf8')) : {};
  if (!details || typeof details !== 'object' || Array.isArray(details)) throw new Error('Gecersiz detay verisi.');
  const games = cardsFrom(html,details);
  const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1];
  if (!css) throw new Error('Ana sayfa stili bulunamadi.');
  const pageCSS = css.replace(/\/\* SEO DETAIL LINK START \*\/[\s\S]*?\/\* SEO DETAIL LINK END \*\//g,'');
  const docs = new Map();
  for (const g of games) {
    for (const lang of g.hasEN ? ['tr','en'] : ['tr']) docs.set(fileFor(g.id,lang),render(g,lang,games,pageCSS));
    const link = `<a class="textlink game-detail" href="${fileFor(g.id,'tr')}" data-tr="Oyun detayları →" data-en="Game details →" data-href-tr="${fileFor(g.id,'tr')}" data-href-en="${fileFor(g.id,g.hasEN?'en':'tr')}">Oyun detayları →</a>`;
    const p = `<p data-source-tr="${esc(g.summary.tr)}" data-source-en="${esc(g.summary.en)}" data-tr="${esc(g.cardDesc.tr)}" data-en="${esc(g.cardDesc.en)}">${esc(g.cardDesc.tr)}</p>`;
    const card = g.card.replace(/<p\b[^>]*>[\s\S]*?<\/p>/,()=>p).replace(/<a class="textlink game-detail"[^>]*>[\s\S]*?<\/a>/g,'').replace(/(<\/div>\s*<\/article>)$/,link+'$1');
    html = html.replace(g.card,()=>card);
  }
  // Small, scoped SEO block; existing hero, cards, CSS and language script stay unchanged.
  html = html.replace(/\n?<!-- REDSUN SEO START -->[\s\S]*?<!-- REDSUN SEO END -->\n?/g,'\n');
  const structured = {'@context':'https://schema.org','@graph':[
    {'@type':'Organization','@id':BASE+'/#studio',name:STUDIO,url:BASE+'/',sameAs:['https://play.google.com/store/apps/dev?id=7267278986585366626','https://www.youtube.com/@redsungame']},
    {'@type':'ItemList',itemListElement:games.map((g,i)=>({'@type':'ListItem',position:i+1,name:g.title.tr,url:absolute(g.id,'tr')}))}
  ]};
  const head = `<!-- REDSUN SEO START -->
<meta property="og:site_name" content="${STUDIO}">
<meta property="og:locale" content="tr_TR">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="RedSun Game Develop | Android Oyunları">
<meta name="twitter:description" content="Bağımsız Android oyun stüdyosu. Simülasyon ve bulmaca oyunlarımızı keşfet.">
<script type="application/ld+json">${jsonScript(structured)}</script>
<!-- REDSUN SEO END -->
`;
  html = html.replace('</head>',()=>head+'</head>');
  html = html.replace(/\/\* SEO DETAIL LINK START \*\/[\s\S]*?\/\* SEO DETAIL LINK END \*\//g,'');
  html = html.replace('</style>','/* SEO DETAIL LINK START */.game-detail{text-align:center;margin-top:0}.game-detail:hover{text-decoration:underline}/* SEO DETAIL LINK END */</style>');
  const urls = [BASE+'/',...docs.keys()].map(u=>u.startsWith('https:')?u:BASE+'/'+u);
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(u=>'  <url><loc>'+esc(u)+'</loc></url>').join('\n')+'\n</urlset>\n';
  // Never overwrite or delete a hand-authored page.
  fs.mkdirSync(join('games'),{recursive:true});
  const old = fs.readdirSync(join('games'),{withFileTypes:true}).filter(e=>e.isFile()&&e.name.endsWith('.html')).map(e=>'games/'+e.name);
  for (const p of docs.keys()) if (fs.existsSync(join(p)) && !fs.readFileSync(join(p),'utf8').includes(MARKER)) throw new Error('Manuel sayfa korunuyor: '+p);
  const write = (p,content)=>{if(!fs.existsSync(join(p))||fs.readFileSync(join(p),'utf8')!==content)fs.writeFileSync(join(p),content,'utf8');};
  for (const [p,content] of docs) write(p,content);
  for (const p of old) if(!docs.has(p)&&fs.readFileSync(join(p),'utf8').includes(MARKER))fs.unlinkSync(join(p));
  write('index.html',html); write('sitemap.xml',xml);
  console.log(`SEO: ${games.length} oyun, ${docs.size} detay sayfasi, ${urls.length} sitemap URL.`);
}
function selfTest() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'redsun-seo-'));
  try {
    for (const f of ['index.html','game-details.json']) if (fs.existsSync(f)) fs.copyFileSync(f,path.join(temp,f));
    generate(temp);
    const snap=()=>Object.fromEntries(['index.html','sitemap.xml',...fs.readdirSync(path.join(temp,'games')).map(f=>'games/'+f)].map(f=>[f,fs.readFileSync(path.join(temp,f),'utf8')]));
    const first=snap(); generate(temp); assert.deepEqual(snap(),first,'idempotence');
    const xml=first['sitemap.xml'];
    const urls=[...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
    assert.equal(new Set(urls).size,urls.length);
    for (const u of urls.slice(1)) {
      const page=first[u.slice(BASE.length+1)];
      assert.ok(page&&page.includes('rel="canonical" href="'+u+'"'));
      assert.match(page,/<h1>[^<]+<\/h1>/);
      for (const m of page.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) JSON.parse(m[1]);
      for (const m of page.matchAll(/href="(com\.[^"]+\.html)"/g)) assert.ok(first['games/'+m[1]]);
    }
    const idx=first['index.html'];
    for (const g of cardsFrom(idx, fs.existsSync(path.join(temp,'game-details.json'))?JSON.parse(fs.readFileSync(path.join(temp,'game-details.json'),'utf8')):{})) {
      const actual = localized(g.card,'p');
      assert.notEqual(actual.tr,actual.en, 'different card languages: '+g.id);
      assert.deepEqual(actual,g.cardDesc);
    }
    assert.match(idx,/data-en="Swipe through forest-themed mazes/);
    assert.equal(cardDescription('com.test.new',{tr:'Same English',en:'Same English'},{tr:'Same English',en:'Same English'}).tr,fallbackCard.tr);
    assert.equal(cardDescription('com.test.new',{tr:'A game with puzzles and your friends',en:'A game with puzzles and your friends'},{tr:'',en:''}).en,'A game with puzzles and your friends');

    // Unknown game with hostile characters and a valid Play ID is automatically included.
    const fake='<article class="game"><div class="cover"></div><div class="game-body"><h3 data-tr="Test &amp; &lt;game&gt;" data-en="Test game">Test</h3><p data-tr="A &amp; B" data-en="C &amp; D">A</p><a href="https://play.google.com/store/apps/details?id=com.redsun.seotest">Play</a></div></article>';
    fs.writeFileSync(path.join(temp,'index.html'),idx.replace('<div class="games">','<div class="games">'+fake));
    generate(temp); const next=snap();
    assert.match(next['games/com.redsun.seotest.html'],/Test &amp; &lt;game&gt;/);
    assert.match(next['sitemap.xml'],/com\.redsun\.seotest\.html/);
    assert.ok(next['games/com.redsun.seotest-en.html']);
    fs.writeFileSync(path.join(temp,'games/manual.html'),'manual');
    fs.writeFileSync(path.join(temp,'index.html'),idx); generate(temp);
    assert.ok(!fs.existsSync(path.join(temp,'games/com.redsun.seotest.html')));
    assert.equal(fs.readFileSync(path.join(temp,'games/manual.html'),'utf8'),'manual');
    console.log('SEO self-test: PASSED');
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
}
if (process.argv.includes('--self-test')) selfTest(); else generate(process.cwd());
