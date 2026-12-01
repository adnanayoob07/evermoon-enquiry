/* Evermoon studio kit: shared helpers for the quote, invoice and final bill pages. */
(function(){
const EV = window.EV = {};
EV.$ = id => document.getElementById(id);
EV.esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
EV.inr = n => (n < 0 ? "–" : "") + "₹" + Math.abs(Math.round(n || 0)).toLocaleString("en-IN");
EV.num = v => +String(v == null ? "" : v).replace(/[^\d.]/g, "") || 0;
EV.store = {
  get(k, d){ try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch(e){ return d; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
};
const MON = EV.MON = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DOW = EV.DOW = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
EV.longDate = d => d.getDate() + " " + MON[d.getMonth()] + " " + d.getFullYear();
EV.shortDate = d => DOW[d.getDay()] + ", " + d.getDate() + " " + MON[d.getMonth()].slice(0,3);
EV.joinAnd = n => n.length < 2 ? (n[0] || "") : n.slice(0, -1).join(", ") + " & " + n[n.length - 1];
EV.title = s => String(s || "").replace(/\b([a-z])/g, (m, c) => c.toUpperCase()).replace(/\b(And|Of|The)\b/g, w => w.toLowerCase());

/* dates written by clients: "19 & 20 December 2026", "17/07/2027", "Dec 19 and 20" */
EV.parseDates = function(text){
  const t = String(text || "").replace(/(\d)(st|nd|rd|th)\b/gi, "$1");
  let items = [];
  const num = [...t.matchAll(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\b/g)];
  if (num.length){ num.forEach(m => { let y = +m[3]; if (y < 100) y += 2000; items.push({ d:+m[1], m:+m[2]-1, y }); }); }
  else {
    const toks = t.toLowerCase().match(/[a-z]+|\d+/g) || [];
    let pend = [], lastM = -1;
    const flush = mi => { pend.forEach(d => items.push({ d, m:mi, y:null })); pend = []; };
    toks.forEach(tok => {
      if (/^\d+$/.test(tok)){
        const n = +tok;
        if (n >= 1900 && n < 2100){ if (pend.length && lastM >= 0) flush(lastM); items.forEach(it => { if (it.y == null) it.y = n; }); }
        else if (n >= 1 && n <= 31) pend.push(n);
      } else if (tok.length >= 3){
        const mi = MON.findIndex(M => M.toLowerCase().startsWith(tok.slice(0, 3)) && M.toLowerCase().startsWith(tok.slice(0, Math.min(tok.length, M.length))));
        if (mi >= 0){ if (pend.length) flush(mi); lastM = mi; }
      }
    });
    if (pend.length && lastM >= 0) flush(lastM);
  }
  const now = new Date(); now.setHours(0,0,0,0);
  return items.map(it => {
    let y = it.y;
    if (y == null){ y = now.getFullYear(); if (new Date(y, it.m, it.d) < now) y++; }
    const d = new Date(y, it.m, it.d);
    return isNaN(d) || d.getMonth() !== it.m ? null : d;
  }).filter(Boolean);
};
/* "30 & 31 January 2027" */
EV.datesLong = function(list){
  const g = [];
  list.forEach(d => { const x = g[g.length-1]; if (x && x.m === d.getMonth() && x.y === d.getFullYear()){ if (!x.ds.includes(d.getDate())) x.ds.push(d.getDate()); } else g.push({ m:d.getMonth(), y:d.getFullYear(), ds:[d.getDate()] }); });
  return g.map(x => EV.joinAnd(x.ds.map(String)) + " " + MON[x.m] + " " + x.y).join(" & ");
};

/* ---------- the enquiry form's WhatsApp request ---------- */
const COLS = EV.COLS = {
  photo:  { name:"Camera Photos", coll:"Camera Photos Collection", ph:1, cin:0, iph:0 },
  iphone: { name:"Camera Photos + iPhone Video", coll:"Camera + iPhone Collection", ph:1, cin:0, iph:1 },
  full:   { name:"Full Camera", coll:"Full Camera Collection", ph:1, cin:1, iph:0 },
  unsure: { name:"Let's Discuss", coll:"Wedding Collection", ph:1, cin:1, iph:0 }
};
EV.isSTD  = n => /save\s*the\s*date|\bstd\b|pre.?wedding|couple (shoot|session)/i.test(n);
EV.isMain = n => /(wedding|nikkah|nikah|reception|engagement|marriage|kalyanam)/i.test(n) && !/eve|save/i.test(n);
const EVNAME = { "save the date":"Save the date", "engagement":"Engagement", "dholki / mehendi":"Dholki / mehendi", "arikuth":"Arikuth",
                 "wedding eve":"Wedding eve", "wedding / nikkah":"Wedding", "reception":"Reception" };
const cnt = v => { const m = String(v || "").match(/\d+/); return m ? +m[0] : 0; };
EV.readRequest = function(raw){
  const map = {};
  String(raw || "").split(/\r?\n/).forEach(line => {
    const l = line.replace(/^\s*\[[^\]]{4,30}\]\s*[^:]{1,40}:\s*/, "").replace(/[*_~]/g, "").replace(/^\s*[-•·]\s*/, "").trim();
    const m = l.match(/^([A-Za-z&()\/' ]{2,40}):\s*(.+)$/);
    if (m) map[m[1].trim().toLowerCase()] = m[2].trim();
  });
  const g = (...k) => { for (const x of k) if (map[x]) return map[x]; return ""; };
  const colTxt = g("collection"), evTxt = g("events"), client = g("bride & groom","couple","names");
  if (!colTxt && !evTxt && !client) return null;
  const col = /discuss|not sure/i.test(colTxt) ? "unsure" : /iphone/i.test(colTxt) ? "iphone" : /full/i.test(colTxt) ? "full" : /photo/i.test(colTxt) ? "photo" : "full";
  const x = { xph:cnt(g("extra photographers")), xvc:cnt(g("extra cinematic videographers")), xvi:cnt(g("extra iphone videographers")),
              vi:(col === "photo" || col === "full") ? cnt(g("iphone reels videographer")) : 0 };
  const sideTxt = g("covering","side","coverage for");
  const R = { col, x, name:g("name","your name"), client:client || g("name"), phone:g("whatsapp","phone"), venue:g("venue & city","venue","place"),
    side: /both/i.test(sideTxt) ? "Both sides" : /groom/i.test(sideTxt) ? "Groom side" : "Bride side",
    datesTxt:g("date(s)","dates","date"), drone:/yes/i.test(g("drone")), album:g("album"), notes:g("notes") };
  const names = (evTxt ? evTxt.split(/\s*,\s*/) : ["Wedding"]).filter(Boolean).map(n => EVNAME[n.toLowerCase()] || n);
  R.events = names.map(n => Object.assign({ name:n, date:"", note:"", drone:false }, EV.crewFor(n, col, x)));
  const ds = EV.parseDates(R.datesTxt), real = R.events.filter(e => !EV.isSTD(e.name));
  real.forEach((e, i) => { if (ds.length) e.d = ds[Math.min(i, ds.length - 1)]; });
  R.dates = ds;
  if (R.drone){ const i = EV.droneIndex(R.events); if (i >= 0) R.events[i].drone = true; }
  EV.resetReels(R.events);
  return R;
};
EV.crewFor = function(n, col, x){
  const c = COLS[col] || COLS.full; x = x || { xph:0, xvc:0, xvi:0, vi:0 };
  if (EV.isSTD(n)) return { ph:1, cin:c.cin ? 1 : 0, iph:c.iph ? 1 : 0 };
  return { ph:c.ph + x.xph, cin:c.cin ? c.cin + x.xvc : 0, iph:c.iph ? c.iph + x.xvi : x.vi };
};
EV.droneIndex = function(ev){
  let i = ev.findIndex(e => /wedding|nikkah|nikah|marriage/i.test(e.name) && !/eve/i.test(e.name));
  if (i < 0) i = ev.findIndex(e => /reception/i.test(e.name));
  if (i < 0) i = ev.findIndex(e => !EV.isSTD(e.name));
  return i;
};

/* ---------- deliverable rules (from past Evermoon invoices) ---------- */
EV.isFilmed = e => e.cin > 0 || e.iph > 0;
EV.primaryFilmed = ev => { const f = ev.filter(EV.isFilmed); return f.find(e => /wedding|nikkah|nikah|marriage/i.test(e.name) && !/eve/i.test(e.name)) || f.find(e => EV.isMain(e.name)) || f[0] || null; };
EV.reelDefault = function(e, ev){
  if (!EV.isFilmed(e)) return 0;
  const p = EV.primaryFilmed(ev); let n = EV.isSTD(e.name) ? 1 : (e === p ? 2 : 1);
  if (e.cin > 0 && e.iph > 0 && e === p) n += 1;
  return n;
};
EV.resetReels = ev => ev.forEach(e => { e.reels = EV.reelDefault(e, ev); });
EV.reelSplit = e => !e.reels ? [0, 0] : (e.cin > 0 && e.iph > 0) ? (e.reels >= 3 ? [e.reels - 1, 1] : [e.reels, 0]) : e.cin > 0 ? [e.reels, 0] : [0, e.reels];
EV.reelWords = function(c, i){ const p = []; if (c) p.push(c + " cinematic " + (c === 1 ? "reel" : "reels")); if (i) p.push(i + " iPhone " + (i === 1 ? "reel" : "reels")); return p.join(" + "); };
EV.reelTotals = ev => ev.reduce((a, e) => { const s = EV.reelSplit(e); return [a[0] + s[0], a[1] + s[1]]; }, [0, 0]);
EV.photoRange = function(ev, side){
  const n = ev.filter(e => !EV.isSTD(e.name) && e.ph > 0).length || ev.length;
  const L = ["50–100", "70–150", "150–200", "200+"];
  return L[Math.min(3, Math.max(0, n - 1) + (side === "Both sides" ? 1 : 0))];
};

/* ---------- live A4 preview inside a shadow root ---------- */
EV.preview = function(host, css, body){
  const sr = host.shadowRoot || host.attachShadow({ mode:"open" });
  sr.innerHTML = `<style>${css}.evq{transform-origin:0 0;width:794px}.evq>.pg{box-shadow:0 1px 14px rgba(0,0,0,.07);margin-bottom:24px}.evq>.pg:last-child{margin-bottom:0}</style><div class="evq">${body}</div>`;
  EV.fitPreview(host);
  return sr;
};
EV.fitPreview = function(host){
  const doc = host.shadowRoot && host.shadowRoot.querySelector(".evq"); if (!doc) return;
  const k = host.clientWidth / 794; doc.style.transform = "scale(" + k + ")"; host.style.height = Math.ceil(doc.offsetHeight * k) + "px";
};

/* ---------- PDF: each A4 page drawn by the browser, then written as a PDF ---------- */
EV.dataUrl = async function(u){ const b = await (await fetch(u)).blob(); return await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); }); };
EV.fontFaces = async function(list){ /* [[family, url, weight, style, unicodeRange?]] */
  const out = [];
  for (const [fam, u, w, s, ur] of list){ const d = await EV.dataUrl(u); out.push(`@font-face{font-family:'${fam}';src:url(${d}) format('woff');font-weight:${w};font-style:${s};${ur ? "unicode-range:" + ur + ";" : ""}}`); }
  return out.join("");
};
EV.raster = async function(css, pageNode, K){
  const W = 794, H = 1123;
  const doc = document.implementation.createHTMLDocument("");
  const wrap = doc.createElement("div"); wrap.className = "evq"; wrap.setAttribute("style", "width:" + W + "px;height:" + H + "px");
  const st = doc.createElement("style"); st.textContent = css; wrap.appendChild(st); wrap.appendChild(doc.importNode(pageNode, true));
  const xml = new XMLSerializer().serializeToString(wrap);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * K}" height="${H * K}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${xml}</foreignObject></svg>`;
  const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode(); await new Promise(r => setTimeout(r, 60));
  const c = document.createElement("canvas"); c.width = W * K; c.height = H * K;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((ok, no) => { try { c.toBlob(b => b ? ok(b) : no(new Error("empty")), "image/jpeg", 0.9); } catch(e){ no(e); } });
  return { bytes:new Uint8Array(await blob.arrayBuffer()), w:c.width, h:c.height };
};
EV.pdf = function(pages, title){
  const enc = new TextEncoder(), parts = [], off = []; let pos = 0;
  const w = s => { const b = typeof s === "string" ? enc.encode(s) : s; parts.push(b); pos += b.length; };
  const obj = id => { off[id] = pos; w(id + " 0 obj\n"); };
  const PW = 595.28, PH = 841.89, n = pages.length;
  w("%PDF-1.4\n"); w(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1); w("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  obj(2); w("<< /Type /Pages /Kids [" + pages.map((p, i) => (4 + 3 * i) + " 0 R").join(" ") + "] /Count " + n + " >>\nendobj\n");
  obj(3); w("<< /Title (" + title.replace(/[^\x20-\x7e]/g, "").replace(/[()\\]/g, "\\$&") + ") /Author (Evermoon Weddings) >>\nendobj\n");
  pages.forEach((p, i) => {
    const pid = 4 + 3 * i, iid = pid + 1, cid = pid + 2, cs = "q " + PW + " 0 0 " + PH + " 0 0 cm /Im" + i + " Do Q";
    obj(pid); w("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + PW + " " + PH + "] /Resources << /XObject << /Im" + i + " " + iid + " 0 R >> >> /Contents " + cid + " 0 R >>\nendobj\n");
    obj(iid); w("<< /Type /XObject /Subtype /Image /Width " + p.w + " /Height " + p.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + p.bytes.length + " >>\nstream\n"); w(p.bytes); w("\nendstream\nendobj\n");
    obj(cid); w("<< /Length " + cs.length + " >>\nstream\n" + cs + "\nendstream\nendobj\n");
  });
  const size = 4 + 3 * n, x = pos;
  let t = "xref\n0 " + size + "\n0000000000 65535 f \n";
  for (let i = 1; i < size; i++) t += String(off[i]).padStart(10, "0") + " 00000 n \n";
  w(t + "trailer\n<< /Size " + size + " /Root 1 0 R /Info 3 0 R >>\nstartxref\n" + x + "\n%%EOF\n");
  return new Blob(parts, { type:"application/pdf" });
};
/* render every .pg page of a filled template and save the PDF */
EV.makePdf = async function(css, body, fileName, title){
  const tmp = document.implementation.createHTMLDocument(""); tmp.body.innerHTML = body;
  const pages = [];
  for (const sec of tmp.querySelectorAll(".pg")) pages.push(await EV.raster(css, sec, 2.6));
  const blob = EV.pdf(pages, title);
  await EV.saveFile(blob, fileName);
  return blob;
};
/* inside Claude the page saves through the downloads capability; on the website a normal download link is used */
EV._dl = null;
try { if (window.claude && window.claude.use) window.claude.use("downloads").then(x => { EV._dl = x; }).catch(() => {}); } catch(e){}
EV.saveFile = async function(blob, name){
  if (EV._dl){
    try { await EV._dl.save({ filename:name, data:blob }); return; }
    catch(e){ if (/declin|cancel|abort|denied/i.test(String(e && (e.message || e.code || e)))) throw e; await EV._dl.save({ filename:name, data:new Uint8Array(await blob.arrayBuffer()) }); return; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
};
EV.copy = async function(text, area){
  try { await navigator.clipboard.writeText(text); return true; }
  catch(e){ try { area.select(); return document.execCommand("copy"); } catch(e2){ return false; } }
};
EV.waNumber = function(p){
  let d = String(p || "").replace(/\D/g, "");
  if (d.length === 11 && d[0] === "0") d = d.slice(1);
  if (d.length === 10) d = "91" + d;
  return d.length >= 11 ? d : "";
};
EV.fileSafe = s => String(s || "Client").replace(/&/g, " ").replace(/[^A-Za-z0-9 ]/g, "").trim().split(/\s+/).join("_");
})();
