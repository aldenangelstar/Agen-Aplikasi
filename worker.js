const PROJECT = "agen-aplikasi";
const SITE = "https://agenaplikasi.site";
const API = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/apps`;
const FIELDS = ["name", "cat", "desc", "about", "version", "size", "minOs", "updated", "url", "icon"];
const HOME_COUNT = 24;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const slugify = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "app";
const json = o => JSON.stringify(o).replace(/</g, "\\u003c");
const safe = u => (/^https?:\/\//i.test(u || "") ? u : "#");
const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "");

async function getApps(ctx) {
  const cache = caches.default;
  const key = new Request("https://cache.local/apps-v1");
  const hit = await cache.match(key);
  if (hit) return hit.json();

  let docs = [], token = "";
  do {
    const u = API + "?pageSize=300" + FIELDS.map(f => "&mask.fieldPaths=" + f).join("") + (token ? "&pageToken=" + encodeURIComponent(token) : "");
    const r = await fetch(u);
    if (!r.ok) throw new Error("firestore " + r.status);
    const j = await r.json();
    docs = docs.concat(j.documents || []);
    token = j.nextPageToken || "";
  } while (token);

  const apps = docs.map(d => {
    const o = { id: d.name.split("/").pop() };
    for (const k in d.fields) {
      const v = d.fields[k];
      o[k] = v.stringValue !== undefined ? v.stringValue : v.integerValue !== undefined ? Number(v.integerValue) : "";
    }
    o.img = /^data:image\/(png|jpeg|webp|gif);base64,/.test(o.icon || "");
    o.emoji = o.img ? "" : String(o.icon || "");
    delete o.icon;
    return o;
  }).filter(a => a.name).sort((x, y) => String(x.name).localeCompare(String(y.name)) || x.id.localeCompare(y.id));

  const seen = {};
  apps.forEach(a => {
    let s = slugify(a.name);
    if (seen[s]) s += "-" + a.id.slice(0, 4).toLowerCase();
    seen[s] = 1;
    a.slug = s;
  });

  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(apps), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" } })));
  return apps;
}

const iconHtml = a => a.img ? `<img src="/icon/${esc(a.id)}" alt="Ikon ${esc(a.name)}" width="48" height="48" loading="lazy" decoding="async">` : esc(a.emoji || "📱");

const card = a => `<article class="card"><div class="top"><div class="ico">${iconHtml(a)}</div><div><h2>${esc(a.name)}</h2><div class="cat">${esc(a.cat)}</div></div></div><p class="desc">${esc(a.desc)}</p><div class="row"><a class="btn alt" href="/app/${esc(a.slug)}">Tentang</a><a class="btn" data-d="${esc(a.id)}" href="${esc(safe(a.url))}" target="_blank" rel="noopener noreferrer">Unduh</a></div></article>`;

const fa = t => {
  let h = "", ul = false;
  String(t || "").split("\n").forEach(l => {
    l = l.trim();
    const m = l.match(/^[*\-•]\s+(.*)$/);
    if (m) { if (!ul) { h += "<ul>"; ul = true; } h += `<li>${esc(m[1])}</li>`; return; }
    if (ul) { h += "</ul>"; ul = false; }
    if (l) h += `<p>${esc(l)}</p>`;
  });
  if (ul) h += "</ul>";
  return h;
};

function htmlResp(body, status = 200, cc = "public, max-age=300") {
  return new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": cc } });
}

async function home(request, env, ctx) {
  const res = await env.ASSETS.fetch(request);
  let apps;
  try { apps = await getApps(ctx); } catch (e) { return res; }
  if (!apps.length) return res;

  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "name": "Agen Aplikasi", "url": SITE + "/", "inLanguage": "id" },
      { "@type": "ItemList", "name": "Daftar Aplikasi", "numberOfItems": apps.length,
        "itemListElement": apps.map((a, i) => ({ "@type": "ListItem", "position": i + 1, "url": `${SITE}/app/${a.slug}`, "name": a.name })) }
    ]
  };
  const all = `<details id="all" style="margin-top:24px"><summary style="cursor:pointer;color:#a7a79f;font-size:.9rem">Lihat semua aplikasi (${apps.length})</summary><p style="font-size:.8rem;line-height:2;margin-top:10px">${apps.map(a => `<a href="/app/${esc(a.slug)}" style="color:#a7a79f;margin-right:12px;white-space:nowrap;text-decoration:none">${esc(a.name)}</a>`).join(" ")}</p></details>`;

  const out = new HTMLRewriter()
    .on("#grid", { element(e) { e.setInnerContent(apps.slice(0, HOME_COUNT).map(card).join(""), { html: true }); } })
    .on("#count", { element(e) { e.setInnerContent("Aplikasi Tersedia : " + apps.length); } })
    .on("head", { element(e) { e.append(`<script type="application/ld+json">${json(ld)}</script>`, { html: true }); } })
    .on("#empty", { element(e) { e.after(all, { html: true }); } })
    .transform(res);

  const r = new Response(out.body, out);
  r.headers.delete("ETag");
  r.headers.set("Cache-Control", "public, max-age=60");
  return r;
}

function appPage(a, apps) {
  const url = `${SITE}/app/${a.slug}`;
  const d = String(a.desc || a.about || "").replace(/\s+/g, " ").trim().slice(0, 155);
  const title = `Unduh ${a.name} – Agen Aplikasi`;
  const image = a.img ? `${SITE}/icon/${a.id}` : `${SITE}/logo.png`;
  const info = [["Versi", a.version], ["Ukuran file", a.size], ["Android minimum", a.minOs], ["Diperbarui", a.updated]].filter(x => x[1]);
  const rel = apps.filter(x => x.id !== a.id && x.cat === a.cat).slice(0, 6);
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "SoftwareApplication", "name": a.name, "description": d, "url": url, "image": image,
        "applicationCategory": "MobileApplication", "operatingSystem": "Android" + (a.minOs ? " " + a.minOs : ""),
        ...(a.version ? { "softwareVersion": a.version } : {}), ...(a.size ? { "fileSize": a.size } : {}),
        ...(validDate(a.updated) ? { "dateModified": a.updated } : {}), "inLanguage": "id" },
      { "@type": "BreadcrumbList", "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Agen Aplikasi", "item": SITE + "/" },
        { "@type": "ListItem", "position": 2, "name": a.name, "item": url } ] }
    ]
  };
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${esc(d)}"><meta name="robots" content="index, follow"><link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(d)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${image}">
<meta name="theme-color" content="#000000"><link rel="icon" href="/favicon.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>:root{color-scheme:dark}body{margin:0;background:#050505;color:#f4f1e8;font-family:Roboto,system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.6}.w{max-width:720px;margin:0 auto;padding:20px 16px 48px}a{color:#e6b422}.top{display:flex;gap:14px;align-items:center;margin:16px 0}.ico{width:72px;height:72px;border-radius:16px;overflow:hidden;background:#1a1607;display:grid;place-items:center;font-size:34px;flex:none}.ico img{width:100%;height:100%;object-fit:cover}h1{font-size:1.5rem;margin:0;line-height:1.2}.cat{color:#a7a79f;font-size:.9rem}h2{font-size:1.05rem;color:#e6b422}.info{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:16px 0}.info div{background:#1a1607;border-radius:10px;padding:8px 10px;font-size:.9rem}.info small{display:block;color:#a7a79f;font-size:.75rem}.btn{display:block;text-align:center;text-decoration:none;padding:12px;border-radius:10px;font-weight:700;background:linear-gradient(135deg,#f6d365,#e6b422 55%,#b8860b);color:#0a0a0a;margin:20px 0}p,li{color:#c9c9c0}.rel a{display:inline-block;margin:0 12px 6px 0}.f{margin-top:32px;color:#a7a79f;font-size:.8rem;border-top:1px solid #2e2711;padding-top:14px}</style>
<script type="application/ld+json">${json(ld)}</script></head><body><div class="w">
<nav aria-label="Breadcrumb"><a href="/">Agen Aplikasi</a> › ${esc(a.name)}</nav>
<div class="top"><div class="ico">${iconHtml(a).replace('loading="lazy"', "")}</div><div><h1>${esc(a.name)}</h1><div class="cat">${esc(a.cat)}</div></div></div>
<a class="btn" href="${esc(safe(a.url))}" target="_blank" rel="noopener noreferrer">Unduh ${esc(a.name)}</a>
<h2>Tentang aplikasi ini</h2>${fa(a.about || a.desc)}
${info.length ? `<div class="info">${info.map(x => `<div><small>${esc(x[0])}</small>${esc(x[1])}</div>`).join("")}</div>` : ""}
${rel.length ? `<h2>Aplikasi lainnya</h2><p class="rel">${rel.map(x => `<a href="/app/${esc(x.slug)}">${esc(x.name)}</a>`).join("")}</p>` : ""}
<p><a href="/">← Kembali ke daftar aplikasi</a></p>
<div class="f">Agen Aplikasi adalah direktori pihak ketiga yang independen dan tidak berafiliasi dengan pengembang aplikasi mana pun. Semua merek dagang dan hak cipta adalah milik pemiliknya masing-masing.</div>
</div></body></html>`;
}

function notFound() {
  return htmlResp(`<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Halaman tidak ditemukan – Agen Aplikasi</title></head><body style="background:#050505;color:#f4f1e8;font-family:system-ui;padding:40px 16px;text-align:center"><h1>Halaman tidak ditemukan</h1><p><a href="/" style="color:#e6b422">Kembali ke Agen Aplikasi</a></p></body></html>`, 404, "public, max-age=60");
}

async function iconResp(id, ctx) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return new Response("Not found", { status: 404 });
  const cache = caches.default;
  const key = new Request("https://cache.local/icon-v1/" + id);
  const hit = await cache.match(key);
  if (hit) return hit;
  const r = await fetch(`${API}/${id}?mask.fieldPaths=icon`);
  if (!r.ok) return new Response("Not found", { status: 404 });
  const j = await r.json();
  const m = String(j.fields?.icon?.stringValue || "").match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/);
  if (!m) return new Response("Not found", { status: 404 });
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const res = new Response(bytes, { headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=86400" } });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    if (request.method !== "GET" && request.method !== "HEAD") return env.ASSETS.fetch(request);
    try {
      if (p === "/") return await home(request, env, ctx);
      if (p.startsWith("/icon/")) return await iconResp(p.slice(6), ctx);
      if (p === "/sitemap.xml") {
        const apps = await getApps(ctx);
        const urls = [`<url><loc>${SITE}/</loc></url>`].concat(apps.map(a => `<url><loc>${SITE}/app/${esc(a.slug)}</loc>${validDate(a.updated) ? `<lastmod>${a.updated}</lastmod>` : ""}</url>`));
        return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" } });
      }
      if (p.startsWith("/app/")) {
        const slug = decodeURIComponent(p.slice(5)).replace(/\/$/, "");
        const apps = await getApps(ctx);
        const a = apps.find(x => x.slug === slug);
        return a ? htmlResp(appPage(a, apps)) : notFound();
      }
    } catch (e) {
      if (p === "/") return env.ASSETS.fetch(request);
      return new Response("Layanan sementara tidak tersedia", { status: 503, headers: { "Retry-After": "60" } });
    }
    return env.ASSETS.fetch(request);
  }
};
