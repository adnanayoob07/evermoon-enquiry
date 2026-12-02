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
EV.pdf = function(pages, title, data){
  const enc = new TextEncoder(), parts = [], off = []; let pos = 0;
  const w = s => { const b = typeof s === "string" ? enc.encode(s) : s; parts.push(b); pos += b.length; };
  const obj = id => { off[id] = pos; w(id + " 0 obj\n"); };
  const PW = 595.28, PH = 841.89, n = pages.length;
  w("%PDF-1.4\n"); w(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1); w("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  obj(2); w("<< /Type /Pages /Kids [" + pages.map((p, i) => (4 + 3 * i) + " 0 R").join(" ") + "] /Count " + n + " >>\nendobj\n");
  const embed = data ? " /EVMKind (" + data.kind + ") /EVMData (" + EV.b64(JSON.stringify(data.body)) + ")" : "";
  obj(3); w("<< /Title (" + title.replace(/[^\x20-\x7e]/g, "").replace(/[()\\]/g, "\\$&") + ") /Author (Evermoon Weddings)" + embed + " >>\nendobj\n");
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
EV.makePdf = async function(css, body, fileName, title, data){
  const tmp = document.implementation.createHTMLDocument(""); tmp.body.innerHTML = body;
  const pages = [];
  for (const sec of tmp.querySelectorAll(".pg")) pages.push(await EV.raster(css, sec, 2.6));
  const blob = EV.pdf(pages, title, data);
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

/* ---------- reading quotes and invoices back in (uploaded PDF or pasted text) ---------- */
(function(){
const EV = window.EV;
EV.b64 = s => btoa(unescape(encodeURIComponent(s)));
EV.unb64 = s => decodeURIComponent(escape(atob(s)));
const amt = s => { const m = String(s || "").match(/₹\s?([\d,]+)/); return m ? +m[1].replace(/,/g, "") : 0; };
EV.clean = raw => String(raw || "").replace(/\r/g, "").split("\n").map(l => l.replace(/^\s*\[[^\]]{4,30}\]\s*[^:]{1,40}:\s*/, "").replace(/[*_~]/g, "").trim()).join("\n");
/* Studio PDFs carry their details inside the file */
EV.readPdfData = async function(file){
  const buf = await file.arrayBuffer(), bytes = new Uint8Array(buf);
  let str = ""; for (let i = 0; i < bytes.length; i += 65536) str += String.fromCharCode.apply(null, bytes.subarray(i, i + 65536));
  const m = str.match(/\/EVMKind \((\w+)\) \/EVMData \(([A-Za-z0-9+\/=]+)\)/);
  if (m){ try { return { kind:m[1], body:JSON.parse(EV.unb64(m[2])), buf }; } catch(e){} }
  return { kind:null, body:null, buf };
};
/* other PDFs: read their text with pdf.js */
EV.pdfText = async function(buf){
  const V = "3.11.174", base = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/" + V + "/";
  if (!window.pdfjsLib){
    await new Promise((ok, no) => { const s = document.createElement("script"); s.src = base + "pdf.min.js"; s.onload = ok; s.onerror = () => no(new Error("pdfjs")); document.head.appendChild(s); });
  }
  const lib = window.pdfjsLib || window["pdfjs-dist/build/pdf"];
  lib.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.js";
  const doc = await lib.getDocument({ data:new Uint8Array(buf), isEvalSupported:false }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++){
    const tc = await (await doc.getPage(p)).getTextContent(), rows = [];
    tc.items.forEach(it => { if (!it.str || !it.str.trim()) return; const y = it.transform[5]; let r = rows.find(r => Math.abs(r.y - y) <= 2.5); if (!r){ r = { y, its:[] }; rows.push(r); } r.its.push(it); });
    rows.sort((a, b) => b.y - a.y).forEach(r => {
      let line = "", end = null;
      r.its.sort((a, b) => a.transform[4] - b.transform[4]).forEach(it => { const x = it.transform[4]; if (end !== null) line += x - end > 14 ? "    " : x - end > 1.2 ? " " : ""; line += it.str; end = x + it.width; });
      out.push(line);
    });
  }
  return out.join("\n");
};
const team = t => {
  const n = (re, one) => { const m = t.match(re); return m ? +m[1] : (one.test(t) ? 1 : 0); };
  if (/candid\s*&\s*traditional photographers/i.test(t)) t = t.replace(/candid\s*&\s*traditional photographers/i, "2 photographers");
  if (/candid\s*&\s*traditional videographers/i.test(t)) t = t.replace(/candid\s*&\s*traditional videographers/i, "2 cinematic videographers");
  return { ph:n(/(\d+)\s+(?:professional\s+)?photographers/i, /photographer|camera photography/i), cin:n(/(\d+)\s+cinematic/i, /cinematic/i),
           iph:n(/(\d+)\s+iphone/i, /iphone/i), drone:/drone|helicam/i.test(t) };
};
const section = (lines, head, heads) => {
  const i = lines.findIndex(l => l.toUpperCase().replace(/\s+/g, " ").trim() === head); if (i < 0) return [];
  const out = []; for (let k = i + 1; k < lines.length; k++){ const u = lines[k].toUpperCase().trim(); if (heads.some(h => u === h || u.startsWith(h + " ("))) break; out.push(lines[k]); }
  return out;
};
const field = (lines, key) => { const l = lines.find(x => x.toLowerCase().startsWith(key.toLowerCase() + ":")); return l ? l.slice(key.length + 1).trim() : ""; };
const bullets = L => L.filter(l => /^\s*[•·-]\s+/.test(l)).map(l => l.replace(/^\s*[•·-]\s+/, "").trim()).filter(Boolean);
const colOf = ev => ev.some(e => e.cin > 0) ? "full" : ev.some(e => e.iph > 0) ? "iphone" : "photo";

/* the Quote Studio's text quote */
EV.readQuoteText = function(raw){
  const t = EV.clean(raw); if (!/YOUR COVERAGE/i.test(t)) return null;
  const L = t.split("\n").map(l => l.replace(/\s+$/, "")), H = ["YOUR COVERAGE","WHAT YOU RECEIVE","COMPLIMENTARY","INVESTMENT","PAYMENT","GOOD TO KNOW","ALBUMS"];
  const events = []; let cur = null;
  section(L, "YOUR COVERAGE", H).forEach(l => {
    const s = l.trim(); if (!s) return;
    if (/^[•·-]\s+/.test(s)){ const [name, date] = s.replace(/^[•·-]\s+/, "").split(/\s+·\s+/); cur = { name:(name || "").trim(), date:(date || "").trim(), note:"", ph:0, cin:0, iph:0, drone:false, reels:0 }; events.push(cur); }
    else if (cur && /^team:/i.test(s)) Object.assign(cur, team(s));
    else if (cur && /^reels?:/i.test(s)){ cur.reels = (s.match(/\d+/g) || []).reduce((a, b) => a + +b, 0); }
    else if (cur && !cur.note) cur.note = s;
  });
  if (!events.length) return null;
  const recv = bullets(section(L, "WHAT YOU RECEIVE", H)), comp = bullets(section(L, "COMPLIMENTARY", H)), inv = section(L, "INVESTMENT", H);
  const ph = recv.map(x => x.match(/^(.+?)\s+professionally edited/i)).find(Boolean);
  const tot = inv.find(l => /^total:/i.test(l)) || inv.find(l => /complete coverage/i.test(l)) || inv.find(l => /₹/.test(l)) || "";
  const g = t.match(/Dear\s+([^,\n]+),/);
  return { client:field(L, "Prepared for"), greet:g ? g[1].trim() : "", phone:"", venue:field(L, "Venue"), dates:field(L, "Dates"), side:field(L, "Coverage for") || "Bride side",
    col:colOf(events), events, photos:ph ? ph[1] : "", compReel:comp.some(x => /additional reel/i.test(x)), total:amt(tot), no:(t.match(/EVQ-\d+/) || [""])[0] };
};
/* the Invoice Studio's text invoice */
EV.readInvoiceText = function(raw){
  const t = EV.clean(raw); if (!/ADZ-\d+/.test(t) || !/DELIVERABLES/i.test(t) || !/^PRICE$/im.test(t)) return null;
  const L = t.split("\n").map(l => l.trim()), H = ["COVERAGE","DELIVERABLES","COMPLIMENTARY","PRICE","PAYMENT"];
  const events = []; let cur = null;
  section(L, "COVERAGE", H).forEach(s => {
    if (!s) return;
    if (/^[•·-]\s+/.test(s)){ if (cur) cur.lines.push(s.replace(/^[•·-]\s+/, "")); }
    else { const p = s.split(/\s+·\s+/); cur = p.length > 1 ? { date:p[0], name:p.slice(1).join(" · "), lines:[] } : { date:"", name:s, lines:[] }; events.push(cur); }
  });
  const I = { client:field(L, "Client"), phone0:field(L, "Phone"), event:field(L, "Event"), dates:field(L, "Date(s)"), location:field(L, "Location"), status:field(L, "Status"),
    no:(t.match(/ADZ-\d+/) || [""])[0], phone:"", events:events.map(e => ({ date:e.date, name:e.name, lines:e.lines.join("\n") })),
    deliverables:bullets(section(L, "DELIVERABLES", H)).join("\n"), complimentary:bullets(section(L, "COMPLIMENTARY", H)).join("\n"),
    prices:[], travelMode:"km", travelAmt:"", discount:"", advance:"", mode:"via UPI", due:field(L, "Balance due") || "On the event day" };
  section(L, "PRICE", H).forEach(s => {
    const i = s.lastIndexOf(":"); if (i < 0 || /^total/i.test(s)) return;
    const label = s.slice(0, i).trim(), v = s.slice(i + 1).trim();
    if (/travel/i.test(label)){ if (/per km/i.test(v)) I.travelMode = "km"; else { I.travelMode = "amt"; I.travelAmt = String(amt(v)); } }
    else if (/discount/i.test(label)) I.discount = String(amt(v));
    else I.prices.push({ label, amt:String(amt(v)) });
  });
  I.advance = String(amt(field(L, "Advance paid")));
  I.phone = I.phone0; delete I.phone0;
  return I.client || I.prices.length ? I : null;
};
/* older PDFs (made before the studio): read what the labels give */
EV.readInvoiceLoose = function(raw){
  const t = String(raw || "").replace(/\r/g, ""); if (!/ADZ-\d+/.test(t)) return null;
  const grab = re => { const m = t.match(re); return m ? m[1].trim() : ""; };
  const segs = t.split("\n").map(l => l.split(/\s{3,}/).map(x => x.trim()).filter(Boolean));
  const flat = [].concat(...segs);
  const after = key => { for (const row of segs){ const i = row.findIndex(x => x === key || x.startsWith(key + " ")); if (i >= 0) return row[i] === key ? (row[i + 1] || "") : row[i].slice(key.length).trim(); } return ""; };
  /* Canva-made invoices write "Client Name : Sidhiq" */
  const colon = key => { const m = t.match(new RegExp(key + "\\s*:\\s*([^\\n]+?)(?:\\s{2,}|$)", "im")); return m ? m[1].trim() : ""; };
  const nc = s => String(s || "").replace(/^[:\s]+/, "").trim();
  const I = { client:nc(colon("Client Name") || after("Client")), event:nc(colon("Event") || after("Event")), dates:nc(colon("Date\\(s\\)") || after("Date(s)")), location:nc(colon("Location") || after("Location")), status:after("Status"), no:grab(/(ADZ-\d+)/), phone:nc(colon("Contact No")),
    events:[], deliverables:"", complimentary:"", prices:[], travelMode:"km", travelAmt:"", discount:"", advance:String(amt(colon("Advance Paid") || after("Advance paid"))), mode:"via UPI", due:after("Balance due") || "On the event day" };
  if (/^name\b/i.test(I.client)) I.client = nc(I.client.replace(/^name\b/i, ""));
  flat.forEach(x => { const m = x.match(/^(\d{1,2}\s+[A-Za-z]+\s+\d{4})\s*·\s*(.+)$/); if (m) I.events.push({ date:m[1], name:m[2], lines:"" }); });
  segs.forEach(row => row.forEach((x, i) => {
    if (/collection|package|coverage/i.test(x) && !/details|policy/i.test(x)){ const a = amt(row[i + 1] || x); if (a) I.prices.push({ label:x.replace(/\s*₹.*$/, ""), amt:String(a) }); }
    if (/^travel (expense|charge)/i.test(x)){ const v = row[i + 1] || ""; if (/per km/i.test(v + x)) I.travelMode = "km"; else if (amt(v)){ I.travelMode = "amt"; I.travelAmt = String(amt(v)); } }
    if (/^discount$/i.test(x)) I.discount = String(amt(row[i + 1]));
  }));
  I.deliverables = flat.filter(x => /^(\d|all original|final delivery)/i.test(x) && /edited photo|original photo|reel|highlight|full-length|drone footage|google drive/i.test(x) && !/additional|same-day|^\d{1,2}\s+[A-Za-z]+\s+\d{4}/i.test(x) && x.length < 70).join("\n");
  if (!I.prices.length){ const tot = amt(grab(/TOTAL AMOUNT\s+(₹\s?[\d,]+)/i)); if (tot) I.prices.push({ label:"Coverage package", amt:String(tot) }); }
  return I;
};
EV.readQuoteLoose = function(raw){
  const t = String(raw || "").replace(/\r/g, ""); if (!/EVQ-\d+|Prepared for|Quotation/i.test(t)) return null;
  const segs = t.split("\n").map(l => l.split(/\s{3,}/).map(x => x.trim()).filter(Boolean));
  const after = key => {
    for (let r = 0; r < segs.length; r++){
      const row = segs[r], i = row.findIndex(x => x.toLowerCase() === key.toLowerCase() || x.toLowerCase().startsWith(key.toLowerCase() + " "));
      if (i < 0) continue;
      if (row[i].length > key.length) return row[i].slice(key.length).trim();
      if (row[i + 1]) return row[i + 1];
      for (let k = r + 1; k < segs.length && k < r + 5; k++) if (segs[k].length) return segs[k][0];
      return "";
    }
    return "";
  };
  const events = [];
  segs.forEach(row => { if (row.length >= 2 && /^(?:[A-Z][a-z]{2},\s+\d{1,2}\s+[A-Z][a-z]{2}|To be confirmed|Date of choice)/.test(row[0])){ const tm = team(row.slice(2).join(" ") || row[1]); events.push(Object.assign({ name:row[1].replace(/\s{2,}.*/, ""), date:row[0], note:"", reels:0 }, tm)); } });
  const tot = t.match(/Total\s+(₹\s?[\d,]+)/i);
  const Q = { client:after("Prepared for"), greet:"", phone:"", venue:after("Venue"), dates:after("Dates"), side:after("Coverage for") || "Bride side",
    events, photos:"", compReel:false, total:tot ? amt(tot[1]) : 0, no:(t.match(/EVQ-\d+/) || [""])[0] };
  Q.col = colOf(events); EV.resetReels(events);
  return Q.client || events.length ? Q : null;
};
})();
