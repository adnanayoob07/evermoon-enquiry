/* Evermoon bookings: kept in the studio's own store inside Claude, mirrored to Google Calendar.
   Used by invoice/, bookings/ and crew/. Needs shared/kit.js first. */
(function(){
"use strict";
const EV = window.EV, BK = window.BK = {};
const num = v => typeof v === "number" ? v : EV.num(v), inr = n => EV.inr(+n || 0);
const CAL = "Google Calendar";
BK.STAGES = ["Awaiting advance", "Advance received", "40% received", "Event day paid", "Paid in full"];
BK.ROLES = ["Photographer", "Cinematic videographer", "iPhone videographer", "Drone pilot", "Editor", "Other"];

/* ---------- where things are kept ---------- */
const use = n => { try { return window.claude && typeof window.claude.use === "function" ? Promise.resolve(window.claude.use(n)).catch(() => null) : Promise.resolve(null); } catch(e){ return Promise.resolve(null); } };
let dbP = null, mcpP = null;
BK.db = () => dbP || (dbP = use("db"));
BK.mcp = () => mcpP || (mcpP = use("mcp"));
BK.STUDIO = "https://claude.ai/artifact/KUAJUbYQAPq533tKxUrcB9";

/* ---------- dates ---------- */
const pad = n => String(n).padStart(2, "0");
BK.iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
BK.date = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
BK.today = () => BK.iso(new Date());
BK.nice = s => { const d = BK.date(s); return d ? EV.DOW[d.getDay()].slice(0, 3) + ", " + d.getDate() + " " + EV.MON[d.getMonth()].slice(0, 3) + " " + d.getFullYear() : "Date to confirm"; };
const nextDay = s => { const d = BK.date(s); d.setDate(d.getDate() + 1); return BK.iso(d); };
const key = () => Math.random().toString(36).slice(2, 9);

/* ---------- crew needed, read from the invoice's team lines ---------- */
const WORD = { one:1, two:2, three:3, four:4, five:5, a:1, an:1 };
BK.need = function(lines){
  const n = { ph:0, cin:0, iph:0, drone:0 };
  (lines || []).join(",").split(/,|\+|\band\b|&|\//i).map(s => s.trim().toLowerCase()).filter(Boolean).forEach(s => {
    const m = s.match(/^(\d+|one|two|three|four|five|a|an)\b/), c = m ? (WORD[m[1]] || +m[1]) : 1;
    if (/drone|helicam/.test(s)){ n.drone += c; return; }
    if (/iphone/.test(s)) n.iph += c;
    else if (/video|cinematograph|\bfilm/.test(s)) n.cin += c;
    if (/photo/.test(s)) n.ph += c;
  });
  return n;
};
/* one crew slot for every person the coverage needs: camera photos + iPhone = a Photo slot and an iPhone slot */
BK.ROLE = { ph:"Photo", cin:"Video", iph:"iPhone", drone:"Drone", x:"Extra" };
BK.ROLEFULL = { ph:"Photographer", cin:"Cinematic videographer", iph:"iPhone videographer", drone:"Drone pilot" };
BK.fixSlots = function(d){
  const n = d.need || {}, old = Array.isArray(d.slots) ? d.slots : [], out = [];
  ["ph", "cin", "iph", "drone"].forEach(r => { for (let i = 0; i < (n[r] || 0); i++) out.push({ r, name:"" }); });
  old.forEach(s => { if (!s || !s.name) return; const t = out.find(x => x.r === s.r && !x.name); if (t) t.name = s.name; else out.push({ r:"x", name:s.name }); });
  if (!old.length) (d.crew || []).forEach(nm => { const t = out.find(x => !x.name); if (t) t.name = nm; else out.push({ r:"x", name:nm }); });
  d.slots = out; d.crew = out.filter(s => s.name).map(s => s.name);
  return d;
};
BK.open = d => (d.slots || []).filter(s => s.r !== "x" && !s.name).length;
BK.needText = n => [n.ph && n.ph + " photo", n.cin && n.cin + " video", n.iph && n.iph + " iPhone", n.drone && "drone"].filter(Boolean).join(" · ");
BK.needCount = n => (n.ph || 0) + (n.cin || 0) + (n.iph || 0) + (n.drone || 0);
const filler = s => /^(complete|full) event (photography )?coverage$/i.test(s.trim());

/* ---------- the payment plan from the quote ---------- */
BK.plan = (total, adv) => { adv = adv || Math.min(5000, total); const rest = Math.max(0, total - adv), s1 = Math.round(rest * 0.4 / 100) * 100, r2 = rest - s1, s2 = Math.round(r2 * 0.9 / 100) * 100; return { adv, s1, s2, s3: r2 - s2 }; };
BK.steps = g => g.kind === "eventday" ? [
  { k:"adv", label:"Advance", when:"to lock the dates", a:g.adv },
  { k:"s2", label:"Full balance", when:"on the event day", a:g.s2 }
] : [
  { k:"adv", label:"Advance", when:"to lock the dates", a:g.adv },
  { k:"s1", label:"40% of the balance", when:"before the event", a:g.s1 },
  { k:"s2", label:"90% of what remains", when:"on the event day", a:g.s2 },
  { k:"s3", label:"The last 10%", when:"on final delivery", a:g.s3 }
];

/* ---------- an invoice becomes a booking ---------- */
BK.idFor = I => { const m = String(I.no || "").match(/ADZ-\d+/i); return m ? m[0].toUpperCase() : "B-" + Date.now().toString(36); };
BK.fromInvoice = function(I){
  const split = s => (Array.isArray(s) ? s : String(s || "").split(/\n/)).map(x => String(x).trim()).filter(Boolean);
  const items = (I.prices || []).reduce((a, p) => a + num(p.amt), 0), disc = num(I.discount);
  const perKm = I.travelMode !== "amt", trav = perKm ? 0 : num(I.travelAmt), total = items + trav - disc;
  const g = BK.plan(total, num(I.advance));
  let st = BK.STAGES.indexOf(I.status); if (st < 0) st = num(I.advance) ? 1 : 0;
  const paid = BK.steps(g).slice(0, st).map(s => ({ k:s.k, label:s.label, amt:s.a, on:"" }));
  const days = (I.events || []).filter(e => e.name || e.date || e.lines).map(e => {
    const d = EV.parseDates(e.date)[0], team = split(e.lines).filter(x => !filler(x));
    return BK.fixSlots({ k:key(), date:d ? BK.iso(d) : "", dateText:e.date || "", name:(e.name || I.event || "Event").trim(), team, need:BK.need(team), crew:[], slots:[], calId:"", calSig:"" });
  });
  if (!days.length) EV.parseDates(I.dates).forEach(d => days.push(BK.fixSlots({ k:key(), date:BK.iso(d), dateText:EV.longDate(d), name:I.event || "Event", team:[], need:{ ph:1, cin:0, iph:0, drone:0 }, crew:[], slots:[], calId:"", calSig:"" })));
  return { id:BK.idFor(I), no:I.no || "", client:String(I.client || "").trim(), phone:String(I.phone || "").trim(), occasion:I.event || "", location:I.location || "", datesText:I.dates || "",
    days, deliverables:split(I.deliverables), complimentary:split(I.complimentary),
    items, discount:disc, travel:{ perKm, amt:trav, km:0 }, total, plan:g, paid, stage:"Booked", notes:"", orphans:[] };
};
/* the same invoice made again: keep the crew, calendar links, payments and notes already added */
BK.merge = function(old, nu){
  if (!old) return nu;
  const used = new Set(), same = (a, b) => a.toLowerCase().replace(/\W+/g, "") === b.toLowerCase().replace(/\W+/g, "");
  nu.days.forEach(d => {
    const o = old.days.find(x => !used.has(x.k) && same(x.name, d.name) && (x.date === d.date || !x.date || !d.date)) || old.days.find(x => !used.has(x.k) && x.date && x.date === d.date);
    if (o){ used.add(o.k); Object.assign(d, { k:o.k, crew:o.crew || [], slots:o.slots || [], calId:o.calId || "", calSig:o.calSig || "" }); BK.fixSlots(d); }
  });
  const sum = a => (a || []).reduce((s, p) => s + num(p.amt), 0);
  const gone = old.days.filter(x => !used.has(x.k) && x.calId).map(x => ({ calId:x.calId, title:x.name }));
  return Object.assign({}, old, nu, {
    paid: sum(old.paid) >= sum(nu.paid) ? old.paid : nu.paid, plan: old.plan && old.plan.kind === "eventday" ? old.plan : nu.plan,
    travel: Object.assign({}, nu.travel, { km:(old.travel && old.travel.km) || 0 }),
    stage: old.stage === "Cancelled" ? "Booked" : (old.stage || "Booked"), notes:old.notes || "",
    orphans: (old.orphans || []).concat(gone), created:old.created
  }, ...["phone", "location", "occasion", "datesText"].filter(k => !nu[k] && old[k]).map(k => ({ [k]:old[k] })));
};

/* ---------- money ---------- */
BK.money = function(b){
  const km = num(b.travel && b.travel.km), perKm = !!(b.travel && b.travel.perKm);
  const trav = perKm ? km * 15 : 0, grand = num(b.total) + trav;
  const got = (b.paid || []).reduce((s, p) => s + num(p.amt), 0), bal = grand - got;
  const travelOpen = perKm && !km && b.stage !== "Done";
  let next = null, cum = 0;
  for (const s of BK.steps(b.plan || BK.plan(num(b.total)))){ cum += s.a; if (got < cum){ next = { k:s.k, label:s.label, when:s.when, due:cum - got }; break; } }
  if (!next && bal > 0) next = { k:"x", label:"Balance", when:"to settle", due:bal };
  const adv = (b.paid || []).find(p => p.k === "adv");
  return { grand, got, bal, trav, travelOpen, next, adv:adv ? num(adv.amt) : 0 };
};
BK.first = b => (b.days || []).map(d => d.date).filter(Boolean).sort()[0] || "";
BK.last = b => (b.days || []).map(d => d.date).filter(Boolean).sort().pop() || "";

/* ---------- saving ---------- */
const queue = {};
BK.save = function(b){
  const run = async () => {
    const db = await BK.db(); if (!db) throw { code:"no_db" };
    b.updated = new Date().toISOString(); if (!b.created) b.created = b.updated; b.first = BK.first(b) || "9999-12-31";
    await db.doc("bookings/" + b.id).set(JSON.parse(JSON.stringify(b)));
    return b;
  };
  queue[b.id] = (queue[b.id] || Promise.resolve()).catch(() => {}).then(run);
  return queue[b.id];
};
BK.get = async id => { const db = await BK.db(); if (!db) return null; const s = await db.doc("bookings/" + id).get(); return s.exists ? JSON.parse(JSON.stringify(s.data())) : null; };
/* two devices can give out the same ADZ number: a different client under that number gets its own booking */
const words = s => String(s || "").toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter(x => x.length > 2);
const sameClient = (a, b) => { const A = words(a), W = words(b); return !A.length || !W.length || A.some(x => W.includes(x)); };
BK.addInvoice = async function(I){
  const nu = BK.fromInvoice(I); let old = await BK.get(nu.id);
  if (old && !sameClient(old.client, nu.client)){ nu.id = nu.id + "-" + (words(nu.client).join("-").slice(0, 30) || Date.now().toString(36)); old = await BK.get(nu.id); }
  const b = BK.merge(old, nu); await BK.save(b); return { b, isNew:!old };
};

/* ---------- Google Calendar ---------- */
BK.calText = function(b, d){
  const m = BK.money(b), plus = m.travelOpen ? " + travel" : "", sl = d.slots || [], open = BK.open(d);
  const names = sl.filter(s => s.name).map(s => s.name), crew = sl.filter(s => s.name).map(s => s.name + (s.r !== "x" ? " (" + BK.ROLE[s.r].toLowerCase() + ")" : "")).join(", ");
  const title = (b.stage === "Cancelled" ? "❌ CANCELLED – " : "") + "📸 " + b.client + " – " + d.name + " · Crew: " + (names.length ? names.join(", ") + (open ? " + " + open + " to find" : "") : "TBD");
  const L = [
    d.name + (b.occasion && b.occasion !== d.name ? " · " + b.occasion : ""),
    "Coverage: " + (d.team.length ? d.team.join(", ") : "to confirm"),
    "Crew: " + (crew || "to be added") + (open ? " · still to find: " + sl.filter(s => s.r !== "x" && !s.name).map(s => BK.ROLE[s.r].toLowerCase()).join(", ") : ""),
    "Client: " + b.client + (b.phone ? " · " + b.phone : ""),
    "Invoice: " + (b.no || "—") + " · Total " + inr(m.grand) + plus,
    "Received: " + inr(m.got) + " · Balance: " + inr(m.bal) + plus,
    m.next ? "Next payment: " + inr(m.next.due) + " " + m.next.when : "",
    "", "Kept by Evermoon Studio · Bookings"
  ].filter((x, i, a) => x || (i && a[i - 1]));
  return { title, desc:L.join("\n"), loc:b.location || "" };
};
const pickId = p => {
  if (!p) return "";
  if (typeof p === "object"){ if (typeof p.id === "string") return p.id; if (p.event && typeof p.event.id === "string") return p.event.id; p = JSON.stringify(p); }
  try { const j = JSON.parse(p); if (j && typeof j.id === "string") return j.id; } catch(e){}
  const m = String(p).match(/"id"\s*:\s*"([^"]+)"/); return m ? m[1] : "";
};
/* add or refresh each day's calendar event; returns { ok, changed, code } and leaves calId/calSig on the days */
BK.sync = async function(b){
  const mcp = await BK.mcp(); if (!mcp) return { ok:false, changed:false, code:"no_mcp" };
  let changed = false;
  try {
    for (const o of (b.orphans || []).slice()){
      await mcp.callTool(CAL, "update_event", { eventId:o.calId, summary:"❌ Removed from the invoice – " + b.client + " – " + o.title, notificationLevel:"NONE" }).catch(() => {});
      b.orphans = b.orphans.filter(x => x !== o); changed = true;
    }
    const now = BK.today();
    for (const d of b.days){
      if (!d.date || d.date < now) continue;
      const t = BK.calText(b, d), sig = JSON.stringify([t.title, t.desc, t.loc, d.date]);
      if (d.calId && d.calSig === sig) continue;
      const base = { summary:t.title, description:t.desc, location:t.loc, allDay:true, startTime:d.date + "T00:00:00", endTime:nextDay(d.date) + "T00:00:00", notificationLevel:"NONE" };
      const create = async () => { const r = await mcp.callTool(CAL, "create_event", Object.assign({ colorId:"10", overrideReminders:[{ method:"popup", minutes:900 }] }, base)); const id = pickId(r && (r.payload !== undefined ? r.payload : r)); if (!id) throw { code:"no_id" }; d.calId = id; };
      if (d.calId){
        try { await mcp.callTool(CAL, "update_event", Object.assign({ eventId:d.calId }, base)); }
        catch(e){ if (e && e.code === "tool_error"){ d.calId = ""; await create(); } else throw e; }
      } else await create();
      d.calSig = sig; changed = true;
    }
    return { ok:true, changed };
  } catch(e){ return { ok:false, changed, code:(e && e.code) || "error", message:(e && e.message) || "" }; }
};
BK.unsync = async function(b){
  const mcp = await BK.mcp(); if (!mcp) return { ok:false, code:"no_mcp" };
  try { for (const d of b.days) if (d.calId){ await mcp.callTool(CAL, "delete_event", { eventId:d.calId, notificationLevel:"NONE" }); d.calId = ""; d.calSig = ""; } return { ok:true }; }
  catch(e){ return { ok:false, code:(e && e.code) || "error" }; }
};
BK.calSays = function(r){
  if (!r || r.ok) return "";
  return ({
    no_mcp:"Google Calendar works when this studio is open in Claude.",
    server_not_connected:"Add Google Calendar in claude.ai Settings → Connectors, then press Update calendar.",
    needs_reauth:"Reconnect Google Calendar in claude.ai Settings → Connectors, then press Update calendar.",
    not_in_manifest:"Google Calendar isn't allowed for this page yet. Press Update calendar and choose Allow.",
    approval_required:"Google Calendar needs your OK. Press Update calendar and choose Allow.",
    selection_required:"Choose which Google Calendar to use when Claude asks, then press Update calendar."
  })[r.code] || "The calendar didn't update just now. Press Update calendar to try again.";
};
/* invoice → booking → calendar, in one go */
BK.fromInvoiceAll = async function(I){
  const { b, isNew } = await BK.addInvoice(I);
  const r = await BK.sync(b);
  if (r.changed) await BK.save(b);
  return { b, isNew, cal:r };
};
})();
