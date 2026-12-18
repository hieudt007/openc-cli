import http from "node:http";
import { loadQiaomuData, searchUiLibrary, UIUX_DOMAINS } from "./search.js";

function renderPage(initialQuery: string): string {
  const q = loadQiaomuData();
  const stylesCount = q.learnui.styles?.length ?? 0;
  const compCount = q.learnui.entries?.length ?? 0;
  const catCount = q.catalog.cats?.reduce((s, c) => s + c.c, 0) ?? 0;
  const domains = Object.keys(UIUX_DOMAINS).join(", ");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>OpenC UI Library — Offline Design & Token Explorer</title>
  <style>
    :root { --bg:#0f1115; --surface:#171a21; --border:#262b36; --text:#eef1f6; --muted:#9aa3b2; --accent:#6366f1; }
    * { box-sizing:border-box; }
    body { margin:0; font:14px/1.55 system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--text); }
    header { padding:20px 24px; border-bottom:1px solid var(--border); display:flex; flex-wrap:wrap; gap:16px; align-items:center; justify-content:space-between; }
    h1 { font-size:18px; margin:0; }
    .meta { color:var(--muted); font-size:12px; }
    .bar { display:flex; gap:8px; width:min(520px,100%); }
    input { flex:1; padding:10px 12px; border-radius:8px; border:1px solid var(--border); background:var(--surface); color:var(--text); }
    button { padding:10px 16px; border-radius:8px; border:0; background:var(--accent); color:#fff; font-weight:600; cursor:pointer; }
    main { max-width:1280px; margin:0 auto; padding:24px; display:grid; gap:24px; }
    section h2 { margin:0 0 12px; font-size:15px; color:#c7d2fe; text-transform:uppercase; letter-spacing:.05em; }
    .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:12px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:10px; padding:14px; }
    .card h3 { margin:0 0 6px; font-size:14px; }
    .card p { margin:0 0 8px; color:var(--muted); font-size:12px; }
    pre { margin:0; white-space:pre-wrap; font-size:11px; color:#cbd5e1; background:#0b0d11; padding:8px; border-radius:6px; overflow:auto; max-height:180px; }
    a { color:#93c5fd; font-size:12px; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>OpenC UI Library (Offline)</h1>
      <div class="meta">${stylesCount} visual styles · ${compCount} UI components · ${catCount} catalog references · UIUX domains: ${domains}</div>
    </div>
    <form class="bar" id="searchForm">
      <input id="q" value="${initialQuery.replace(/"/g, "&quot;")}" placeholder="luxury jewelry, minimalist fashion, editorial, serif..." />
      <button type="submit">Search</button>
    </form>
  </header>
  <main id="out"></main>
  <script>
    const form = document.getElementById('searchForm');
    const qEl = document.getElementById('q');
    const out = document.getElementById('out');
    function esc(s) { return String(s ?? '').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }
    async function run(q) {
      const res = await fetch('/api/search?q=' + encodeURIComponent(q || 'ecommerce luxury'));
      const data = await res.json();
      let html = '';
      if (data.qiaomu.styles.length) {
        html += '<section><h2>Visual Styles (Qiaomu)</h2><div class="grid">' +
          data.qiaomu.styles.map(s => '<div class="card"><h3>'+esc(s.name)+'</h3><p>'+esc(s.tagline)+'</p><pre>'+esc(s.prompt)+'</pre></div>').join('') +
          '</div></section>';
      }
      if (data.qiaomu.components.length) {
        html += '<section><h2>UI Components</h2><div class="grid">' +
          data.qiaomu.components.map(c => '<div class="card"><h3>'+esc(c.name)+'</h3><p>'+esc(c.tagline)+'</p><p>'+esc(c.description)+'</p></div>').join('') +
          '</div></section>';
      }
      for (const [dom, rows] of Object.entries(data.uiux)) {
        html += '<section><h2>UIUX CSV: '+esc(dom)+'</h2><div class="grid">' +
          rows.map(r => '<div class="card"><pre>'+esc(JSON.stringify(r, null, 2))+'</pre></div>').join('') +
          '</div></section>';
      }
      if (data.qiaomu.catalog.length) {
        html += '<section><h2>Catalog Inspiration</h2><div class="grid">' +
          data.qiaomu.catalog.map(i => '<div class="card"><h3>'+esc(i.brand)+' — '+esc(i.category)+'</h3><p>'+esc(i.slug)+'</p><a href="'+esc(i.previewUrl)+'" target="_blank" rel="noreferrer">Open Reference</a></div>').join('') +
          '</div></section>';
      }
      out.innerHTML = html || '<p class="meta">No matches found.</p>';
    }
    form.addEventListener('submit', e => { e.preventDefault(); run(qEl.value); });
    run(qEl.value || 'luxury jewelry');
  </script>
</body>
</html>`;
}

export async function startUiLibraryServer(port: number, initialQuery = "luxury jewelry"): Promise<void> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    if (url.pathname === "/api/search") {
      const q = url.searchParams.get("q") ?? "ecommerce";
      const domains = (url.searchParams.get("domains") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      const limit = Number(url.searchParams.get("limit") ?? 6) || 6;
      const result = searchUiLibrary(q, { domains, limit });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result, null, 2));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(renderPage(initialQuery));
  });

  await new Promise<void>((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      console.log(`openc ui server listening at http://127.0.0.1:${port}`);
      resolve();
    });
  });
}
