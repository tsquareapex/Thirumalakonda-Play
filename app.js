/* PLYSOFTWARE – demo web app (data stored in browser; Supabase schema in /supabase) */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const inr = n => (n < 0 ? '-₹' : '₹') + Math.abs(Number(n || 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const fmtD = d => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
/* SHOP.owner is the WhatsApp / contact number: only from the Employees marked as sender ('' until one is added).
   No number is built into the code, so a new copy of the app can never use someone else's. */
const sender = () => (db && db.admins.find(a => a.sender)) || null;
const SHOP = { name: 'PLYSOFTWARE', get owner() { return sender()?.phone || ''; } };
const NO_SENDER = 'No WhatsApp number set. Add it in Employees.';
const fromText = () => SHOP.owner || 'the number saved in Employees';
const KEY = 'tkp_db_v1';

/* ---------- data ---------- */
const SB_URL = 'https://yynulnhsifaefpjelcls.supabase.co', SB_KEY = 'sb_publishable_rcZ6EJcqqiEp0QUB5FZ1KQ_CPBxzsLg';
let sb = null, db = null, snap = {}, saving = null;
const blank = () => ({ seq: {}, nextBill: 1, nextRet: 1, parties: [], bills: [], returns: [], employees: [], admins: [] });
/* admin profiles share the employees table (no database change needed); the role column holds "admin|level|sender|phone number ID" */
const adminRole = a => ['admin', a.level, a.sender ? 1 : 0, a.pnid || '', a.email || '', a.title || '', a.sig || ''].join('|');
const isAdminRow = e => String(e.role).startsWith('admin|');
const toAdmin = e => { const [, level, snd, pnid, email, title, sig] = e.role.split('|'); return { id: e.id, name: e.name, phone: e.phone || '', level: level === 'Staff' ? 'Staff1' : level, sender: snd === '1', pnid: pnid || '', email: email || '', title: title || DESIG[level === 'Staff' ? 'Staff1' : level] || '', sig: sig || '' }; };
/* who is signed in: the profile whose login email matches; otherwise the WhatsApp sender profile */
let authEmail = '';
/* a plain user ID such as staff1 is stored as staff1@plysoftware.app (Supabase logins need an email-shaped name) */
const LOGIN_DOMAIN = '@plysoftware.app';
const loginId = v => { v = String(v || '').trim().toLowerCase(); return v && !v.includes('@') ? v + LOGIN_DOMAIN : v; };
const showId = v => String(v || '').endsWith(LOGIN_DOMAIN) ? v.slice(0, -LOGIN_DOMAIN.length) : String(v || '');
const okLogin = v => v.endsWith(LOGIN_DOMAIN) ? /^[a-z0-9._-]{3,30}@plysoftware\.app$/.test(v) : /^\S+@\S+\.\S+$/.test(v);
const meStrict = () => { const e = authEmail.toLowerCase(); return (e && db && db.admins.find(a => a.email && a.email.toLowerCase() === e)) || null; };
const ALLP = ['dash', 'sdash', 'customers', 'vendors', 'bill', 'sbill', 'bills', 'returns', 'dues', 'route', 'staff', 'reports'];
const ACCESS = { Admin: [...ALLP, 'logins', 'pay', 'discount'], Owner: [...ALLP, 'pay', 'discount'], Accountant: ['dues', 'bills', 'customers', 'vendors', 'reports', 'pay'], Driver: ['route', 'returns'],
  Staff1: ['bill', 'sbill', 'bills', 'customers', 'vendors', 'returns', 'route'], Staff2: ['bill', 'sbill', 'bills', 'customers', 'vendors', 'returns', 'route'] };
const HOME = { Admin: 'dash', Owner: 'dash', Accountant: 'dues', Driver: 'route', Staff1: 'bill', Staff2: 'bill' };
/* the signed-in person's role; before any Admin profile exists, every login acts as Admin so the first Admin can be set up */
const roleNow = () => { if (!db) return 'Admin'; const m = meStrict(); if (m) return m.level; return db.admins.some(a => a.level === 'Admin') ? '' : 'Admin'; };
const can = k => (ACCESS[roleNow()] || []).includes(k);
const isAdmin = () => can('logins');
const me = () => { const e = authEmail.toLowerCase(); return (e && db.admins.find(a => a.email && a.email.toLowerCase() === e)) || sender() || db.admins[0] || null; };

/* ---------- Supabase persistence (only changed rows are written) ---------- */
const sig = (row, b) => JSON.stringify([row, b && [b.items, b.pays]]);
const rowsOf = () => {
  const r = {};
  db.parties.forEach(p => r['parties:' + p.id] = ['parties', { id: p.id, type: p.type, name: p.name, phone: p.phone, email: p.email, address: p.address, city: p.city, state: p.state, tolerance_days: p.tol, created_at: p.created }]);
  db.bills.forEach(b => r['bills:' + b.id] = ['bills', { id: b.id, party_id: b.partyId, bill_date: b.date, total: b.total, delivery: deliveryText(b) }, b]);
  db.returns.forEach(x => r['returns:' + x.id] = ['returns', { id: x.id, party_id: x.partyId, bill_id: x.billId, item: x.item, qty: x.qty, amount: x.amount, returned_on: x.date, status: x.status + (x.reqQty && x.reqQty !== x.qty ? '|' + x.reqQty : '') }]);
  db.employees.forEach(e => r['employees:' + e.id] = ['employees', { id: e.id, name: e.name, role: e.role, phone: e.phone }]);
  db.admins.forEach(a => r['employees:' + a.id] = ['employees', { id: a.id, name: a.name, role: adminRole(a), phone: a.phone }]);
  Object.entries(db.seq).forEach(([k, v]) => r['code_seq:' + k] = ['code_seq', { prefix: k, last: v }]);
  return r;
};
async function flush() {
  const rows = rowsOf(), order = ['parties', 'code_seq', 'bills', 'returns', 'employees'];
  const changed = Object.entries(rows).filter(([k, [, row, b]]) => snap[k] !== sig(row, b));
  for (const t of order) {
    for (const [k, [tab, row, b]] of changed) {
      if (tab !== t) continue;
      let e = (await sb.from(tab).upsert(row)).error;
      if (!e && b) {
        await sb.from('bill_items').delete().eq('bill_id', b.id); await sb.from('payments').delete().eq('bill_id', b.id);
        if (b.items.length) e = (await sb.from('bill_items').insert(b.items.map(i => ({ bill_id: b.id, code: i.code, description: i.desc, qty: i.qty, price: i.price })))).error;
        if (!e && b.pays.length) e = (await sb.from('payments').insert(b.pays.map(p => ({ bill_id: b.id, paid_on: p.date, amount: p.amt })))).error;
      }
      if (e) { console.error(e); toast('Save failed: ' + e.message); } else snap[k] = sig(row, b);
    }
  }
}
const save = () => { saving = (saving || Promise.resolve()).then(flush); return saving; };
async function load() {
  const q = async t => { const r = await sb.from(t).select('*'); if (r.error) throw r.error; return r.data; };
  const [ps, bs, it, py, rs, em, sq] = await Promise.all(['parties', 'bills', 'bill_items', 'payments', 'returns', 'employees', 'code_seq'].map(q));
  db = blank();
  db.parties = ps.map(p => ({ id: p.id, type: p.type, name: p.name, phone: p.phone || '', email: p.email || '', address: p.address || '', city: p.city || '', state: p.state, tol: p.tolerance_days, created: (p.created_at || '').slice(0, 10) }));
  db.bills = bs.map(b => ({ id: b.id, partyId: b.party_id, date: b.bill_date, total: +b.total, delivery: String(b.delivery || 'Pending').split('|')[0], disc: +String(b.delivery || '').split('|')[1] || 0,
    items: it.filter(i => i.bill_id === b.id).map((i, n) => ({ code: i.code, desc: i.description, qty: +i.qty, price: +i.price, ...doneOf(b.delivery, n, +i.qty), dp: dpOf(b.delivery, n) })),
    pays: py.filter(p => p.bill_id === b.id).map(p => ({ date: p.paid_on, amt: +p.amount })) }));
  db.bills.forEach(b => { if (b.items.some(i => (i.done && i.dq !== i.qty) || i.dp > 0)) recalcTotal(b); });
  db.returns = rs.map(r => ({ id: r.id, partyId: r.party_id, billId: r.bill_id, item: r.item, qty: +r.qty, reqQty: +String(r.status || '').split('|')[1] || +r.qty, amount: +r.amount, date: r.returned_on, status: String(r.status || '').split('|')[0], driver: '' }));
  db.employees = em.filter(e => !isAdminRow(e)).map(e => ({ id: e.id, name: e.name, role: e.role, phone: e.phone || '' }));
  db.admins = em.filter(isAdminRow).map(toAdmin);
  sq.forEach(s => db.seq[s.prefix] = s.last);
  const mx = a => a.reduce((m, x) => Math.max(m, parseInt(String(x.id).replace(/\D/g, '')) || 0), 0) + 1;
  db.nextBill = Math.max(mx(db.bills), (db.seq[BILL_SEQ] || 0) + 1); db.nextRet = mx(db.returns);
  snap = {}; Object.entries(rowsOf()).forEach(([k, [, row, b]]) => snap[k] = sig(row, b));
  if (!db.parties.length) { seed(); await save(); }
}
function seed() {
  db.employees.push({ id: 1, name: 'Ramesh', role: 'Driver', phone: '' });
  addParty({ type: 'customer', name: 'Thouhidh', phone: '9494409313', city: 'Dharmavaram', address: 'Main Road', tol: 5 });
}
function prefix(city, type) { return (type === 'vendor' ? 'V' : '') + townCode(city || 'XXX'); }
function addParty(o) {
  const p = prefix(o.city || 'XXX', o.type); db.seq[p] = (db.seq[p] || 0) + 1;
  const id = p + String(db.seq[p]).padStart(5, '0');
  db.parties.push({ id, type: o.type, name: o.name || 'Unnamed', phone: o.phone || '', email: o.email || '', address: o.address || '',
    city: o.city || '', state: o.state || 'Andhra Pradesh', tol: +o.tol || 5, created: today() });
  return id;
}
const BILL_SEQ = '#INV'; // row in code_seq holding the last invoice number used (town codes never start with #)
/* which items are already delivered: saved as positions in the bill's delivery text, e.g. "Pending|0|1,3" */
const doneIdx = b => b.items.map((i, n) => i.done && (b.delivery !== 'Delivered' || dqOf(i) !== i.qty) ? (dqOf(i) !== i.qty ? n + ':' + dqOf(i) : String(n)) : '').filter(Boolean).join(',');
/* delivered quantity of an item (0 until it is delivered; equals the ordered quantity unless the driver entered less) */
const dqOf = i => i.done ? (i.dq ?? i.qty) : 0;
function doneOf(text, n, qty) { const parts = String(text || '').split('|'), all = parts[0] === 'Delivered', hit = (parts[2] || '').split(',').find(x => x.split(':')[0] === String(n));
  if (!all && hit === undefined) return { done: false, dq: 0 }; const q = hit && hit.includes(':') ? +hit.split(':')[1] : qty; return { done: true, dq: q }; }
/* item-wise discount: each item keeps its own discount % (dp), saved as a 4th part of the delivery text, e.g. "Pending|0||0:5,2:3.5"
   (no database change needed). A % keeps the discount right when the delivered quantity is less than ordered. */
const discIdx = b => b.items.map((i, n) => i.dp > 0 ? n + ':' + String(+(+i.dp).toFixed(6)) : '').filter(Boolean).join(',');
const dpOf = (text, n) => { const hit = (String(text || '').split('|')[3] || '').split(',').find(x => x.split(':')[0] === String(n)); return hit ? Math.min(100, Math.max(0, +hit.split(':')[1] || 0)) : 0; };
const deliveryText = b => { const di = discIdx(b), dn = doneIdx(b);
  return di ? `${b.delivery}|${b.disc || 0}|${dn}|${di}` : b.delivery + (b.disc > 0 || dn ? '|' + (b.disc || 0) : '') + (dn ? '|' + dn : ''); };
const qtyTotals = b =>({ ord: b.items.reduce((t, i) => t + i.qty, 0), got: b.items.reduce((t, i) => t + dqOf(i), 0) });
const allDone = b => b.items.length > 0 && b.items.every(i => i.done);
function setDelivered(b, on) { b.items.forEach(i => { i.done = on; i.dq = on ? i.qty : 0; }); b.delivery = on ? 'Delivered' : 'Pending'; recalcTotal(b); }
function addBill(partyId, date, items, paid, delivery) {
  const id = 'INV-' + String(db.nextBill++).padStart(4, '0');
  db.seq[BILL_SEQ] = db.nextBill - 1;
  const total = items.reduce((s, i) => s + i.qty * i.price, 0);
  db.bills.push({ id, partyId, date, items, total, disc: 0, pays: paid > 0 ? [{ date, amt: +paid }] : [], delivery: delivery || 'Pending' });
  const nb = db.bills[db.bills.length - 1];
  nb.items.forEach(i => { i.done = delivery === 'Delivered'; i.dq = i.done ? i.qty : 0; i.dp = Math.min(100, Math.max(0, +i.dp || 0)); });
  recalcTotal(nb);
  return id;
}

/* ---------- ledger helpers ---------- */
const P = id => db.parties.find(p => p.id === id);
/* discount: b.total is always the amount after discount, so dues and statements stay right */
/* what is billed: the delivered quantity once an item is delivered, the ordered quantity while it is still to be delivered */
const effQ = i => i.done ? dqOf(i) : i.qty, lineAmt = i => effQ(i) * i.price;
const grossOf = b => money(b.items.reduce((s, i) => s + lineAmt(i), 0));
/* item-wise discount on one line, and the line amount after it */
const lineDisc = i => money(lineAmt(i) * Math.min(100, Math.max(0, +i.dp || 0)) / 100), lineNet = i => money(lineAmt(i) - lineDisc(i));
const itemDiscOf = b => money(b.items.reduce((s, i) => s + lineDisc(i), 0));
/* b.disc is the old one-discount-on-the-whole-bill amount; only older bills have it, new bills give discount per item */
const billDiscOf = b => Math.max(0, Math.min(b.disc || 0, money(grossOf(b) - itemDiscOf(b))));
const anyItemDisc = b => b.items.some(i => i.dp > 0);
/* bill total follows deliveries: call after any change to what has been delivered */
function recalcTotal(b) { b.disc = billDiscOf(b); b.total = money(grossOf(b) - itemDiscOf(b) - b.disc); }
/* all discount on the bill: item discounts plus any old whole-bill discount */
const discOf = b => money(itemDiscOf(b) + billDiscOf(b));
const isOwner = () => can('discount');
const paidOf = b => b.pays.reduce((s, x) => s + x.amt, 0);
/* returns are credited against the bill the goods came from */
const retOf = b => db.returns.filter(r => r.billId === b.id).reduce((s, r) => s + r.amount, 0);
const money = n => Math.round(n * 100) / 100;
const dueOf = b => Math.max(0, money(b.total - retOf(b) - paidOf(b)));
/* money to give back: payments and returns together are more than the bill */
const creditOf = b => Math.max(0, money(paidOf(b) + retOf(b) - b.total));
const isOver = b => { const p = P(b.partyId); return dueOf(b) > 0 && today() > addDays(b.date, p ? p.tol : 5); };
const overDays = b => Math.floor((new Date(today()) - new Date(addDays(b.date, P(b.partyId).tol))) / 864e5);
function ledger(pid) {
  const bills = db.bills.filter(b => b.partyId === pid), rets = db.returns.filter(r => r.partyId === pid);
  const total = bills.reduce((s, b) => s + b.total, 0), paid = bills.reduce((s, b) => s + paidOf(b), 0);
  const ret = rets.reduce((s, r) => s + r.amount, 0);
  const overdue = bills.filter(isOver).reduce((s, b) => s + dueOf(b), 0);
  return { bills, rets, total, paid, ret, balance: money(total - paid - ret), overdue, isOver: bills.some(isOver) && money(total - paid - ret) > 0 };
}
const retDelayed = r => r.status === 'Pending Pickup' && today() > addDays(r.date, 2);

/* ---------- UI plumbing ---------- */
/* the icon of each entry has the same name (see ICONS in theme.js) */
const NAV = [['dash', 'Customer Dashboard'], ['sdash', 'Supplier Dashboard'], ['customers', 'Customers'], ['vendors', 'Suppliers'],
  ['bill', 'Customer Bill'], ['sbill', 'Supplier Bill'], ['bills', 'All Bills'], ['returns', 'Returns'],
  ['dues', 'Due Reminders'], ['route', 'Driver Route'], ['staff', 'Employees'], ['reports', 'Reports']];
let page = 'dash', sel = { customer: null, vendor: null }, filt = '';
const go = p => { if (!can(p)) p = HOME[roleNow()] || 'none'; page = p; $('#side').classList.remove('open'); render(); };
let snackT = null;
function snack(t, undo) { const e = $('#snack'); e.innerHTML = '<span></span><button type="button">UNDO</button>'; e.firstChild.textContent = t; e.lastChild.onclick = () => { clearTimeout(snackT); e.classList.remove('show'); undo(); }; e.classList.add('show'); clearTimeout(snackT); snackT = setTimeout(() => e.classList.remove('show'), 7000); }
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); setTimeout(() => e.classList.remove('show'), 2200); }
function modal(html) { $('#mbody').innerHTML = html; $('#modal').classList.remove('hidden'); }
const closeModal = () => { stPeriod = { from: '', to: '' }; $('#modal').classList.add('hidden'); };
const tag = (t, c) => `<span class="tag t-${c}">${esc(t)}</span>`;
const waLink = (phone, text) => `https://wa.me/91${String(phone).replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(text)}`;

/* date, bell and profile in the top bar */
function renderTop() {
  const late = dueBills('customer').filter(isOver).length, bc = $('#bellcount'), a = me(), name = a ? a.name : SHOP.name;
  $('#today').textContent = fmtD(today());
  const r = roleNow(); document.body.classList.toggle('nopay', !can('pay')); document.body.classList.toggle('isdriver', r === 'Driver');
  $('#gs').style.display = can('customers') ? '' : 'none'; $('#bell').style.display = can('dues') ? '' : 'none';
  const chat = r === 'Admin' || r === 'Owner'; $('#botbtn').style.display = chat ? '' : 'none'; if (!chat) $('#bot').classList.add('hidden');
  bc.textContent = late > 99 ? '99+' : late; bc.classList.toggle('hidden', !late);
  $('#bell').title = late ? `${late} bill(s) are past their tolerance days` : 'No bill is past its tolerance days';
  $('#profname').textContent = name; $('#proflevel').textContent = a ? (ROLE_LABEL[a.level] || a.level) : 'Admin';
  $('#profav').textContent = a ? name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'PS' : 'PS';
}
/* search box: customers, suppliers and bills */
function searchHits(text) {
  const q = text.trim().toLowerCase(), digits = q.replace(/\D/g, ''); if (!q) return null;
  const parties = db.parties.filter(p => (p.name + ' ' + p.id + ' ' + p.city).toLowerCase().includes(q) || (digits.length >= 3 && String(p.phone || '').replace(/\D/g, '').includes(digits))).slice(0, 6);
  const bills = db.bills.filter(b => b.id.toLowerCase().includes(q) || (P(b.partyId)?.name || '').toLowerCase().includes(q)).slice(-6).reverse();
  return { parties, bills };
}
function showSearch() {
  const box = $('#gsres'), r = db ? searchHits($('#gsin').value) : null;
  if (!r) return box.classList.add('hidden');
  box.innerHTML = (r.parties.length ? '<h4>Customers and suppliers</h4>' + r.parties.map(p => `<div class="gsr" data-act="gsParty" data-v="${esc(p.id)}"><span><b>${esc(p.name)}</b><br><small>${esc(p.id)} · ${esc(p.city)}</small></span><span>${tag(p.type === 'vendor' ? 'Supplier' : 'Customer', p.type === 'vendor' ? 'gold' : 'green')}</span></div>`).join('') : '')
    + (r.bills.length ? '<h4>Bills</h4>' + r.bills.map(b => `<div class="gsr" data-act="gsBill" data-v="${esc(b.id)}"><span><b>${esc(b.id)}</b> · ${esc(P(b.partyId)?.name)}<br><small>${fmtD(b.date)} · due ${inr(dueOf(b))}</small></span><b>${inr(b.total)}</b></div>`).join('') : '')
    || '<div class="gsnone">Nothing found</div>';
  box.classList.remove('hidden');
}
const clearSearch = () => { $('#gsin').value = ''; $('#gsres').classList.add('hidden'); };

function render() {
  if (!can(page)) page = HOME[roleNow()] || 'none';
  const navList = [...NAV, ['logins', 'User Logins']].filter(n => can(n[0]));
  $('#nav').innerHTML = navList.map(([k, l]) => `<a class="${k === page ? 'on' : ''}" data-act="go" data-v="${k}">${ic(k)}<span>${l}</span></a>`).join('');
  $('#title').textContent = (navList.find(n => n[0] === page) || [])[1] || '';
  renderTop();
  $('#view').innerHTML = ({ dash: vDash, customers: () => vParties('customer'), vendors: () => vParties('vendor'), sdash: vSDash, bill: () => vBill('customer'), sbill: () => vBill('vendor'), bills: vBills,
    returns: vReturns, route: vRoute, dues: vDues, staff: vPeople, reports: vReports, logins: vLogins, none: vNone })[page]();
  renderOwner();
  if (page === 'bill' || page === 'sbill') recalc();
}

/* ---------- Dashboard period (date range) ---------- */
const PRESETS = [['tm', 'This month'], ['lm', 'Last month'], ['m3', 'Last 3 months'], ['m6', 'Last 6 months'], ['fy', 'This financial year'], ['all', 'All time']];
const per = { key: 'tm', from: '', to: '' };
const ym = (d, back = 0) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 - back, 1)).toISOString().slice(0, 7);
const monthEnd = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
const monthName = (m, o = { month: 'long', year: 'numeric' }) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-IN', { ...o, timeZone: 'UTC' });
const allDates = () => [...db.bills.flatMap(b => [b.date, ...b.pays.map(p => p.date)]), ...db.returns.map(r => r.date)].filter(Boolean).sort();
function range() {
  const t = today(), m = t.slice(0, 7), k = per.key;
  if (k === 'custom') return { from: per.from, to: per.to };
  if (k.length === 7) return { from: k + '-01', to: monthEnd(k) };
  if (k === 'lm') return { from: ym(t, 1) + '-01', to: monthEnd(ym(t, 1)) };
  if (k === 'm3' || k === 'm6') return { from: ym(t, k === 'm3' ? 2 : 5) + '-01', to: monthEnd(m) };
  if (k === 'fy') { const y = +t.slice(0, 4) - (+t.slice(5, 7) < 4 ? 1 : 0); return { from: y + '-04-01', to: (y + 1) + '-03-31' }; }
  if (k === 'all') { const d = allDates(); return { from: d[0] || t, to: d.length && d[d.length - 1] > t ? d[d.length - 1] : t }; }
  return { from: m + '-01', to: monthEnd(m) };
}
const inRange = (d, r) => d >= r.from && d <= r.to;
const periodText = r => fmtD(r.from) + ' – ' + fmtD(r.to);
function periodBar() {
  const r = range(), months = [...allDates().map(d => d.slice(0, 7))];
  for (let i = 0; i < 12; i++) months.push(ym(today(), i));
  const opts = [...new Set(months)].sort().reverse().map(m => `<option value="${m}" ${per.key === m ? 'selected' : ''}>${monthName(m)}</option>`).join('');
  return `<div class="card period"><div class="rtabs">${PRESETS.map(([k, l]) => `<button class="sm ${per.key === k ? '' : 'ghost'}" data-act="period" data-v="${k}">${l}</button>`).join('')}</div>
  <div class="row" style="margin-top:10px"><div><label>Month wise</label><select data-input="pmonth"><option value="">— pick a month —</option>${opts}</select></div>
  <div><label>From date</label><input type="date" id="pfrom" value="${r.from}"></div><div><label>To date</label><input type="date" id="pto" value="${r.to}"></div>
  <div style="flex:0 0 auto"><button data-act="periodApply">Apply range</button></div></div>
  <p class="showing">Showing: <b>${periodText(r)}</b></p></div>`;
}
/* figures for one party inside a date range: bills and returns by their date, payments by the date paid */
function rangeLedger(pid, r) {
  const l = ledger(pid);
  const bills = l.bills.filter(b => inRange(b.date, r)), rets = l.rets.filter(x => inRange(x.date, r));
  const pays = l.bills.flatMap(b => b.pays).filter(p => inRange(p.date, r));
  const total = bills.reduce((s, b) => s + b.total, 0), paid = pays.reduce((s, p) => s + p.amt, 0), ret = rets.reduce((s, x) => s + x.amount, 0);
  const od = bills.filter(isOver);
  /* what is still due on the bills dated in this period (their own payments and returns, whenever they happened) */
  const billPaid = bills.reduce((s, b) => s + paidOf(b), 0), billRet = bills.reduce((s, b) => s + retOf(b), 0);
  return { allRets: l.rets, bills, rets, pays, total, paid, ret, billPaid, billRet, balance: money(total - billPaid - billRet), overdue: od.reduce((s, b) => s + dueOf(b), 0),
    isOver: od.length > 0 && l.balance > 0, active: !!(bills.length || rets.length || pays.length), outstanding: l.balance };
}

/* ---------- dashboard charts ---------- */
const SERIES = { total: '#2f5fb3', paid: '#1e9a68', ret: '#e0861a' }, STATUS = { paid: '#1e9a68', ret: '#e0861a', due: '#1c3560' };
/* weeks for ranges up to 45 days, otherwise months */
function buckets(r, L) {
  const weekly = (new Date(r.to) - new Date(r.from)) / 864e5 < 45, list = [], short = d => fmtD(d).slice(0, -5);
  if (weekly) for (let d = r.from; d <= r.to; d = addDays(d, 7)) { const end = addDays(d, 6) < r.to ? addDays(d, 6) : r.to; list.push({ from: d, to: end, name: d === end ? short(d) : short(d) + ' – ' + short(end) }); }
  else for (let m = r.from.slice(0, 7); m <= r.to.slice(0, 7); m = ym(m + '-01', -1)) list.push({ from: m + '-01', to: monthEnd(m), name: monthName(m) });
  list.forEach(b => Object.assign(b, { total: 0, paid: 0, ret: 0 }));
  const add = (d, key, v) => { const b = list.find(x => inRange(d, x)); if (b) b[key] += v; };
  L.forEach(({ l }) => { l.bills.forEach(b => add(b.date, 'total', b.total)); l.pays.forEach(p => add(p.date, 'paid', p.amt)); l.rets.forEach(x => add(x.date, 'ret', x.amount)); });
  return { weekly, list };
}
/* one block per week / month with a labelled bar for each figure; empty periods are left out */
function trendChart(r, L, names) {
  const keys = Object.keys(names), { weekly, list } = buckets(r, L), used = list.filter(b => keys.some(k => b[k]));
  const title = (weekly ? 'Week-wise ' : 'Month-wise ') + keys.map(k => names[k]).join(', ');
  const max = Math.max(1, ...used.flatMap(b => keys.map(k => b[k])));
  return `<div class="card" style="margin-top:14px"><h3>${title}</h3>
  ${used.map(b => `<div class="pblock"><div class="pname">${b.name}</div><div>${keys.map(k => `<div class="pline"><span><i style="background:${SERIES[k]}"></i>${names[k]}</span>
  <div class="ptrack"><em style="width:${b[k] / max * 100}%;background:${SERIES[k]}${b[k] > 0 ? ';min-width:3px' : ''}"></em></div><b>${inr(b[k])}</b></div>`).join('')}</div></div>`).join('') || `<p class="mut">No transactions between ${periodText(r)}. Pick another period above.</p>`}
  ${used.length && used.length < list.length ? `<p class="hint">${weekly ? 'Weeks' : 'Months'} with no transactions are not shown.</p>` : ''}</div>`;
}
/* donut: where the money of the period's bills stands today (the three parts always add up to the bill total) */
function statusChart(title, L, names) {
  let total = 0, paid = 0, ret = 0;
  L.forEach(({ l }) => l.bills.forEach(b => {
    const back = Math.min(l.allRets.filter(x => x.billId === b.id).reduce((s, x) => s + x.amount, 0), b.total);
    total += b.total; ret += back; paid += Math.min(paidOf(b), b.total - back);
  }));
  if (!total) return `<div class="card"><h3>${title}</h3><p class="mut">No bills in this period.</p></div>`;
  const parts = [[names.paid, paid, STATUS.paid], [names.ret, ret, STATUS.ret], [names.due, total - paid - ret, STATUS.due]].filter(p => p[1] > 0.005 || p[0] !== names.ret);
  let at = 0; const stops = parts.filter(p => p[1] > 0).map(([, v, c]) => { const a = at; at += v / total * 100; return `${c} ${a}% ${at}%`; });
  const pct = v => { const x = v / total * 100; return x > 0 && x < 1 ? '<1%' : Math.round(x) + '%'; };
  return `<div class="card"><h3>${title}</h3><div class="donutrow">
  <div class="donut" role="img" aria-label="${esc(parts.map(([n, v]) => n + ' ' + inr(v)).join(', '))}" style="background:conic-gradient(${stops.join(',')})"><div><small>${names.total}</small><b>${inr(total)}</b></div></div>
  <div class="dlist">${parts.map(([n, v, c]) => `<div><i style="background:${c}"></i><span>${n}<br><b>${inr(v)}</b></span><strong>${pct(v)}</strong></div>`).join('')}</div></div>
  <p class="hint">Bills dated in this period, with all payments and returns recorded against them so far.</p></div>`;
}
function topChart(title, L, color, empty) {
  const top = L.filter(x => x.l.total > 0).sort((a, b) => b.l.total - a.l.total).slice(0, 5), max = top.length ? top[0].l.total : 1;
  return `<div class="card"><h3>${title}</h3>${top.map(x => `<div class="hbar"><span title="${esc(x.p.name)}">${esc(x.p.name)}</span><b>${inr(x.l.total)}</b><div><i style="width:${x.l.total / max * 100}%;background:${color}"></i></div></div>`).join('') || `<p class="mut">${empty}</p>`}</div>`;
}

/* ---------- Supplier dashboard ---------- */
function vSDash() {
  const r = range(), vs = db.parties.filter(p => p.type === 'vendor'), L = vs.map(p => ({ p, l: rangeLedger(p.id, r) }));
  const sum = k => L.reduce((t, x) => t + x.l[k], 0), od = L.filter(x => x.l.overdue > 0);
  const bills = L.flatMap(x => x.l.bills);
  const pend = bills.filter(b => b.delivery === 'Pending');
  const recent = bills.slice().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 10);
  const hasRet = sum('ret') > 0, names = { total: 'Purchases', paid: 'Paid', ...(hasRet ? { ret: 'Returns' } : {}) };
  return heroBanner('Supplier <em>Purchases &amp; Payments</em>', 'Every purchase bill, payment and delivery received, in one place', 'New Supplier Bill', 'sbill', true) + periodBar() + `
  <div class="grid g4">
    <div class="card kpi ico"><span class="kic">${ic('sbill')}</span><div><small>Total Purchases</small><b>${inr(sum('total'))}</b><small>${bills.length} bill(s)</small></div></div>
    <div class="card kpi ico green"><span class="kic">${ic('coins')}</span><div><small>Paid to Suppliers</small><b>${inr(sum('paid'))}</b><small>payments made in period</small></div></div>
    <div class="card kpi ico red"><span class="kic">${ic('clock')}</span><div><small>Overdue Payable</small><b>${inr(sum('overdue'))}</b><small>${od.length} supplier(s) · period's bills</small></div></div>
    <div class="card kpi ico"><span class="kic">${ic('wallet')}</span><div><small>Net Payable</small><b>${inr(sum('balance'))}</b><small>still to pay on this period's bills</small></div></div>
    <div class="card kpi ico"><span class="kic">${ic('truck')}</span><div><small>Goods Awaiting Receipt</small><b>${pend.length}</b><small>from period's bills</small></div></div>
    <div class="card kpi ico"><span class="kic">${ic('users')}</span><div><small>Active Suppliers</small><b>${L.filter(x => x.l.active).length}</b><small>of ${vs.length} total</small></div></div>
  </div>
  <div class="grid g2" style="margin-top:14px">${statusChart('Where this period\'s purchases stand', L, { total: 'Purchases', paid: 'Paid', ret: 'Returned', due: 'Still to pay' })}${topChart('Top 5 suppliers by purchases', L, SERIES.total, 'No purchases in this period.')}</div>
  ${trendChart(r, L, names)}
  <div class="grid g2" style="margin-top:14px">
    <div class="card"><h3>Suppliers — select to see full picture</h3>
      <input placeholder="Search name / code / city" value="${esc(filt)}" data-input="filt">
      <div class="plist" style="margin-top:8px">${partyList(vs, 'vendor', r)}</div></div>
    <div class="card" id="detail">${sel.vendor ? partyDetail(sel.vendor, r) : '<p class="mut">Pick a supplier to see purchases, paid, overdue payable and bill history.</p>'}</div>
  </div>
  <div class="card scroll" style="margin-top:14px"><h3>Recent supplier bills in this period</h3><table><tr><th>Bill</th><th>Date</th><th>Supplier</th><th class="r">Total</th><th class="r">Paid</th><th class="r">Due</th><th></th></tr>
  ${recent.map(b => `<tr class="${isOver(b) ? 'overdue' : ''}"><td>${b.id}</td><td>${fmtD(b.date)}</td><td>${esc(P(b.partyId)?.name)}</td><td class="r">${inr(b.total)}</td><td class="r">${inr(paidOf(b))}</td><td class="r">${inr(dueOf(b))}</td>
  <td>${dueOf(b) > 0 ? `<button class="sm" data-act="pay" data-v="${b.id}">Pay</button> ` : tag('Paid', 'green')}<button class="sm ghost" data-act="invoice" data-v="${b.id}">View</button> ${billBtns(b)}</td></tr>`).join('') || '<tr><td colspan=7 class="mut">No supplier bills in this period</td></tr>'}</table></div>`;
}

/* ---------- Customer dashboard ---------- */
function vDash() {
  const r = range(), cs = db.parties.filter(p => p.type === 'customer'), L = cs.map(p => ({ p, l: rangeLedger(p.id, r) }));
  const sum = k => L.reduce((s, x) => s + x.l[k], 0);
  const od = L.filter(x => x.l.overdue > 0), bills = L.flatMap(x => x.l.bills);
  const rets = L.flatMap(x => x.l.rets), pendRet = L.flatMap(x => x.l.allRets).filter(x => x.status === 'Pending Pickup'); // waiting for pickup is a to-do list: counts every date, not just this period
  const pendDel = bills.filter(b => b.delivery === 'Pending');
  return heroBanner('Premium Interior<br>Materials for <em>Modern Spaces</em>', 'Plywood · Veneer Sheets · Laminates · Hardware · Fittings', 'New Customer Bill', 'bill') + materialsStrip() + periodBar() + `
  <div class="grid g4">
    <div class="card kpi ico"><span class="kic">${ic('cart')}</span><div><small>Total Sales</small><b>${inr(sum('total'))}</b><small>${bills.length} bill(s)</small></div></div>
    <div class="card kpi ico green"><span class="kic">${ic('coins')}</span><div><small>Collected</small><b>${inr(sum('paid'))}</b><small>payments received in period</small></div></div>
    <div class="card kpi ico"><span class="kic">${ic('returns')}</span><div><small>Returns Value</small><b>${inr(sum('ret'))}</b><small>${rets.length} return(s)</small></div></div>
    <div class="card kpi ico"><span class="kic">${ic('wallet')}</span><div><small>Net Balance (after returns)</small><b>${inr(sum('balance'))}</b><small>still due on this period's bills</small></div></div>
    <div class="card kpi ico red"><span class="kic">${ic('clock')}</span><div><small>Overdue Amount</small><b>${inr(sum('overdue'))}</b><small>${od.length} customer(s) · period's bills</small></div></div>
    <div class="card kpi ico"><span class="kic">${ic('sbill')}</span><div><small>Returns Pending Pickup</small><b>${pendRet.length}</b><small>${pendRet.filter(retDelayed).length} delayed · all dates</small></div></div>
    <div class="card kpi ico"><span class="kic">${ic('truck')}</span><div><small>Deliveries Pending</small><b>${pendDel.length}</b><small>from period's bills</small></div></div>
    <div class="card kpi ico"><span class="kic">${ic('users')}</span><div><small>Active Customers</small><b>${L.filter(x => x.l.active).length}</b><small>of ${cs.length} total</small></div></div>
  </div>
  <div class="grid g2" style="margin-top:14px">${statusChart('Where this period\'s sales money stands', L, { total: 'Sales', paid: 'Received', ret: 'Returned', due: 'Still to collect' })}${topChart('Top 5 customers by sales', L, SERIES.total, 'No sales in this period.')}</div>
  ${trendChart(r, L, { total: 'Sales', paid: 'Collected', ret: 'Returns' })}
  <div class="grid g2" style="margin-top:14px">
    <div class="card"><h3>Customers — select to see full picture</h3>
      <input placeholder="Search name / code / town" value="${esc(filt)}" data-input="filt">
      <div class="plist" style="margin-top:8px">${partyList(cs, 'customer', r)}</div></div>
    <div class="card" id="detail">${sel.customer ? partyDetail(sel.customer, r) : '<p class="mut">Pick a customer to see paid, overdue, total business, returns and history.</p>'}</div>
  </div>`;
}
/* r (date range) is passed by the dashboards only; Customers / Suppliers pages show all dates */
function partyList(arr, type, r) {
  const f = filt.toLowerCase();
  return arr.filter(p => !f || (p.name + p.id + p.city).toLowerCase().includes(f)).map(p => {
    const l = r ? rangeLedger(p.id, r) : ledger(p.id);
    return `<div class="pitem ${l.isOver ? 'od' : ''} ${sel[type] === p.id ? 'sel' : ''}" data-act="pick" data-t="${type}" data-v="${p.id}">
      <div><b>${esc(p.name)}</b><br><small class="mut">${p.id} · ${esc(p.city)}</small></div>
      <div class="r"><b class="${l.isOver ? 'red' : ''}">${inr(l.balance)}</b><br>${l.isOver ? tag('OVERDUE', 'red') : r && !l.active ? '<small class="mut">No activity</small>' : l.balance <= 0 ? tag('Clear', 'green') : ''}</div></div>`;
  }).join('') || '<p class="mut">No records.</p>';
}
let billLimit = 15; // customer / supplier detail lists show the newest bills first, 20 more on request
function partyDetail(id, r) {
  const p = P(id), l = r ? rangeLedger(id, r) : ledger(id), isC = p.type === 'customer';
  return `<div class="row" style="align-items:center"><div><h3 style="margin:0">${esc(p.name)} ${l.isOver ? tag('OVERDUE', 'red') : ''}</h3>
    <span class="mut">${p.id} · ${esc(p.address)} ${esc(p.city)}, ${esc(p.state)}<br>Phone: ${esc(p.phone || '—')} ${p.email ? '· Email: ' + esc(p.email) : ''} · Tolerance ${p.tol} days</span></div>
    <div class="r"><button class="sm" data-act="statement" data-v="${id}">Statement / Link</button> <button class="sm ghost" data-act="editParty" data-v="${id}">Edit</button></div></div>
  <div class="grid g4" style="margin:12px 0">
    <div class="card kpi"><small>${isC ? 'Total Business' : 'Total Purchases'}</small><b>${inr(l.total)}</b></div>
    <div class="card kpi green"><small>Paid on these bills</small><b>${inr(r ? l.billPaid : l.paid)}</b></div>
    <div class="card kpi ${l.overdue ? 'red' : ''}"><small>Overdue</small><b>${inr(l.overdue)}</b></div>
    ${isC ? `<div class="card kpi"><small>Returns on these bills</small><b>${inr(r ? l.billRet : l.ret)}</b></div>` : `<div class="card kpi"><small>Bills</small><b>${l.bills.length}</b></div>`}
  </div>
  <p style="font-size:18px">${r ? "Still due on the period's bills" : 'Balance ' + (isC ? 'to receive' : 'to pay')}: <b class="${l.balance > 0 ? 'red' : 'green'}">${inr(l.balance)}</b></p>
  ${r ? `<p class="hint">Money received in this period (on any bill): <b>${inr(l.paid)}</b> · Outstanding today, all dates: <b>${inr(l.outstanding)}</b></p>` : ''}
  <div class="scroll"><table><tr><th>Bill</th><th>Date</th><th class="r">Total</th>${isC ? '<th class="r">Returns</th>' : ''}<th class="r">Paid</th><th class="r">Due</th><th></th></tr>
  ${l.bills.slice().reverse().slice(0, billLimit).map(b => `<tr class="${isOver(b) ? 'overdue' : ''}"><td>${b.id}</td><td>${fmtD(b.date)}</td><td class="r">${inr(b.total)}</td>${isC ? `<td class="r">${retCell(b)}</td>` : ''}<td class="r">${inr(paidOf(b))}</td>
    <td class="r">${dueCell(b)}</td><td>${dueOf(b) > 0 ? `<button class="sm" data-act="pay" data-v="${b.id}">Pay</button> ` : tag('Paid', 'green') + ' '}<button class="sm ghost" data-act="invoice" data-v="${b.id}">View</button> ${billBtns(b)}</td></tr>`).join('') || `<tr><td colspan=7 class="mut">${r ? 'No bills in this period' : 'No bills yet'}</td></tr>`}</table></div>
  ${l.bills.length > 0 ? `<p class="hint">Showing ${Math.min(billLimit, l.bills.length)} of ${l.bills.length} bill(s), newest first. ${l.bills.length > billLimit ? '<button class="sm ghost" data-act="moreBills">Show 20 more</button>' : ''} Use the date filter above to narrow down.</p>` : ''}
  ${l.rets.length ? `<h3 style="margin-top:14px">Returns</h3>` + l.rets.slice().reverse().slice(0, 10).map(r => `<div>${r.id} · ${esc(r.item)} ×${r.qty} · ${inr(r.amount)} ${tag(r.status, r.status === 'Pending Pickup' ? 'gold' : 'green')}</div>`).join('') : ''}`;
}

/* ---------- Customers / Suppliers ---------- */
function vParties(type) {
  const arr = db.parties.filter(p => p.type === type), isC = type === 'customer', r = range();
  return periodBar() + `<div class="grid g2" style="margin-top:14px"><div class="card"><h3>${isC ? 'Customers' : 'Suppliers'} (${arr.length})</h3>
    <button data-act="newParty" data-v="${type}">＋ New ${isC ? 'Customer' : 'Supplier'}</button>
    <input style="margin-top:10px" placeholder="Search" value="${esc(filt)}" data-input="filt"><div class="plist" style="margin-top:8px">${partyList(arr, type, r)}</div></div>
    <div class="card" id="detail">${sel[type] ? partyDetail(sel[type], r) : '<p class="mut">Select from the list to see the dashboard.</p>'}</div></div>`;
}
function partyForm(type, p = {}) {
  const isC = type === 'customer';
  const loc = isC ? `<div class="f placebox"><label>City / Town / Village — Andhra Pradesh (type to search; if not listed, just type it)</label>
      <input name="city" autocomplete="off" data-input="place" data-kind="customer" value="${esc(p.city || '')}" placeholder="e.g. Dharmavaram"><div class="sug-box" id="sug"></div></div>
    <div class="f"><label>State</label><input name="state" value="Andhra Pradesh" readonly></div>`
    : `<div class="row"><div class="f"><label>State</label><select name="state">${OTHER_STATES.map(s => `<option ${s === (p.state || 'Telangana') ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    <div class="f placebox"><label>City / Town (type to search or enter any)</label><input name="city" autocomplete="off" data-input="place" data-kind="vendor" value="${esc(p.city || '')}" placeholder="Any city or town"><div class="sug-box" id="sug"></div></div></div>`;
  return `<h3>${p.id ? 'Edit' : 'New'} ${isC ? 'Customer' : 'Supplier'} ${p.id ? '· ' + p.id : ''}</h3><form data-form="${p.id ? 'saveParty' : 'createParty'}" data-id="${p.id || ''}" data-type="${type}">
    <p class="hint">All fields are optional. The ID is generated automatically from the town.</p>
    <div class="f"><label>Name</label><input name="name" value="${esc(p.name || '')}"></div>
    <div class="f"><label>Address description</label><input name="address" value="${esc(p.address || '')}"></div>${loc}
    <div class="row"><div class="f"><label>Phone / WhatsApp</label><input name="phone" inputmode="numeric" value="${esc(p.phone || '')}"></div>
    <div class="f"><label>Email</label><input name="email" type="email" value="${esc(p.email || '')}"></div>
    <div class="f"><label>Overdue tolerance (days)</label><input name="tol" type="number" min="0" value="${p.tol ?? (isC ? 5 : 15)}"></div></div>
    <button>Save</button></form>`;
}

/* ---------- Billing ---------- */
function vBill(kind) {
  const sup = kind === 'vendor', cs = db.parties.filter(p => p.type === kind);
  const items = {}; db.bills.forEach(b => b.items.forEach(i => items[i.code] = i));
  const html = `<div class="card" style="max-width:900px"><h3>${sup ? 'Supplier Bill — goods purchased from a supplier' : 'Customer Bill — goods sold to a customer'}</h3>
   ${cs.length ? '' : `<p class="red">No ${sup ? 'suppliers' : 'customers'} yet — create one first.</p>`}<form data-form="createBill" data-kind="${kind}">
   <div class="row"><div class="f"><label>${sup ? 'Supplier' : 'Customer'}</label><select name="party" required><option value="">— select —</option>
     ${cs.map(p => `<option value="${p.id}" ${sel[kind] === p.id ? 'selected' : ''}>${esc(p.name)} (${p.id}) — ${esc(p.city)}</option>`).join('')}</select></div>
   <div class="f"><label>Bill date</label><input type="date" name="date" value="${today()}"></div></div>
   <datalist id="codes">${Object.values(items).map(i => `<option value="${esc(i.code)}">${esc(i.desc)}</option>`).join('')}</datalist>
   <div class="scroll"><table id="items" ${discAttrs(!sup)}>${itemHead(sup, !sup)}</table></div>
   <p><button type="button" class="ghost sm" data-act="addRow">＋ Add item</button></p>
   <div class="row"><div class="f"><label>${sup ? 'Paid now to supplier (₹)' : 'Paid now (₹)'} — leave 0 if credit</label><input type="number" name="paid" value="0" min="0"></div>
   <div class="f"><label>${sup ? 'Goods received?' : 'Delivery'}</label><select name="delivery"><option value="Pending">${sup ? 'Not received yet' : 'Pending'}</option><option value="Delivered">${sup ? 'Received' : 'Delivered'}</option></select></div>
   <div class="f"><label>${sup ? 'Total' : 'Total before discount'}</label><div style="font-size:${sup ? 26 : 20}px" class="gd" id="grand">₹0</div></div></div>
   ${sup ? '' : `<div class="row"><div class="f"><label>Item discounts</label><div style="font-size:20px" class="red" id="gdisc">- ₹0</div></div>
   <div class="f"><label>Total after discount</label><div style="font-size:26px" class="gd" id="gnet">₹0</div></div></div>
   <p class="hint">${isOwner() ? 'Give a discount on each item: type the Disc % or the Disc ₹ for that line, the other one fills in by itself. Leave empty for no discount.' : 'Only the owner can give a discount (set Level to Owner in Employees).'}</p>`}
   <button>${sup ? 'Save Supplier Bill' : 'Save &amp; Generate Invoice'}</button></form></div>`;
  window.__items = items; setTimeout(addRow, 0); return html;
}
/* item table: Disc % and Disc ₹ columns appear on customer bills (editable only by the owner) */
const discAttrs = (on, ld = 0) => on ? `data-disc="1" data-own="${isOwner() ? 1 : 0}" data-ld="${ld}"` : '';
const itemHead = (sup, disc) => `<tr><th>Item code</th><th>Description</th><th>Qty</th><th>${sup ? 'Purchase price' : 'Price'}</th>${disc ? '<th>Disc %</th><th>Disc ₹</th>' : ''}<th class="r">Amount</th><th></th></tr>`;
const discCells = (dp, own) => `<td><input name="ldp" type="number" min="0" max="100" step="any" placeholder="0" value="${dp ? money(dp) : ''}" data-input="ldp" style="width:70px" ${own ? '' : 'disabled'}></td>
    <td><input name="lda" type="number" min="0" step="any" placeholder="0" data-input="lda" style="width:90px" ${own ? '' : 'disabled'}></td>`;
function itemRow(t, i = {}) {
  if (!t) return; const r = t.insertRow(), disc = t.dataset.disc === '1';
  r.dataset.dp = disc ? Math.min(100, Math.max(0, +i.dp || 0)) : 0;
  r.innerHTML = `<td><input name="code" list="codes" data-input="fill" value="${esc(i.code)}"></td><td><input name="desc" value="${esc(i.desc)}"></td><td><input name="qty" type="number" min="0" step="any" value="${i.qty ?? 1}" data-input="calc" style="width:80px"></td>
    <td><input name="price" type="number" min="0" step="any" value="${i.price ?? 0}" data-input="calc" style="width:110px"></td>${disc ? discCells(+r.dataset.dp, t.dataset.own === '1') : ''}<td class="r amt">₹0</td><td><button type="button" class="sm ghost" data-act="delRow" aria-label="Remove this item" title="Remove this item">✕</button></td>`;
  recalc();
}
const addRow = () => itemRow($('#items'));
/* amount of a row before discount: qty x price on the bill forms, the billed amount (data-g) in the Discount window */
const rowGross = r => r.dataset.g !== undefined ? +r.dataset.g : (+r.querySelector('[name=qty]').value || 0) * (+r.querySelector('[name=price]').value || 0);
/* typing Disc % or Disc ₹ on a row: the % is kept (exactly) on the row, the other box is filled in from it */
function rowDisc(el, k) {
  const r = el.closest('tr'), g = rowGross(r);
  if (k === 'ldp') r.dataset.dp = Math.min(100, Math.max(0, +el.value || 0));
  else { const a = Math.min(g, Math.max(0, +el.value || 0)); if ((+el.value || 0) > g) toast('Discount cannot be more than the line amount ' + inr(g)); r.dataset.dp = g ? a / g * 100 : 0; }
  recalc();
}
function recalc() {
  [['#items', '#grand', '#gdisc', '#gnet'], ['#eitems', '#egrand', '#edisc', '#enet'], ['#ditems', '#dgrand', '#ddisc', '#dnet']].forEach(([t, total, dtot, net]) => {
    const tb = $(t); if (!tb) return;
    let g = 0, d = 0; [...tb.rows].forEach((r, i) => {
      if (!i) return; const a = rowGross(r), dp = +r.dataset.dp || 0, x = money(a * dp / 100), pi = r.querySelector('[name=ldp]'), ai = r.querySelector('[name=lda]');
      if (pi && document.activeElement !== pi) pi.value = dp ? money(dp) : '';
      if (ai && document.activeElement !== ai) ai.value = x ? x : '';
      r.querySelector('.amt').textContent = inr(a - x); g += a; d += x;
    });
    const ld = Math.max(0, Math.min(+tb.dataset.ld || 0, g - d)), set = (s, v) => { const e = $(s); if (e) e.textContent = v; };
    set(total, inr(g)); set(dtot, '- ' + inr(d + ld)); set(net, inr(g - d - ld));
  });
}
/* discount on the new bill: the sum of the item discounts */
const newDisc = items => money(items.reduce((s, i) => s + money(i.qty * i.price * (i.dp || 0) / 100), 0));
const readItems = t => [...document.querySelectorAll(t + ' tr')].slice(1).map(r => ({ code: r.querySelector('[name=code]').value, desc: r.querySelector('[name=desc]').value, qty: +r.querySelector('[name=qty]').value, price: +r.querySelector('[name=price]').value, dp: Math.min(100, Math.max(0, +r.dataset.dp || 0)) })).filter(i => (i.code || i.desc) && i.qty > 0);

/* ---------- Edit / delete a saved bill ---------- */
const billBtns = (b, noDelete, bossEdit) => (!bossEdit || roleNow() === 'Admin' || roleNow() === 'Owner' ? `<button class="sm ghost" data-act="editBill" data-v="${b.id}">Edit</button> ` : '') + (noDelete ? '' : `<button class="sm ghost" data-act="delBill" data-v="${b.id}">Delete</button>`);
const canEditPay = () => roleNow() === 'Admin' || roleNow() === 'Owner';
const billReturns = id => db.returns.filter(r => r.billId === id);
function editBillModal(id) {
  const b = db.bills.find(x => x.id === id), p = P(b.partyId), sup = p.type === 'vendor', rets = billReturns(id);
  modal(`<h3>Edit ${b.id} · ${esc(p.name)}</h3><form data-form="editBill" data-id="${b.id}">
  <div class="row"><div class="f"><label>Bill date</label><input type="date" name="date" value="${b.date}" required></div>
  <div class="f"><label>${sup ? 'Goods received?' : 'Delivery'}</label><select name="delivery"><option value="Pending" ${b.delivery === 'Pending' ? 'selected' : ''}>${sup ? 'Not received yet' : 'Pending'}</option><option value="Delivered" ${b.delivery === 'Delivered' ? 'selected' : ''}>${sup ? 'Received' : 'Delivered'}</option></select></div></div>
  ${rets.length ? `<p class="hint">This bill has returns: ${rets.map(r => esc(`${r.item} ×${r.qty}`)).join(', ')}. For returned items, keep the code, description and price, and at least the returned quantity.</p>` : ''}
  <div class="scroll"><table id="eitems" ${discAttrs(!sup, billDiscOf(b))}>${itemHead(sup, !sup)}</table></div>
  <p><button type="button" class="ghost sm" data-act="addEditRow">＋ Add item</button> &nbsp; ${sup ? 'Total: <b class="gd" id="egrand">₹0</b>' : `Before discount: <b id="egrand">₹0</b> &nbsp; Discount: <b class="red" id="edisc">₹0</b> &nbsp; Total: <b class="gd" id="enet">₹0</b>`}</p>
  ${!sup && billDiscOf(b) > 0 ? `<p class="hint">This older bill has one discount of ${inr(billDiscOf(b))} on the whole bill. Use the Discount button on the invoice to move it to the items.</p>` : ''}
  ${b.pays.length ? '<h3>Payments on this bill</h3><p class="hint">' + (canEditPay() ? 'Correct a wrong amount, or enter 0 to remove that payment.' : 'Only the Owner or Admin can change a recorded payment.') + '</p>' + b.pays.map((x, n) => `<div class="f"><label>Paid on ${fmtD(x.date)}</label><input type="number" name="pay${n}" min="0" step="any" value="${x.amt}" ${canEditPay() ? '' : 'disabled'}></div>`).join('') : ''}
  <button>Save changes</button> <button type="button" class="ghost" data-act="invoice" data-v="${b.id}">Cancel</button></form>`);
  b.items.forEach(i => itemRow($('#eitems'), i)); recalc();
}
function saveBillEdit(d, id) {
  const b = db.bills.find(x => x.id === id), items = readItems('#eitems');
  if (!items.length) return toast('Keep at least one item, or delete the bill');
  if (items.some(i => i.price < 0)) return toast('Price cannot be negative');
  const rets = billReturns(id), keyOf = i => i.code + ' ' + i.desc;
  for (const key of new Set(rets.map(r => r.item))) {
    const done = rets.filter(r => r.item === key).reduce((t, r) => t + r.qty, 0), old = b.items.find(i => keyOf(i) === key), now = items.filter(i => keyOf(i) === key);
    if (now.reduce((t, i) => t + i.qty, 0) < done || (old && now.some(i => i.price !== old.price || (i.dp || 0) !== (old.dp || 0)))) return toast(`${done} of "${key.trim()}" was returned. Keep its name, price and discount, with quantity ${done} or more.`);
  }
  if (rets.length && d.delivery !== 'Delivered' && b.delivery === 'Delivered') return toast('A bill with returns must stay Delivered');
  const pays = b.pays.map((x, n) => ({ date: x.date, amt: canEditPay() ? (+d['pay' + n] || 0) : x.amt }));
  if (pays.some(x => x.amt < 0)) return toast('A payment cannot be negative');
  items.forEach((it, n) => { const o = b.items[n], same = !!(o && keyOf(o) === keyOf(it) && o.done); it.done = d.delivery === 'Delivered' ? true : b.delivery === 'Delivered' ? false : same; it.dq = !it.done ? 0 : same ? Math.min(dqOf(o), it.qty) : it.qty; });
  if (P(b.partyId).type === 'vendor') items.forEach(i => { i.dp = 0; });
  const tmp = { items, disc: b.disc || 0 }; recalcTotal(tmp); const { disc, total } = tmp;
  if (pays.reduce((t, x) => t + x.amt, 0) > total + 0.005) return toast('Payments are more than the new total. Correct the payment amount.');
  Object.assign(b, { date: d.date || b.date, delivery: items.length && items.every(i => i.done) ? 'Delivered' : 'Pending', items, total, disc, pays: pays.filter(x => x.amt > 0) });
  save(); render(); invoiceModal(id); toast(id + ' updated');
}
const deletingBills = new Set();
async function deleteBill(id) {
  const b = db.bills.find(x => x.id === id); if (!b || deletingBills.has(id)) return;
  const rets = billReturns(id);
  if (rets.length) return toast(`${id} has returns (${rets.map(r => r.id).join(', ')}), so it cannot be deleted. Use Edit to correct it.`);
  if (!confirm(`Delete ${id} for ${P(b.partyId)?.name} (${inr(b.total)})?` + (paidOf(b) ? `\nIts recorded payments (${inr(paidOf(b))}) will be deleted too.` : '') + `\n\nThis cannot be undone. A copy already sent on WhatsApp stays with the receiver.`)) return;
  deletingBills.add(id);
  try {
    db.seq[BILL_SEQ] = db.nextBill - 1; await save();
    const { error } = await sb.from('bills').delete().eq('id', id); // items and payments are removed by the database (on delete cascade)
    if (error) return toast('Delete failed: ' + error.message);
    delete snap['bills:' + id]; db.bills = db.bills.filter(x => x.id !== id);
    closeModal(); render(); toast(id + ' deleted');
  } finally { deletingBills.delete(id); }
}
const retCell = b => retOf(b) > 0 ? '− ' + inr(retOf(b)) : '—';
const dueCell = b => inr(dueOf(b)) + (creditOf(b) > 0 ? `<br><small class="mut">Credit ${inr(creditOf(b))}</small>` : '');
/* each bill has exactly one status: goods not delivered yet, or delivered with / without money still due */
const statusOf = b => b.delivery !== 'Delivered' ? 'pending' : dueOf(b) > 0 ? 'unpaid' : 'paid';
const BILL_STATUS = {
  customer: { pending: ['Pending', 'gold'], unpaid: ['Delivered - not paid', 'red'], paid: ['Delivered & paid', 'green'] },
  vendor: { pending: ['Pending', 'gold'], unpaid: ['Received - not paid', 'red'], paid: ['Received & paid', 'green'] }
};
/* All Bills has two sections; each remembers its own filters ('' = everyone) */
let billTab = 'customer';
const billView = { customer: { party: '', status: 'pending' }, vendor: { party: '', status: 'pending' } };
function vBills() {
  const sup = billTab === 'vendor', who = sup ? 'supplier' : 'customer', view = billView[billTab], names = BILL_STATUS[billTab];
  const all = db.bills.filter(b => P(b.partyId)?.type === billTab), mine = all.filter(b => !view.party || b.partyId === view.party);
  const bs = mine.filter(b => statusOf(b) === view.status).reverse();
  const count = k => mine.filter(b => statusOf(b) === k).length;
  const sum = f => bs.reduce((t, b) => t + f(b), 0);
  const ps = db.parties.filter(p => p.type === billTab).sort((a, b) => a.name.localeCompare(b.name));
  const total = k => db.bills.filter(b => P(b.partyId)?.type === k).length;
  const cols = sup ? 8 : 9; // returns are only taken from customers
  return `<div class="billtabs">${[['customer', 'Customer Bills'], ['vendor', 'Supplier Bills']].map(([k, l]) => `<button type="button" class="${k === billTab ? '' : 'ghost'}" aria-pressed="${k === billTab}" data-act="billTab" data-v="${k}">${ic(k === 'customer' ? 'customers' : 'vendors')}${l} (${total(k)})</button>`).join('')}</div>
  <div class="card scroll"><div class="billbar"><label for="billparty">${sup ? 'Supplier' : 'Customer'}</label>
  <select id="billparty" data-input="billParty"><option value="">All ${who}s</option>${ps.map(c => `<option value="${c.id}" ${c.id === view.party ? 'selected' : ''}>${esc(c.name)} (${c.id})</option>`).join('')}</select>
  <span class="mut">${sup ? 'To pay' : 'To collect'} on these bills: <b class="red">${inr(sum(dueOf))}</b></span></div>
  <div class="billtabs stagetabs">${[['pending', sup ? '1. Receiving' : '1. Delivery'], ['unpaid', '2. Payment'], ['paid', '3. Paid']].map(([k, l]) => `<button type="button" class="${k === view.status ? '' : 'ghost'}" aria-pressed="${k === view.status}" data-act="stageTab" data-v="${k}">${l} (${count(k)})</button>`).join('')}</div>
  <table class="bills"><tr><th>Bill</th><th>Date</th><th>${sup ? 'Supplier' : 'Customer'}</th><th class="r">Total</th>${sup ? '' : '<th class="r">Return deducted</th>'}<th class="r">Paid</th><th class="r">Due</th><th>Status</th><th></th></tr>
  ${bs.map(b => { const [label, colour] = names[statusOf(b)]; return `<tr class="${isOver(b) ? 'overdue' : ''}"><td class="nw">${b.id}</td><td class="nw">${fmtD(b.date)}</td><td>${esc(P(b.partyId).name)}</td>
  <td class="r">${inr(b.total)}</td>${sup ? '' : `<td class="r">${retCell(b)}</td>`}<td class="r">${inr(paidOf(b))}</td><td class="r">${dueCell(b)}</td><td>${tag(label, colour)}${statusOf(b) === 'pending' && b.items.some(i => i.done) ? `<br><small class="mut">${b.items.filter(i => i.done).length} of ${b.items.length} items delivered</small>` : ''}</td>
  <td class="acts">${dueOf(b) > 0 && b.delivery === 'Delivered' ? `<button class="sm" data-act="pay" data-v="${b.id}">Pay</button> ` : ''}<button class="sm ghost" data-act="invoice" data-v="${b.id}">View</button> ${billBtns(b, view.status !== 'paid', view.status === 'unpaid')}
  ${b.delivery === 'Pending' ? `<button class="sm ghost" data-act="deliver" data-v="${b.id}">${sup ? 'Received ✓' : 'Delivered ✓'}</button>` : ''}</td></tr>`; }).join('') || `<tr><td colspan=${cols} class="mut">${'Nothing here: no ' + who + ' bills in "' + ({ pending: sup ? 'Receiving' : 'Delivery', unpaid: 'Payment', paid: 'Paid' })[view.status] + '"' + (view.party ? ' for this ' + who : '')}</td></tr>`}</table></div>`;
}
/* ---------- Documents: print layout, PDF, WhatsApp share ---------- */
const rs = n => 'Rs. ' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
function inWords(n) {
  n = Math.round(n); if (!n) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = x => x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : '');
  const three = x => (x > 99 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  let out = ''; const cr = Math.floor(n / 1e7); n %= 1e7; const lk = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) out += three(cr) + ' Crore '; if (lk) out += two(lk) + ' Lakh '; if (th) out += two(th) + ' Thousand '; if (n) out += three(n);
  return out.trim();
}
function printDoc(html) { $('#printarea').innerHTML = html; setTimeout(() => window.print(), 50); }
const docHead = (title, right = '') => `<div class="pd-hd"><div class="pd-brand"><div class="pd-shop">${SHOP.name}</div><div class="pd-tag">Plywood &amp; Interior Materials</div>${SHOP.owner ? `<div class="pd-ph">Ph: ${esc(SHOP.owner)}</div>` : ''}</div><div class="pd-r"><b class="pd-title">${title}</b>${right}</div></div>`;
const partyBlock = (p, label = 'Billed to') => `<div class="pd-party"><small>${label}</small><b>${esc(p.name)}</b> (${p.id})<br>${esc(p.address)} ${esc(p.city)}, ${esc(p.state)}<br>Phone: ${esc(p.phone || '-')}</div>`;
const repBlock = label => { const m = me(); return m ? `<div class="pd-party pd-rep"><small>${label}</small><b>${esc(m.name)}</b>${m.title ? '<br>' + esc(m.title) : ''}${m.phone ? '<br>Ph: ' + esc(m.phone) : ''}</div>` : ''; };
/* signature of the person who prints or sends the document */
const signBlock = custLabel => { const m = me(); return `<div class="pd-sign"><div class="pd-cust"><div class="pd-img"></div><div class="pd-line"></div><small>${custLabel}</small></div>
  <div class="pd-own"><small class="pd-for">For ${SHOP.name}</small><div class="pd-img">${m && m.sig ? `<img src="${m.sig}" alt="Signature">` : ''}</div><div class="pd-line"></div><b>${esc(m ? m.name : 'Authorised signatory')}</b>${m && m.title ? '<br><small>' + esc(m.title) + '</small>' : ''}${m && m.phone ? '<br><small>Ph: ' + esc(m.phone) + '</small>' : ''}</div></div>`; };
const docFoot = '<div class="pd-foot">Thank you for your business &nbsp;·&nbsp; This is a computer generated document</div>';

/* Disc column on invoices: "5% (₹120)" for a discounted line, "-" otherwise */
const discCell = (i, f) => i.dp > 0 ? `${money(i.dp)}% (${f(lineDisc(i))})` : '-';
/* totals block: amount before discount, the item discounts, any old whole-bill discount, then the total */
const discRows = (b, f) => discOf(b) > 0 ? [['Amount before discount', f(grossOf(b))], ...(itemDiscOf(b) > 0 ? [['Less: item discounts', '- ' + f(itemDiscOf(b))]] : []),
  ...(billDiscOf(b) > 0 ? [[`Less: bill discount (${money(billDiscOf(b) / grossOf(b) * 100)}%)`, '- ' + f(billDiscOf(b))]] : [])] : [];
function invoiceDoc(b) {
  const p = P(b.partyId), sup = p.type === 'vendor', dc = anyItemDisc(b), row = (l, v, c = '') => `<div class="${c}"><span>${l}</span><b>${v}</b></div>`;
  return `<div class="pdoc">${docHead(sup ? 'PURCHASE BILL' : 'TAX INVOICE', `<div>Bill No: <b>${b.id}</b></div><div>Date: ${fmtD(b.date)}</div>`)}<div class="pd-body">
  <div class="pd-info">${partyBlock(p, sup ? 'Supplier' : 'Billed to')}${repBlock(sup ? 'Prepared by' : 'Sales representative')}</div>
  <table class="pd-t"><thead><tr><th>#</th><th>Item code</th><th>Description</th><th class="r">Ordered</th><th class="r">${sup ? 'Received' : 'Delivered'}</th><th class="r">Rate</th>${dc ? '<th class="r">Disc</th>' : ''}<th class="r">Amount</th></tr></thead><tbody>
  ${b.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.code)}</td><td>${esc(i.desc)}</td><td class="r">${i.qty}</td><td class="r ${dqOf(i) < i.qty ? 'short' : ''}">${dqOf(i)}</td><td class="r">${inr(i.price)}</td>${dc ? `<td class="r">${discCell(i, inr)}</td>` : ''}<td class="r">${inr(lineNet(i))}</td></tr>`).join('')}</tbody></table>
  <div class="pd-bottom"><div class="pd-words"><small>Amount in words</small><b>${inWords(b.total)} Rupees Only</b></div>
  <div class="pd-tots">${discRows(b, inr).map(([l, v]) => row(l, v)).join('')}${row('Total', inr(b.total))}${retOf(b) > 0 ? row('Less: returns', inr(retOf(b))) : ''}${row('Paid', inr(paidOf(b)))}${creditOf(b) > 0 ? row('Credit to adjust', inr(creditOf(b))) : ''}${row('Balance due', inr(dueOf(b)), 'pd-big')}</div></div>
  <p class="pd-note">Payment due within ${p.tol} days of bill date. Goods once sold will be taken back only as per return policy.</p>
  ${signBlock(sup ? 'Supplier signature' : 'Customer signature')}</div>${docFoot}</div>`;
}
/* the statement can cover all dates, one month, or any date range; earlier activity is rolled into an opening balance */
let stPeriod = { from: '', to: '' };
function statementData(id) {
  const p = P(id), l = ledger(id), { from, to } = stPeriod;
  const ev = [...l.bills.map(b => ({ d: b.date, o: 0, t: 'Bill ' + b.id + ' · Ordered ' + qtyTotals(b).ord + ' · ' + (p.type === 'vendor' ? 'Received ' : 'Delivered ') + qtyTotals(b).got, a: b.total, c: 0 })), ...l.bills.flatMap(b => b.pays.map(x => ({ d: x.date, o: 1, t: 'Payment for ' + b.id, a: 0, c: x.amt }))),
    ...l.rets.map(r => ({ d: r.date, o: 2, t: 'Return ' + r.id + ' - ' + r.item + ' · ' + (r.status === 'Picked' ? (r.reqQty !== r.qty ? 'Asked ' + r.reqQty + ' · ' : '') + 'Picked ' + r.qty : 'Qty ' + r.qty + ' (pickup pending)'), a: 0, c: r.amount }))].sort((x, y) => x.d.localeCompare(y.d) || x.o - y.o);
  const before = from ? ev.filter(e => e.d < from) : [], inside = ev.filter(e => (!from || e.d >= from) && (!to || e.d <= to));
  const open = money(before.reduce((t, e) => t + e.a - e.c, 0));
  let bal = open; const rows = inside.map(e => { bal += e.a - e.c; return [fmtD(e.d), e.t, e.a || '', e.c || '', money(bal)]; });
  if (from) rows.unshift([fmtD(from), 'Opening balance (earlier bills, payments and returns)', '', '', open]);
  const tot = { sales: inside.reduce((t, e) => t + e.a, 0), paid: inside.filter(e => e.o === 1).reduce((t, e) => t + e.c, 0), ret: inside.filter(e => e.o === 2).reduce((t, e) => t + e.c, 0), open, close: money(bal) };
  const label = from || to ? (from ? fmtD(from) : 'the beginning') + ' to ' + (to ? fmtD(to) : fmtD(today())) : '';
  return { p, l, rows, tot, label, head: ['Date', 'Details', p.type === 'vendor' ? 'Purchase' : 'Sale (+)', 'Paid / Return (-)', 'Balance'] };
}
function statementDoc(id) {
  const { p, l, rows, head, tot, label } = statementData(id), m = v => v === '' ? '' : inr(v), sup = p.type === 'vendor';
  return `<div class="pdoc">${docHead('ACCOUNT STATEMENT', `<div>As on: <b>${fmtD(today())}</b></div>${label ? `<div>Period: <b>${label}</b></div>` : ''}`)}<div class="pd-body">
  <div class="pd-info">${partyBlock(p, sup ? 'Supplier' : 'Customer')}${repBlock('Prepared by')}</div>
  <div class="pd-cards"><div><small>${sup ? 'Total purchases' : 'Total sales'}</small><b>${inr(tot.sales)}</b></div><div><small>Paid</small><b>${inr(tot.paid)}</b></div><div><small>Returns</small><b>${inr(tot.ret)}</b></div><div class="pd-bal"><small>Balance ${sup ? 'payable' : 'due'}</small><b>${inr(tot.close)}</b></div></div>
  <table class="pd-t"><thead><tr>${head.map((h, i) => `<th class="${i > 1 ? 'r' : ''}">${h}</th>`).join('')}</tr></thead><tbody>
  ${rows.map(r => `<tr><td class="nw">${r[0]}</td><td>${esc(r[1])}</td><td class="r">${m(r[2])}</td><td class="r">${m(r[3])}</td><td class="r"><b>${inr(r[4])}</b></td></tr>`).join('') || '<tr><td colspan="5">No transactions</td></tr>'}</tbody></table>
  ${dueNow(l) > 0 ? `<p class="pd-alert"><b>Overdue amount: ${inr(dueNow(l))}</b> - kindly arrange payment at the earliest.</p>` : ''}
  ${signBlock(sup ? 'Supplier acknowledgement' : 'Customer acknowledgement')}</div>${docFoot}</div>`;
}
function reportDoc(r) {
  const cell = (v, t) => t === 'm' ? inr(v) : esc(v ?? '');
  return `<div class="pdoc">${docHead(r.title.toUpperCase(), `<div>Generated: ${fmtD(today())}</div>`)}<div class="pd-body"><p class="pd-note">${esc(r.sub)}</p>
  <table class="pd-t"><thead><tr>${r.head.map((h, i) => `<th class="${r.types[i] !== 't' ? 'r' : ''}">${h}</th>`).join('')}</tr></thead><tbody>
  ${r.rows.map(row => `<tr>${row.map((v, i) => `<td class="${r.types[i] !== 't' ? 'r' : ''}">${cell(v, r.types[i])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${r.head.length}">No records for the selected filters</td></tr>`}</tbody>
  ${r.foot ? `<tfoot><tr>${r.foot.map((v, i) => `<td class="${r.types[i] !== 't' ? 'r' : ''}">${v === '' ? '' : cell(v, r.types[i])}</td>`).join('')}</tr></tfoot>` : ''}</table></div>${docFoot}</div>`;
}

/* PDF files (jsPDF) */
const NAVY = [19, 35, 63], GOLD = [242, 163, 58], CREAM = [250, 245, 234];
function pdfBase(title, lines, rightLines = []) {
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFillColor(...NAVY); doc.rect(0, 0, 595, 86, 'F'); doc.setFillColor(...GOLD); doc.rect(0, 86, 595, 4, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.setTextColor(255, 255, 255); doc.text(SHOP.name, 40, 42);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(232, 200, 140); doc.text('Plywood & Interior Materials' + (SHOP.owner ? '  |  Ph: ' + SHOP.owner : ''), 40, 60);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(...GOLD); doc.text(title, 555, 36, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(255, 255, 255); rightLines.forEach((t, i) => doc.text(t, 555, 52 + i * 12, { align: 'right' }));
  const h = lines.length * 14 + 14;
  doc.setFillColor(...CREAM); doc.rect(40, 106, 515, h, 'F'); doc.setFillColor(...GOLD); doc.rect(40, 106, 4, h, 'F');
  doc.setFontSize(10); doc.setTextColor(30, 36, 56); lines.forEach((t, i) => { doc.setFont('helvetica', i === 0 ? 'bold' : 'normal'); doc.text(t, 54, 124 + i * 14); });
  return { doc, y: 106 + h + 8 };
}
function pdfTable(doc, y, head, rows, foot, rightCols) {
  doc.autoTable({ startY: y + 4, head: [head], body: rows, foot: foot ? [foot] : undefined, theme: 'grid', styles: { fontSize: 9, cellPadding: 5, lineColor: [232, 222, 200], textColor: [30, 36, 56] },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255] }, footStyles: { fillColor: [253, 238, 208], textColor: 0, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [252, 249, 242] },
    columnStyles: Object.fromEntries(rightCols.map(i => [i, { halign: 'right' }])), margin: { left: 40, right: 40, bottom: 50 } });
  return doc.lastAutoTable.finalY;
}
/* page footer + page numbers on every page */
function pdfFoot(doc) {
  const n = doc.getNumberOfPages() || 1;
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setDrawColor(...GOLD); doc.setLineWidth(1); doc.line(40, 812, 555, 812);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120, 120, 120); doc.text(SHOP.name + '  |  computer generated document', 40, 826); doc.text('Page ' + i + ' of ' + n, 555, 826, { align: 'right' });
  }
  return doc;
}
/* signature block: the signed-in person's name, designation and signature picture */
function pdfSign(doc, y, custLabel) {
  if (y > 650) { doc.addPage(); y = 50; }
  const m = me(); y += 44;
  doc.setDrawColor(150, 150, 150); doc.setLineWidth(0.6); doc.line(40, y + 54, 200, y + 54);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 100, 100); doc.text(custLabel, 40, y + 66);
  doc.text('For ' + SHOP.name, 555, y - 4, { align: 'right' });
  if (m && m.sig) { try { doc.addImage(m.sig, 'PNG', 405, y, 150, 50); } catch (e) { console.warn('signature not added', e); } }
  doc.line(395, y + 54, 555, y + 54);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(m ? m.name : 'Authorised signatory', 555, y + 68, { align: 'right' });
  const sub = [m && m.title, m && m.phone ? 'Ph: ' + m.phone : ''].filter(Boolean).join('   |   ');
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 100, 100); if (sub) doc.text(sub, 555, y + 80, { align: 'right' });
  return y + 86;
}
function invoicePdf(b) {
  const p = P(b.partyId), sup = p.type === 'vendor', m = me();
  const { doc, y } = pdfBase(sup ? 'PURCHASE BILL' : 'TAX INVOICE', [(sup ? 'Supplier: ' : 'Billed to: ') + p.name + ' (' + p.id + ')', `${p.address} ${p.city}, ${p.state}`, 'Phone: ' + (p.phone || '-')],
    ['Bill No: ' + b.id, 'Date: ' + fmtD(b.date), ...(m ? [(sup ? 'Prepared by: ' : 'Sales rep: ') + m.name] : [])]);
  const dc = anyItemDisc(b);
  let e = pdfTable(doc, y, ['#', 'Code', 'Description', 'Ordered', P(b.partyId).type === 'vendor' ? 'Received' : 'Delivered', 'Rate', ...(dc ? ['Disc'] : []), 'Amount'],
    b.items.map((i, n) => [n + 1, i.code, i.desc, i.qty, dqOf(i), rs(i.price), ...(dc ? [discCell(i, rs)] : []), rs(lineNet(i))]), null, dc ? [3, 4, 5, 6, 7] : [3, 4, 5, 6]);
  if (e > 640) { doc.addPage(); e = 40; }
  const rows = [...discRows(b, rs), ['Total', rs(b.total)]]; if (retOf(b) > 0) rows.push(['Less: returns', rs(retOf(b))]); rows.push(['Paid', rs(paidOf(b))]); if (creditOf(b) > 0) rows.push(['Credit to adjust', rs(creditOf(b))]);
  let ty = e + 22; doc.setFontSize(10);
  rows.forEach(([l, v]) => { doc.setFont('helvetica', 'normal'); doc.setTextColor(70, 70, 70); doc.text(l, 360, ty); doc.text(v, 555, ty, { align: 'right' }); doc.setDrawColor(226, 216, 194); doc.setLineWidth(0.5); doc.line(350, ty + 6, 555, ty + 6); ty += 19; });
  doc.setFillColor(...NAVY); doc.rect(350, ty - 5, 205, 28, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(255, 255, 255); doc.text('Balance due', 360, ty + 13); doc.setTextColor(...GOLD); doc.text(rs(dueOf(b)), 548, ty + 13, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120, 120, 120); doc.text('Amount in words', 40, e + 22);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(inWords(b.total) + ' Rupees Only', 40, e + 36, { maxWidth: 290 });
  ty += 46; doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 100, 100); doc.text(`Payment due within ${p.tol} days of bill date. Goods once sold will be taken back only as per return policy.`, 40, ty);
  pdfSign(doc, ty, sup ? 'Supplier signature' : 'Customer signature');
  return pdfFoot(doc);
}
function statementPdf(id) {
  const { p, l, rows, head, tot, label } = statementData(id), sup = p.type === 'vendor', m = me();
  const { doc, y } = pdfBase('ACCOUNT STATEMENT', [(sup ? 'Supplier: ' : 'Customer: ') + p.name + ' (' + p.id + ')', `${p.address} ${p.city}, ${p.state}`, 'Phone: ' + (p.phone || '-')], ['As on ' + fmtD(today()), ...(label ? ['Period: ' + label] : []), ...(m ? ['Prepared by: ' + m.name] : [])]);
  const e = pdfTable(doc, y, ['Total ' + (sup ? 'purchases' : 'sales'), 'Paid', 'Returns', 'Balance ' + (sup ? 'payable' : 'due')], [[rs(tot.sales), rs(tot.paid), rs(tot.ret), rs(tot.close)]], null, [0, 1, 2, 3]);
  const e2 = pdfTable(doc, e + 8, head, rows.map(r => [r[0], r[1], r[2] === '' ? '' : rs(r[2]), r[3] === '' ? '' : rs(r[3]), rs(r[4])]), null, [2, 3, 4]);
  let ly = e2 + 26; if (ly > 700) { doc.addPage(); ly = 50; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(`Total balance ${sup ? 'payable' : 'due'}: ${rs(tot.close)}`, 40, ly);
  if (dueNow(l) > 0) { doc.setTextColor(200, 30, 40); doc.setFontSize(10); doc.text(`Overdue amount: ${rs(dueNow(l))} - kindly arrange payment at the earliest.`, 40, ly + 18); }
  pdfSign(doc, ly + 20, sup ? 'Supplier acknowledgement' : 'Customer acknowledgement');
  return pdfFoot(doc);
}
function reportPdf(r) {
  const { doc, y } = pdfBase(r.title, [r.sub, 'Generated ' + fmtD(today())]);
  const m = (v, t) => t === 'm' ? rs(v) : (v ?? '');
  pdfTable(doc, y, r.head, r.rows.map(row => row.map((v, i) => m(v, r.types[i]))), r.foot ? r.foot.map((v, i) => v === '' ? '' : m(v, r.types[i])) : null, r.types.map((t, i) => t !== 't' ? i : -1).filter(i => i >= 0));
  return pdfFoot(doc);
}
async function sharePdf(doc, name, text, phone) {
  const file = new File([doc.output('blob')], name, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  doc.save(name); window.open(waLink(phone, text), '_blank'); toast('PDF downloaded - attach it in the WhatsApp chat that opened');
}

/* Automatic WhatsApp (server function -> WhatsApp Business Cloud API) with fallback to manual share */
const phone10 = p => { const d = String(p.phone || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? d : ''; };
/* sends through the server function; returns '' on success, otherwise the reason it was not sent */
let testFrom = ''; // set when the server reports it used Meta's test number
async function apiSend(doc, filename, text, party, kind) {
  if (!sender()) return NO_SENDER;
  const digits = phone10(party);
  if (!digits) return 'No valid mobile number saved for ' + party.name;
  try {
    const { data, error } = await sb.functions.invoke('send-whatsapp', { body: { from: '91' + SHOP.owner, phoneNumberId: sender()?.pnid || '', to: '91' + digits, name: party.name, text, filename, pdf: doc.output('datauristring').split(',')[1] } });
    if (error) return error.message || 'Function not available';
    if (!data?.ok) return data?.error || 'Unknown error';
    testFrom = data.test || '';
    sb.from('message_log').insert({ party_id: party.id, kind, body: text.slice(0, 500), channel: 'whatsapp' }).then(() => {});
    return '';
  } catch (e) { return e.message || String(e); }
}
const invoiceText = b => { const p = P(b.partyId), tail = `${discOf(b) > 0 ? `Discount: ${inr(discOf(b))}, ` : ''}Total: ${inr(b.total)}, ${retOf(b) > 0 ? `Returns: ${inr(retOf(b))}, ` : ''}Paid: ${inr(paidOf(b))}, ${p.type === 'vendor' ? 'Balance payable' : 'Balance'}: ${inr(dueOf(b))}.`;
  return p.type === 'vendor' ? `Dear ${p.name}, ${SHOP.name} has recorded purchase bill ${b.id} dated ${fmtD(b.date)}. ${tail}` : `Dear ${p.name}, thank you for your order with ${SHOP.name}. Your invoice ${b.id} dated ${fmtD(b.date)} is attached. ${tail}`; };
/* amount to ask for: overdue bills, never more than the balance left after returns */
const dueNow = l => Math.max(0, Math.min(l.overdue, l.balance));
function statementText(id) {
  const p = P(id), l = ledger(id);
  if (p.type === 'vendor') return `Dear ${p.name}, this is ${SHOP.name}. Our records show ${inr(l.balance)} payable to you. We will arrange payment as per terms. Please find the account statement attached.`;
  if (dueNow(l) > 0) return `Dear ${p.name}, greetings from ${SHOP.name}. This is a gentle reminder that ${inr(dueNow(l))} is overdue (total balance due ${inr(l.balance)}). Kindly arrange payment at your earliest convenience. Your complete transaction history is attached.\nThank you for your valued association.`;
  if (l.balance <= 0) return `Dear ${p.name}, thank you for your business with ${SHOP.name}. ${l.balance < 0 ? 'Your account has a credit of ' + inr(-l.balance) + '.' : 'No amount is due.'} Your complete transaction history is attached.`;
  return `Dear ${p.name}, thank you for your business with ${SHOP.name}. Your current balance due is ${inr(l.balance)}. Your complete transaction history is attached.`;
}
/* one click sends: no confirm box, nothing opens by itself. A second click while sending is ignored. */
const inFlight = new Set();
let manualJob = null;
/* shows the result under the open invoice / statement; opens it first if the click came from a list or the chat */
function waStatus(filename, cls, text, manual) {
  const route = filename.startsWith('Driver-route-');
  let el = $(route ? '#routestatus' : '#modal #wastatus');
  if (!route && (!el || el.dataset.file !== filename || $('#modal').classList.contains('hidden')) && cls === 'bad') {
    const id = filename.replace(/\.pdf$/, '');
    if (id.startsWith('Statement-')) statementModal(id.slice(10)); else invoiceModal(id);
    el = $('#modal #wastatus');
  }
  if (!el || el.dataset.file !== filename) return toast(text);
  el.className = 'wastatus ' + cls; el.textContent = text;
  if (manual) el.insertAdjacentHTML('beforeend', '<br><button class="sm" data-act="manualSend">Send manually instead</button>');
}
async function sendWhatsApp(doc, filename, text, party, kind) {
  const key = party.id + '|' + filename;
  if (inFlight.has(key)) return toast('Already sending to ' + party.name);
  inFlight.add(key);
  waStatus(filename, '', 'Sending to ' + party.name + ' on WhatsApp...');
  const err = await apiSend(doc, filename, text, party, kind);
  inFlight.delete(key);
  if (!err) { if (kind !== 'invoice') sentToday[party.id] = today(); return waStatus(filename, 'ok', testFrom ? `✓ TEST MODE: WhatsApp accepted the PDF for ${party.name} (${phone10(party)}) from Meta's test number +${testFrom}. If it does not arrive, send "Hi" from that phone to the test number and try again.` : `✓ Sent to ${party.name} (${phone10(party)}) on WhatsApp`); }
  console.warn('WhatsApp auto-send failed:', err);
  manualJob = { doc, filename, text, phone: party.phone };
  waStatus(filename, 'bad', `NOT sent: ${err}`, !!phone10(party));
}
function invoiceModal(id) {
  const b = db.bills.find(x => x.id === id), p = P(b.partyId);
  const msg = invoiceText(b);
  modal('<div class="scroll">' + invoiceDoc(b) + `</div><p style="margin-top:12px"><button data-act="printInv" data-v="${id}">${ic('print')}Print</button> <button class="ghost" data-act="pdfInv" data-v="${id}">${ic('download')}Download PDF</button>
   <button class="wa" data-act="shareInv" data-v="${id}">Send on WhatsApp (PDF)</button> <button class="ghost" data-act="waText" data-v="inv:${id}">WhatsApp text (free)</button> ${can('bill') ? billBtns(b) : ''}${p.type !== 'vendor' ? ` <button class="sm" data-act="discBill" data-v="${id}">Discount</button>` : ''}</p><div id="wastatus" data-file="${id}.pdf"></div><div class="msg">${esc(msg)}</div>
   <p class="hint">Nothing is sent until you click. "Send on WhatsApp" sends the PDF from ${fromText()} to the customer or supplier. If it cannot be sent, the reason is shown here.</p>`);
}
function discountModal(id) {
  if (!isOwner()) { const m = me(); return toast(m ? `Only the owner can give a discount. You are signed in as ${m.name} (${m.level}). In Employees, set Sign-in access to Owner or Admin and enter your login ID.` : 'Only the owner can give a discount. Add your profile in Employees with Level Owner.'); }
  const b = db.bills.find(x => x.id === id), g = grossOf(b), old = billDiscOf(b);
  /* an older bill with one discount on the whole bill: start every item at that same %, so the total does not change unless edited */
  const oldPct = old > 0 && g > 0 ? old / g * 100 : 0;
  modal(`<h3>Discount · ${b.id}</h3><p>Give a discount on each item. Type the Disc % or the Disc ₹ for a line, the other one fills in by itself. Leave empty for no discount on that item.</p>
  ${old > 0 ? `<p class="hint">This bill had one discount of ${inr(old)} on the whole bill. It is shown below as ${money(oldPct)}% on every item; change any item and save.</p>` : ''}
  <form data-form="saveDisc" data-id="${id}"><div class="scroll"><table id="ditems" data-disc="1" data-own="1"><tr><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th><th>Disc %</th><th>Disc ₹</th><th class="r">After discount</th></tr>
  ${b.items.map((i, n) => `<tr data-g="${lineAmt(i)}" data-dp="${oldPct || i.dp || 0}"><td>${esc(i.code)} ${esc(i.desc)}</td><td class="r">${effQ(i)}</td><td class="r">${inr(i.price)}</td><td class="r">${inr(lineAmt(i))}</td>${discCells(oldPct || i.dp || 0, true)}<td class="r amt">₹0</td></tr>`).join('')}</table></div>
  <p>Before discount: <b id="dgrand">₹0</b> &nbsp; Discount: <b class="red" id="ddisc">₹0</b> &nbsp; Total after discount: <b class="gd" id="dnet">₹0</b></p>
  <button>Save discount</button> <button type="button" class="ghost" data-act="invoice" data-v="${id}">Cancel</button></form>`);
  recalc();
}
function saveDisc(d, id) {
  if (!isOwner()) return toast('Only the owner can give a discount');
  const b = db.bills.find(x => x.id === id), dps = [...document.querySelectorAll('#ditems tr')].slice(1).map(r => Math.min(100, Math.max(0, +r.dataset.dp || 0)));
  const shown = billDiscOf(b) > 0 && grossOf(b) > 0 ? billDiscOf(b) / grossOf(b) * 100 : null, keyOf = i => i.code + ' ' + i.desc, rets = billReturns(id);
  const locked = b.items.find((i, n) => rets.some(r => r.item === keyOf(i)) && Math.abs((dps[n] || 0) - (shown ?? (i.dp || 0))) > 1e-9);
  if (locked) return toast(`"${keyOf(locked).trim()}" was already returned, so its discount cannot be changed.`);
  const tmp = { items: b.items.map((i, n) => ({ ...i, dp: dps[n] || 0 })), disc: 0 }; recalcTotal(tmp);
  if (paidOf(b) + retOf(b) > tmp.total + 0.005) return toast(`Already paid/returned ${inr(paidOf(b) + retOf(b))}. These discounts would leave the bill at ${inr(tmp.total)}, below that. Use smaller discounts.`);
  b.items.forEach((i, n) => { i.dp = dps[n] || 0; }); b.disc = 0; recalcTotal(b);
  save(); render(); invoiceModal(id); toast(discOf(b) > 0 ? 'Discount saved' : 'Discount removed');
}
function payModal(id) {
  if (!can('pay')) return toast('Only an Accountant, Owner or Admin can record payments');
  const b = db.bills.find(x => x.id === id);
  modal(`<h3>Record payment · ${b.id}</h3><p>Due: <b class="red">${inr(dueOf(b))}</b></p><form data-form="pay" data-id="${id}"><div class="row"><div class="f"><label>Amount</label><input type="number" name="amt" value="${dueOf(b)}" max="${dueOf(b)}" min="1"></div>
  <div class="f"><label>Date</label><input type="date" name="date" value="${today()}"></div></div><button>Mark Paid</button></form>`);
}
function statementModal(id) {
  const { p, l, rows, head, label } = statementData(id), od = l.bills.filter(isOver), link = `${location.href.split('#')[0]}#statement/${id}`;
  const msg = statementText(id), mths = [...new Set([...l.bills.map(b => b.date), ...l.bills.flatMap(b => b.pays.map(x => x.date)), ...l.rets.map(x => x.date)].map(d => d.slice(0, 7)))].sort().reverse();
  const cur = stPeriod.from && stPeriod.from.slice(0, 7) === (stPeriod.to || '').slice(0, 7) && stPeriod.from.endsWith('-01') ? stPeriod.from.slice(0, 7) : '';
  modal(`<p style="margin:0 0 10px"><button data-act="printSt" data-v="${id}">${ic('print')}Print</button> <button class="ghost" data-act="pdfSt" data-v="${id}">${ic('download')}Download PDF</button> <button class="wa" data-act="shareSt" data-v="${id}">Send on WhatsApp (PDF)</button> <button class="ghost" data-act="waText" data-v="st:${id}">WhatsApp text (free)</button></p><div id="wastatus" data-file="Statement-${id}.pdf"></div>
  <div class="stfilter"><span class="mut">Statement for:</span> <button type="button" class="sm ${stPeriod.from || stPeriod.to ? 'ghost' : ''}" data-act="stAll" data-v="${id}">All dates</button>
  <select data-input="stMonth" data-v="${id}"><option value="">Month wise</option>${mths.map(m => `<option value="${m}" ${m === cur ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select>
  <label>From</label><input type="date" id="stfrom" value="${stPeriod.from}"> <label>To</label><input type="date" id="stto" value="${stPeriod.to}"> <button type="button" class="sm" data-act="stApply" data-v="${id}">Apply</button></div>
  <div class="scroll">${statementDoc(id)}</div>
  <h3 style="margin-top:14px">WhatsApp message (${p.type === 'vendor' ? 'payment update' : od.length ? 'overdue reminder' : 'statement'})</h3><div class="msg">${esc(msg)}</div>
  <p class="hint">"Send on WhatsApp" sends this statement${label ? ' for ' + label : ''} as a PDF straight away from ${fromText()}. If it cannot be sent, the reason is shown at the top.</p>`);
}
/* ---------- Returns ---------- */
/* returnable lines for a customer: only DELIVERED bills; remaining = billed qty - already returned */
let retCache = [];
function returnLines(pid, bid) {
  retCache = [];
  db.bills.filter(b => b.partyId === pid && b.id === bid).forEach(b => b.items.filter(i => i.done && dqOf(i) > 0).forEach(i => {
    const key = i.code + ' ' + i.desc;
    const done = db.returns.filter(r => r.billId === b.id && r.item === key).reduce((t, r) => t + r.qty, 0);
    retCache.push({ b: b.id, date: b.date, key, qty: dqOf(i), done, rem: Math.max(dqOf(i) - done, 0), price: i.price * (1 - (i.dp || 0) / 100) });
  }));
  return retCache;
}
const retBills = pid => db.bills.filter(b => b.partyId === pid && b.items.some(i => i.done));
function retTable(pid, bid) {
  if (!pid) return '<p class="mut">Select a customer, then the invoice the goods came from.</p>';
  if (!bid) return retBills(pid).length ? '<p class="mut">Now select the invoice. Its items will appear here for you to choose what is returned.</p>' : '<p class="mut">No delivered invoices for this customer yet. Items can be returned only after delivery.</p>';
  const lines = returnLines(pid, bid), pend = db.bills.filter(b => b.partyId === pid && b.delivery !== 'Delivered').length;
  const rows = lines.map((l, n) => l.rem > 0 ? `<tr><td>${esc(l.key)}</td><td class="r">${l.qty}</td><td class="r">${l.done}</td><td class="r"><b>${l.rem}</b></td>
    <td class="r">${inr(l.price)}</td><td><input type="number" class="rq" data-input="retQty" data-i="${n}" min="0" max="${l.rem}" step="any" value="0" style="width:90px"></td><td class="r" id="rc${n}">₹0</td></tr>` : '').join('');
  return (rows ? `<div class="scroll"><table><tr><th>Item</th><th class="r">Delivered</th><th class="r">Returned</th><th class="r">Can return</th><th class="r">Price</th><th>Return qty</th><th class="r">Credit</th></tr>${rows}</table></div>
    <p style="font-size:18px">Total credit: <b class="gd" id="retTotal">₹0</b> <span class="hint">· You cannot return more than the delivered quantity.</span></p><button>Save return(s) &amp; deduct from balance</button>`
    : '<p class="mut">Everything on this invoice has already been returned.</p>')
    + (pend ? `<p class="hint">${pend} bill(s) for this customer are not marked Delivered yet; items can be returned only after delivery.</p>` : '');
}
let retSel = '', retBill = ''; // customer chosen on the Returns page; filters both the item list and the register
/* status filter for the register; a delayed return is also still pending pickup */
const RET_STATUS = [['all', 'All', () => true], ['pending', 'Pending Pickup', r => r.status === 'Pending Pickup'], ['delayed', 'Delayed', r => retDelayed(r)], ['picked', 'Picked', r => r.status === 'Picked']];
let retStatus = 'all';
function retRegister(pid) {
  const mine = db.returns.filter(r => (!pid || r.partyId === pid) && (!retBill || r.billId === retBill)), chosen = RET_STATUS.find(x => x[0] === retStatus);
  const list = mine.filter(chosen[2]).reverse();
  return `<h3>Return register — ${pid ? esc(P(pid)?.name) : 'all customers'}${retBill ? ' · ' + retBill : ''} (${list.length})</h3>
   <div class="rtabs" style="margin-bottom:10px"><span class="mut">Status:</span>${RET_STATUS.map(([k, l, f]) => `<button type="button" class="sm ${k === retStatus ? '' : 'ghost'}" aria-pressed="${k === retStatus}" data-act="retStatus" data-v="${k}">${l} (${mine.filter(f).length})</button>`).join('')}</div><table><tr><th>ID</th><th>Customer</th><th>Invoice</th><th>Item</th><th class="r">Credit</th><th>Status</th><th></th></tr>
   ${list.map(r => `<tr class="${retDelayed(r) ? 'overdue' : ''}"><td>${r.id}<br><small class="mut">${fmtD(r.date)}</small></td><td>${esc(P(r.partyId)?.name)}<br><small class="mut">${esc(P(r.partyId)?.city)}</small></td>
   <td>${r.billId || '—'}</td><td>${esc(r.item)} ×${r.qty}${r.status === 'Picked' && r.reqQty !== r.qty ? `<br><small class="mut">asked ${r.reqQty}, picked ${r.qty}</small>` : ''}</td><td class="r">${inr(r.amount)}</td><td>${tag(r.status, r.status === 'Pending Pickup' ? (retDelayed(r) ? 'red' : 'gold') : 'green')}${retDelayed(r) ? '<br>' + tag('DELAYED', 'red') : ''}</td>
   <td>${r.status === 'Pending Pickup' ? `<button class="sm" data-act="picked" data-v="${r.id}">Picked ✓</button>` : ''}</td></tr>`).join('') || `<tr><td colspan=7 class="mut">${retStatus !== 'all' ? 'No ' + chosen[1].toLowerCase() + ' returns' : pid ? 'No returns for this customer' : 'No returns'}${pid && retStatus !== 'all' ? ' for this customer' : ''}</td></tr>`}</table>`;
}
const retBillOpts = pid => '<option value="">' + (pid ? '— select invoice —' : '— select customer first —') + '</option>' + (pid ? retBills(pid).map(b => `<option value="${b.id}" ${b.id === retBill ? 'selected' : ''}>${b.id} · ${fmtD(b.date)} · ${inr(b.total)}</option>`).join('') : '');
function vReturns() {
  const cs = db.parties.filter(p => p.type === 'customer');
  if (roleNow() === 'Driver') return `<div class="grid"><div class="card scroll" id="retRegister">${retRegister('')}</div></div>`;
  return `<div class="grid"><div class="card"><h3>Record material returned by customer (add several items at once)</h3><form data-form="createReturn">
   <div class="f" style="max-width:420px"><label>Customer</label><select name="party" data-input="retParty" required><option value="">— select —</option>${cs.map(c => `<option value="${c.id}" ${c.id === retSel ? 'selected' : ''}>${esc(c.name)} (${c.id})</option>`).join('')}</select></div>
   <div class="f" style="max-width:420px"><label>Invoice</label><select name="bill" id="retbill" data-input="retBill" required>${retBillOpts(retSel)}</select></div>
   <div id="retLines">${retTable(retSel, retBill)}</div></form></div>
   <div class="card scroll" id="retRegister">${retRegister(retSel)}</div></div>`;
}

/* ---------- Driver route ---------- */
let routeDriver = '';
const drivers = () => [...db.employees, ...db.admins.filter(a => a.level === 'Driver').map(a => ({ id: a.id, name: a.name, role: 'Driver', phone: a.phone }))].filter(e => e.role === 'Driver');
/* the chosen driver; if there is only one driver, that one */
const chosenDriver = () => drivers().find(e => String(e.id) === routeDriver) || (drivers().length === 1 ? drivers()[0] : null);
function routeStops() {
  const stops = {};
  const add = (city, o) => (stops[city] = stops[city] || []).push(o);
  db.bills.filter(b => b.delivery === 'Pending' && P(b.partyId)?.type === 'customer').forEach(b => { const left = b.items.map((i, n) => ({ n, i })).filter(x => !x.i.done); if (left.length) add(P(b.partyId).city || 'Unknown', { k: 'Deliver', id: b.id, p: P(b.partyId), rows: left.map(x => ({ n: x.n, text: x.i.desc, qty: x.i.qty })), items: left.map(x => x.i.qty + ' × ' + x.i.desc), t: `Bill ${b.id} (${left.map(x => x.i.qty + '×' + x.i.desc).join(', ')})` }); });
  db.returns.filter(r => r.status === 'Pending Pickup' && P(r.partyId)).forEach(r => add(P(r.partyId).city || 'Unknown', { k: 'Pick up return', id: r.id, p: P(r.partyId), item: r.item, qty: r.qty, items: [`${r.qty} × ${r.item}`], t: `${r.item} ×${r.qty}`, late: retDelayed(r) }));
  return { stops, cities: Object.keys(stops).sort() };
}
function routePdf(driver) {
  const { stops, cities } = routeStops(), clean = t => String(t ?? '').replace(/×/g, 'x');
  const { doc, y } = pdfBase('DRIVER ROUTE LIST', [`Date: ${fmtD(today())}`, driver ? `Driver: ${driver.name}` : 'Driver: -']);
  pdfTable(doc, y, ['Town', 'Task', 'Customer', 'Phone', 'Address', 'Details'], cities.flatMap(c => stops[c].map(s => [c, s.k, s.p.name, s.p.phone || '-', s.p.address || '-', clean(s.t) + (s.late ? ' (DELAYED)' : '')])), null, []);
  return pdfFoot(doc);
}
const routeFile = d => `Driver-route-${today()}-${d.id}.pdf`;
function sendRoute() {
  const d = chosenDriver();
  if (!d) return toast('Choose a driver first');
  if (!phone10(d)) return toast(`No valid mobile number saved for ${d.name}. Add the driver again in Employees with a 10-digit number.`);
  const { stops, cities } = routeStops(), n = cities.reduce((t, c) => t + stops[c].length, 0);
  if (!n) return toast('No pending deliveries or pickups to send');
  const text = `Dear ${d.name}, your ${SHOP.name} route list for ${fmtD(today())} is attached: ${n} stop(s) in ${cities.join(', ')}.`;
  return sendWhatsApp(routePdf(d), routeFile(d), text, { id: 'DRV-' + d.id, name: d.name, phone: d.phone }, 'route');
}
function townHtml(c, list) {
  const by = {}; list.forEach(s => (by[s.p.id] = by[s.p.id] || { p: s.p, del: [], ret: [] })[s.k === 'Deliver' ? 'del' : 'ret'].push(s));
  return `<div class="townbox"><div class="townname">${ic('route')}${esc(c)}</div>${Object.values(by).map(g => {
    const p = g.p, ph = String(p.phone || '').replace(/\D/g, ''), map = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([p.address, p.city].filter(Boolean).join(', '));
    return `<div class="stop"><div class="stophead"><div><div class="stopname">${esc(p.name)}</div><div class="stopaddr">${esc(p.address || '')}${p.address && p.city ? ', ' : ''}${esc(p.city || '')}</div></div>
    <div class="stoplinks">${ph ? `<a class="stoplink" href="tel:${ph}">Call</a>` : ''}<a class="stoplink" href="${map}" target="_blank" rel="noopener">Map</a></div></div>
    ${g.del.map(s => { const b = db.bills.find(x => x.id === s.id), tot = b.items.length, got = b.items.filter(i => i.done).length;
      return `<div class="inv"><div class="invhead"><b>Invoice ${esc(s.id)}</b><span class="mut">${got ? got + ' of ' + tot + ' delivered' : tot + ' item' + (tot > 1 ? 's' : '')}</span></div>
      ${s.rows.map(x => `<div class="irow"><span class="itxt">${esc(x.text)}<small class="ordq">Ordered: <b>${x.qty}</b></small></span><span class="dqbox"><label>Delivered</label><input type="number" class="dq" value="${x.qty}" min="0" max="${x.qty}" step="any" inputmode="decimal"></span><button type="button" class="dbtn" data-act="itemDone" data-v="${esc(s.id)}:${x.n}">Delivered</button></div>`).join('')}</div>`; }).join('')}
    ${g.ret.map(s => `<div class="inv take"><div class="invhead"><b>Take back</b><span class="mut">${esc(s.id)}${s.late ? ' · late' : ''}</span></div>
      <div class="irow"><span class="itxt">${esc(s.item)}<small class="ordq">To pick up: <b>${s.qty}</b></small></span><span class="dqbox"><label>Picked up</label><input type="number" class="pq dq" value="${s.qty}" min="0" max="${s.qty}" step="any" inputmode="decimal"></span><button type="button" class="dbtn pick" data-act="retDone" data-v="${esc(s.id)}">Picked up</button></div></div>`).join('')}</div>`; }).join('')}</div>`;
}
function vRoute() {
  const { stops, cities } = routeStops(), list = drivers(), d = chosenDriver(), all = cities.flatMap(c => stops[c]);
  const text = `🚚 ${SHOP.name} – Driver list ${fmtD(today())}\n` + cities.map(c => `\n📍 ${c}\n` + stops[c].map(s => ` • ${s.k}: ${s.p.name} ${s.p.phone} – ${s.t}`).join('\n')).join('');
  const nItems = all.filter(s => s.k === 'Deliver').reduce((t, s) => t + s.rows.length, 0);
  return `<div class="card"><div class="routetop"><h3>${roleNow() === 'Driver' ? 'My work today' : "Today's route"}</h3><span class="rchip">${nItems} item${nItems === 1 ? '' : 's'} to deliver</span><span class="rchip pick">${all.filter(s => s.k !== 'Deliver').length} to pick up</span></div>
  ${cities.map(c => townHtml(c, stops[c])).join('') || '<p class="mut" style="font-size:18px">All done. No work left.</p>'}
  ${roleNow() === 'Driver' ? '' : `<h3>Send to driver</h3>
  ${list.length ? `<div class="f" style="max-width:420px"><label>Driver</label><select data-input="driver"><option value="">— select driver —</option>${list.map(e => `<option value="${e.id}" ${d && d.id === e.id ? 'selected' : ''}>${esc(e.name)} — ${esc(e.phone || 'no number')}</option>`).join('')}</select></div>`
    : '<p class="red">No drivers yet. Add an employee with the role Driver and a mobile number.</p><p><button class="sm" data-act="go" data-v="staff">Open Employees</button></p>'}
  <div class="msg">${esc(text)}</div>
  ${cities.length ? `<p><button class="wa" data-act="sendRoute">Send on WhatsApp (PDF)</button> <button class="ghost" data-act="pdfRoute">${ic('download')}Download PDF</button></p><div id="routestatus" data-file="${d ? routeFile(d) : ''}"></div>
  <p class="hint">The driver receives the route list as a PDF from ${fromText()}. Nothing is sent until you click.</p>` : ''}`}</div>`;
}

/* ---------- Due reminders ---------- */
/* Customers / Suppliers; for customers: past the tolerance days in customer master, or every bill with money due */
let dueTab = 'customer', dueMode = 'tolerance', bulkBusy = false;
const sentToday = {};
const dueDate = b => addDays(b.date, P(b.partyId).tol);
/* one row for every bill that still has money due (part payments and returns already taken off), oldest due date first */
const dueBills = type => db.bills.filter(b => P(b.partyId)?.type === type && dueOf(b) > 0).sort((a, b) => dueDate(a).localeCompare(dueDate(b)) || a.id.localeCompare(b.id));
const dueRows = () => dueTab === 'customer' && dueMode === 'tolerance' ? dueBills('customer').filter(isOver) : dueBills(dueTab);
/* who "Send to all" writes to: each customer on the list once, and only if money is still owed after all credits */
const dueList = () => [...new Set(dueRows().map(b => b.partyId))].map(id => ({ p: P(id), l: ledger(id) })).filter(x => (dueMode === 'tolerance' ? dueNow(x.l) : x.l.balance) > 0);
const sendStatement = id => sendWhatsApp(statementPdf(id), 'Statement-' + id + '.pdf', statementText(id), P(id), 'statement');
function vDues() {
  const sup = dueTab === 'vendor', rows = dueRows(), cust = dueBills('customer'), sum = L => L.reduce((t, b) => t + dueOf(b), 0);
  const L = sup ? [] : dueList(), parties = new Set(rows.map(b => b.partyId)).size, cols = sup ? 10 : 11;
  const btn = (act, k, on, label, big) => `<button type="button" class="${big ? '' : 'sm '}${on ? '' : 'ghost'}" aria-pressed="${on}" data-act="${act}" data-v="${k}">${label}</button>`;
  return `<div class="billtabs">${[['customer', 'Customers'], ['vendor', 'Suppliers']].map(([k, l]) => btn('dueTab', k, k === dueTab, `${ic(k === 'customer' ? 'customers' : 'vendors')}${l} (${dueBills(k).length})`, true)).join('')}</div>
  <div class="card">${sup ? '<h3>Supplier bills still to be paid</h3>' : `<div class="rtabs">${btn('dueMode', 'tolerance', dueMode === 'tolerance', `Tolerance Reminder (${cust.filter(isOver).length})`)}${btn('dueMode', 'all', dueMode === 'all', `All Dues (${cust.length})`)}</div>`}
  <p>${rows.length} bill(s) · ${parties} ${sup ? 'supplier' : 'customer'}(s) · ${sup ? 'To pay' : 'Due on these bills'} <b class="red">${inr(sum(rows))}</b></p>
  <p class="hint">${sup ? 'Every supplier bill with money still to pay, including part-paid bills. "Due by" uses the tolerance days saved for the supplier.'
    : dueMode === 'tolerance' ? 'Only bills that have crossed the tolerance days saved in the customer master.' : 'Every customer bill with money due, including part-paid bills and bills still inside the tolerance days.'}${sup ? '' : ' Reminders send one PDF per customer with the complete transaction history.'}</p>
  ${L.length ? `<button class="wa" data-act="remindAll">Send to all ${L.length} customer(s) on WhatsApp</button>` : ''}<div id="bulkstatus"></div></div>
  <div class="card scroll" style="margin-top:14px"><table class="bills"><tr><th>Bill</th><th>Bill date</th><th>${sup ? 'Supplier' : 'Customer'}</th><th class="r">Total</th>${sup ? '' : '<th class="r">Returns</th>'}<th class="r">Paid</th><th class="r">Due</th><th>Due by</th><th class="r">Days late</th><th>Status</th><th></th></tr>
  ${rows.map(b => { const p = P(b.partyId), net = ledger(p.id).balance, [label, colour] = BILL_STATUS[dueTab][statusOf(b)]; return `<tr class="${isOver(b) ? 'overdue' : ''}"><td class="nw">${b.id}</td><td class="nw">${fmtD(b.date)}</td>
  <td><b>${esc(p.name)}</b><br><small class="mut">${p.id}${sup ? '' : ' · ' + (phone10(p) || 'No number')}</small>${!sup && net < dueOf(b) ? `<br><small class="mut">Net balance after credits: ${inr(net)}</small>` : ''}</td>
  <td class="r">${inr(b.total)}</td>${sup ? '' : `<td class="r">${retCell(b)}</td>`}<td class="r">${inr(paidOf(b))}${paidOf(b) > 0 ? '<br><small class="mut">Part paid</small>' : ''}</td><td class="r"><b>${inr(dueOf(b))}</b></td>
  <td class="nw">${fmtD(dueDate(b))}<br><small class="mut">${p.tol} day tolerance</small></td><td class="r">${isOver(b) ? overDays(b) : '-'}</td><td>${tag(label, colour)}</td>
  <td class="acts"><button class="sm" data-act="pay" data-v="${b.id}">Pay</button> ${sup ? `<button class="sm ghost" data-act="invoice" data-v="${b.id}">View</button>` : `<button class="sm ghost" data-act="waText" data-v="st:${p.id}">WhatsApp text</button> <button class="sm ghost" data-act="shareSt" data-v="${p.id}">Send PDF</button> <button class="sm ghost" data-act="statement" data-v="${p.id}">Statement</button>`}${!sup && sentToday[p.id] === today() ? ' ' + tag('Sent today', 'green') : ''}</td></tr>`; }).join('') || `<tr><td colspan=${cols} class="mut">${!sup && dueMode === 'tolerance' ? 'No bill has crossed its tolerance days. See All Dues for every unpaid bill.' : 'No dues'}</td></tr>`}</table></div>`;
}
async function remindAll() {
  if (bulkBusy) return toast('Reminders are already being sent');
  if (!sender()) return toast(NO_SENDER);
  if (dueTab !== 'customer') return toast('Open the Customers section to send reminders');
  const L = dueList().filter(x => phone10(x.p) && sentToday[x.p.id] !== today());
  if (!L.length) return toast('Nobody left to send to (no mobile number, or already sent today)');
  if (!confirm(`Send statement PDF with due amount to ${L.length} customer(s) on WhatsApp from ${SHOP.owner}?\n\n` + L.map(x => `${x.p.name} - ${phone10(x.p)}`).join('\n'))) return;
  bulkBusy = true; let ok = 0; const failed = [];
  const show = t => { const el = $('#bulkstatus'); if (el) { el.className = 'wastatus'; el.textContent = t; } };
  for (const [n, x] of L.entries()) {
    show(`Sending ${n + 1} of ${L.length}: ${x.p.name}...`);
    const err = await apiSend(statementPdf(x.p.id), 'Statement-' + x.p.id + '.pdf', statementText(x.p.id), x.p, 'reminder');
    if (err) failed.push(`${x.p.name}: ${err}`); else { ok++; sentToday[x.p.id] = today(); }
    if (err && !ok && failed.length >= 2) break; // sending is clearly not working: stop early
  }
  bulkBusy = false; if (page === 'dues') render();
  const left = L.length - ok - failed.length;
  show(`Sent ${ok} of ${L.length}.` + (failed.length ? ' Not sent — ' + failed.join('; ') : '') + (left ? `. Stopped; ${left} not tried.` : ''));
}

/* ---------- Admin profiles ---------- */
/* roles: Admin and Owner see everything (only Admin creates logins); Accountant = payments; Driver = deliveries and returns; Staff 1/2 = booking and tracking, no payments. Helper = no sign-in. */
const ROLES = ['Admin', 'Owner', 'Accountant', 'Driver', 'Staff1', 'Staff2'], LEVELS = ROLES;
const ROLE_LABEL = { Admin: 'Admin', Owner: 'Owner', Accountant: 'Accountant', Driver: 'Driver', Staff1: 'Staff 1', Staff2: 'Staff 2' };
const DESIG = { Admin: 'Admin', Owner: 'Owner', Accountant: 'Accountant', Driver: 'Driver', Staff1: 'Sales Staff', Staff2: 'Sales Staff' };
const ROLE_INFO = { '': 'Is only listed in your records. No sign-in.', Admin: 'everything, and the only role that creates logins.', Owner: 'everything except creating logins.', Accountant: 'payment screens only (Due Reminders, All Bills, Customers, Suppliers, Reports).',
  Driver: 'only Driver Route and Returns: marks items delivered or picked up.', Staff1: 'books customer and supplier bills, tracks deliveries and returns. No payment screens.', Staff2: 'same as Staff 1.' };
async function removeStaffRow(id) {
  await saving;
  const { error } = await sb.from('employees').delete().eq('id', id);
  if (error) { toast('Delete failed: ' + error.message); return false; }
  delete snap['employees:' + id]; return true;
}
function renderOwner() {
  const a = sender(), el = $('#ownerbox'), bot = $('#botfrom');
  if (el) el.textContent = a ? `${a.name} (${ROLE_LABEL[a.level] || a.level})` : 'WhatsApp number';
  if ($('#ownerphone')) $('#ownerphone').textContent = SHOP.owner || 'Not set';
  if (bot) bot.textContent = 'WhatsApp number: ' + (SHOP.owner || 'Not set');
}
/* ---------- Employees: one list for everybody; the role decides what each person can open ---------- */
let personEdit = null;
const people = () => [...db.admins.map(a => ({ ...a, job: ROLE_LABEL[a.level] || a.level, admin: true })), ...db.employees.map(x => ({ id: x.id, name: x.name, phone: x.phone, job: x.role, admin: false, level: '' }))];
function savePerson(d, id) {
  const name = d.name.trim(), level = ROLES.includes(d.level) ? d.level : '', title = DESIG[level] || '';
  const a0 = db.admins.find(x => x.id == id), e0 = db.employees.find(x => x.id == id), pid = (a0 || e0 || {}).id || Date.now();
  if (!name) return toast('Enter the name');
  if (!isAdmin() && (level === 'Admin' || (a0 && a0.level === 'Admin'))) return toast('Only an Admin can give or change Admin access');
  if (!level) {
    if (a0 && a0.sender) return toast('This person is the WhatsApp sender. Choose another sender first, or keep a sign-in role.');
    if (d.sender) return toast('To use this number for WhatsApp, choose a sign-in role (anything except Helper)');
    const row = { id: pid, name, role: (e0 && e0.role) || 'Helper', phone: (d.phone || '').trim() };
    if (a0) db.admins = db.admins.filter(x => x !== a0);
    if (e0) Object.assign(e0, row); else db.employees.push(row);
    personEdit = null; save(); render(); return toast('Saved');
  }
  const email = loginId(d.email), sigImg = d.sig || '', digits = (d.phone || '').replace(/\D/g, ''), phone = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits, pnid = (d.pnid || '').trim();
  if (!/^[6-9]\d{9}$/.test(phone)) return toast('Enter a valid 10-digit mobile number (needed for sign-in roles)');
  if (pnid && !/^\d{5,25}$/.test(pnid)) return toast('Phone number ID must contain digits only (it is not the mobile number or the token)');
  if (db.admins.some(a => a.phone === phone && a.id != id)) return toast('Another person with a sign-in role already uses this number');
  if (email && !okLogin(email)) return toast('Login ID: 3 to 30 letters, numbers, dot, dash or underscore (like staff1), or a full email');
  if (email && db.admins.some(a => (a.email || '').toLowerCase() === email && a.id != id)) return toast('Another person already uses this login ID');
  if (a0 && a0.phone !== phone && pnid && pnid === a0.pnid) return toast('You changed the mobile number. Enter its new Phone number ID, or leave that box empty.');
  const makeSender = !!d.sender || !db.admins.some(x => x.sender && x !== a0);
  let a = a0; if (!a) { a = { id: pid }; db.admins.push(a); }
  if (e0) db.employees = db.employees.filter(x => x !== e0);
  Object.assign(a, { name, phone, level, pnid, email, title, sig: sigImg });
  if (makeSender) db.admins.forEach(x => x.sender = x === a); else a.sender = false;
  personEdit = null; save(); render(); toast('Saved');
}
function vPeople() {
  const a0 = db.admins.find(a => a.id === personEdit), e0 = a0 ? null : db.employees.find(x => x.id === personEdit), e = a0 || e0 || {}, lvl = a0 ? a0.level : '';
  const rows = people();
  return `<div class="grid g2"><div class="card"><h3>${e.id ? 'Edit employee' : 'Add employee'}</h3><form data-form="savePerson" data-id="${e.id || ''}">
  <div class="f"><label>Name</label><input name="name" value="${esc(e.name)}" required></div>
  <div class="row"><div class="f"><label>Mobile number</label><input name="phone" inputmode="numeric" value="${esc(e.phone)}" placeholder="10-digit number"></div>
  <div class="f"><label>Role &amp; sign-in access</label><select name="level" data-input="lvl"><option value="">Helper / worker (no sign-in)</option>${ROLES.filter(r => r !== 'Admin' || isAdmin()).map(l => `<option value="${l}" ${lvl === l ? 'selected' : ''}>${ROLE_LABEL[l]}</option>`).join('')}</select></div></div>
  <p class="hint" id="roleinfo">${ROLE_INFO[lvl] || ROLE_INFO['']}</p>
  <div id="signsec" style="${lvl ? '' : 'display:none'}">
  <div class="f"><label>Login ID</label><input value="${esc(showId(a0 && a0.email) || 'Created for this person in User Logins')}" disabled><input type="hidden" name="email" value="${esc(showId(a0 && a0.email))}"></div>
  <div class="f"><label>Signature: draw or type it on screen, or upload a photo of it on white paper</label><p style="margin:0 0 8px"><button type="button" class="sm" data-act="sigPad">✍ Draw or type signature</button></p><input type="file" accept="image/*" data-input="sigfile"><input type="hidden" name="sig" value="${esc(a0 && a0.sig)}">
  <div class="sigprev" id="sigprev">${a0 && a0.sig ? `<img src="${a0.sig}" alt="Signature">` : '<span class="mut">No signature added</span>'}</div><button type="button" class="sm ghost" data-act="sigClear">Remove signature</button></div>
  <div class="f"><label>Background clean-up (move left if grey paper still shows, right if the signature looks faint)</label><input type="range" min="0.80" max="0.95" step="0.01" value="0.88" data-input="sigstr"></div>
  <div class="f"><label>WhatsApp Phone number ID (optional, from Meta — for automatic sending)</label><input name="pnid" inputmode="numeric" value="${esc(a0 && a0.pnid)}"></div>
  <label class="chk"><input type="checkbox" name="sender" ${(a0 && a0.sender) || (!a0 && !db.admins.length) ? 'checked' : ''}> Use this number for WhatsApp, chatbot and invoices</label></div>
  <button>${e.id ? 'Save changes' : 'Add employee'}</button> ${e.id ? '<button type="button" class="ghost" data-act="cancelPerson">Cancel</button>' : ''}</form></div>
  <div class="card"><h3>Employees (${rows.length})</h3><p>Current WhatsApp number: <b>${SHOP.owner || 'Not set'}</b>${sender() ? ' — ' + esc(sender().name) : ' (give someone a sign-in role and tick "Use this number for WhatsApp")'}</p>
  <div class="scroll"><table><tr><th>Name</th><th>Mobile</th><th>Sign-in</th><th></th></tr>
  ${rows.map(p => `<tr><td><b>${esc(p.name)}</b>${p.sender ? '<br>' + tag('WhatsApp sender', 'green') : ''}<br><small class="mut">${esc(p.job || '')}</small></td><td>${esc(p.phone)}</td><td>${p.admin ? tag(ROLE_LABEL[p.level] || p.level, 'gold') + '<br><small class="mut">' + (p.email ? esc(showId(p.email)) : 'No login ID') + '</small>' + (p.sig ? `<br><img class="sigth" src="${p.sig}" alt="Signature">` : '') : '<small class="mut">No sign-in</small>'}</td>
  <td class="acts">${p.admin && !p.sender ? `<button class="sm" data-act="useSender" data-v="${p.id}">Use for WhatsApp</button> ` : ''}<button class="sm ghost" data-act="editPerson" data-v="${p.id}">Edit</button> <button class="sm ghost" data-act="delPerson" data-v="${p.id}" aria-label="Delete">✕</button></td></tr>`).join('') || '<tr><td colspan=4 class="mut">No employees yet</td></tr>'}</table></div>
  <p class="hint">What each role can open: ${ROLES.map(r => `<b>${ROLE_LABEL[r]}</b> — ${ROLE_INFO[r]}`).join(' ')}</p>
  <p class="hint">Their name, role and signature print on every invoice and statement they print, download or send. Automatic WhatsApp sending works only for a number registered with the WhatsApp Business Cloud API in your Meta account.</p></div></div>`;
}
const vNone = () => `<div class="card"><h3>No access yet</h3><p>Your login (${esc(authEmail)}) is not linked to an employee profile, or its role has no screens. Ask the Admin to add you in Employees with this login ID and a role.</p></div>`;

/* ---------- signature picture ---------- */
/* A photo of a signature on paper becomes a clean digital signature: the paper (and any shadow or grey tint) is removed,
   only the pen strokes are kept in dark ink, the picture is cropped tight to the strokes and saved as a transparent PNG. */
let sigPrep = null;
function sigLoad(file) {
  return new Promise((ok, no) => {
    if (!/^image\//.test(file.type)) return no(new Error('Choose a picture file'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('Could not read this picture')); };
    img.onload = () => { URL.revokeObjectURL(url); try { ok(sigAnalyse(img)); } catch (e) { no(e); } };
    img.src = url;
  });
}
/* works out, for every pixel, how dark it is compared with the paper around it (0 = paper, 1 = ink) */
function sigAnalyse(img) {
  const k = Math.min(1, 1000 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), px = d.data, n = w * h, ratio = new Float32Array(n);
  let see = false; for (let i = 3; i < px.length; i += 4) if (px[i] < 200) { see = true; break; }
  if (see) { for (let i = 0; i < n; i++) ratio[i] = 1 - px[i * 4 + 3] / 255; }            // already transparent: keep its own shape
  else {
    const lum = new Float32Array(n); for (let i = 0; i < n; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
    const B = Math.max(8, Math.round(Math.max(w, h) / 40)), bw = Math.ceil(w / B), bh = Math.ceil(h / B); let bg = new Float32Array(bw * bh);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {          // paper brightness of each block = its light end
      const v = []; for (let y = by * B; y < Math.min(h, by * B + B); y++) for (let x = bx * B; x < Math.min(w, bx * B + B); x++) v.push(lum[y * w + x]);
      v.sort((a, b) => a - b); bg[by * bw + bx] = v[Math.floor(v.length * 0.85)] || 255;
    }
    for (let pass = 0; pass < 2; pass++) { const nb = new Float32Array(bg.length);  // smooth the blocks
      for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) { let s = 0, m = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = by + dy, xx = bx + dx; if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) { s += bg[yy * bw + xx]; m++; } } nb[by * bw + bx] = s / m; }
      bg = nb; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1, Math.max(0, x / B - 0.5)), fy = Math.min(bh - 1, Math.max(0, y / B - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      const b = (bg[y0 * bw + x0] * (1 - tx) + bg[y0 * bw + x1] * tx) * (1 - ty) + (bg[y1 * bw + x0] * (1 - tx) + bg[y1 * bw + x1] * tx) * ty;
      ratio[y * w + x] = Math.min(1, lum[y * w + x] / Math.max(b, 40));
    }
  }
  return { w, h, c, ratio };
}
/* strength: how dark a mark must be, compared with the paper, to count as ink (lower = removes more) */
function sigRender(p, thr = 0.88) {
  const { w, h, c, ratio } = p, lo = thr - 0.30, alpha = new Uint8ClampedArray(w * h), rows = new Uint32Array(h), cols = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = ratio[y * w + x], a = r >= thr ? 0 : r <= lo ? 1 : (thr - r) / (thr - lo);
    alpha[y * w + x] = Math.round(a * 255); if (a > 0.5) { rows[y]++; cols[x]++; }
  }
  const first = (arr, min) => arr.findIndex(v => v >= min), last = (arr, min) => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i] >= min) return i; return -1; };
  const y0 = first(rows, 2), y1 = last(rows, 2), x0 = first(cols, 2), x1 = last(cols, 2);
  if (y0 < 0 || x0 < 0 || y1 - y0 < 3 || x1 - x0 < 3) throw new Error('No signature found. Use a clear photo of a dark pen on white paper, or move the clean-up slider.');
  const t = document.createElement('canvas'); t.width = w; t.height = h; const tg = t.getContext('2d'), id = tg.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { id.data[i * 4] = 16; id.data[i * 4 + 1] = 26; id.data[i * 4 + 2] = 84; id.data[i * 4 + 3] = alpha[i]; }   // one clean dark-blue ink colour
  tg.putImageData(id, 0, 0);
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03), sx = Math.max(0, x0 - pad), sy = Math.max(0, y0 - pad), sw = Math.min(w, x1 + pad) - sx, sh = Math.min(h, y1 + pad) - sy;
  const W = 600, H = 200, o = document.createElement('canvas'); o.width = W; o.height = H; const og = o.getContext('2d'); og.imageSmoothingQuality = 'high';
  const k = Math.min(W / sw, H / sh) * 0.96, dw = sw * k, dh = sh * k; og.drawImage(t, sx, sy, sw, sh, (W - dw) / 2, (H - dh) / 2, dw, dh);
  return o.toDataURL('image/png');
}
const sigFromFile = async (file, thr) => sigRender(await sigLoad(file), thr);
const sigShow = (form, s) => { form.elements.sig.value = s; $('#sigprev').innerHTML = `<img src="${s}" alt="Signature">`; };
/* ---------- electronic signature: draw it with mouse / finger / pen, or type your name in a handwriting style ---------- */
const SIG_FONTS = ['Dancing Script', 'Great Vibes', 'Caveat', 'Allura'], SIG_INK = '#101a54';
let sigInk = false, sigTabNow = 'draw';
function sigPadModal() {
  const f = $('[data-form=savePerson]'), nm = f ? f.elements.name.value.trim() : ''; sigInk = false; sigTabNow = 'draw';
  modal(`<h3>Create your electronic signature</h3>
  <div class="rtabs" style="margin-bottom:10px"><button type="button" class="sm" id="sigtab-draw" data-act="sigTab" data-v="draw">Draw</button> <button type="button" class="sm ghost" id="sigtab-type" data-act="sigTab" data-v="type">Type</button></div>
  <div id="sigdraw"><p class="hint" style="margin-top:0">Sign inside the box with your mouse, finger or pen.</p><canvas id="sigcv" width="1200" height="400"></canvas><p><button type="button" class="sm ghost" data-act="sigPadClear">Clear</button></p></div>
  <div id="sigtype" style="display:none"><div class="f"><label>Your name</label><input id="sigtxt" value="${esc(nm)}" data-input="sigtxt" autocomplete="off"></div>
  ${SIG_FONTS.map((n, i) => `<label class="sigopt"><input type="radio" name="sigfont" value="${i}" ${i === 0 ? 'checked' : ''}><span class="sigtxt" style="font-family:'${n}',cursive">${esc(nm || 'Your name')}</span></label>`).join('')}</div>
  <p><button type="button" data-act="sigUse">Use this signature</button> <button type="button" class="ghost" data-act="closeModal">Cancel</button></p>`);
  SIG_FONTS.forEach(n => { try { document.fonts.load(`40px "${n}"`); } catch (_) {} });
  const cv = $('#sigcv'), g = cv.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = SIG_INK; g.fillStyle = SIG_INK; g.lineWidth = 9;
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  let down = false, last = null, prevMid = null;
  cv.onpointerdown = e => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (_) {} down = true; sigInk = true; last = pos(e); prevMid = last; g.beginPath(); g.arc(last[0], last[1], 4.5, 0, 7); g.fill(); };
  cv.onpointermove = e => { if (!down) return; const p = pos(e), mid = [(last[0] + p[0]) / 2, (last[1] + p[1]) / 2]; g.beginPath(); g.moveTo(prevMid[0], prevMid[1]); g.quadraticCurveTo(last[0], last[1], mid[0], mid[1]); g.stroke(); last = p; prevMid = mid; };
  cv.onpointerup = cv.onpointercancel = () => { down = false; };
}
async function sigFromCanvas(cv) {
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  return sigRender(await sigLoad(new File([blob], 'sig.png', { type: 'image/png' })), 0.88);
}
async function sigUse() {
  try {
    let cv;
    if (sigTabNow === 'draw') { if (!sigInk) return toast('Sign inside the box first'); cv = $('#sigcv'); }
    else {
      const txt = $('#sigtxt').value.trim(); if (!txt) return toast('Type your name first');
      const fam = SIG_FONTS[+(document.querySelector('[name=sigfont]:checked') || { value: 0 }).value]; cv = document.createElement('canvas'); cv.width = 1200; cv.height = 400; const g = cv.getContext('2d');
      try { await document.fonts.load(`160px "${fam}"`, txt); } catch (_) {}
      let size = 190; g.font = `${size}px "${fam}", cursive`; while (g.measureText(txt).width > 1100 && size > 40) { size -= 6; g.font = `${size}px "${fam}", cursive`; }
      g.fillStyle = SIG_INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 600, 200);
    }
    const url = await sigFromCanvas(cv), f = $('[data-form=savePerson]'); if (f) sigShow(f, url); sigPrep = null; closeModal(); toast('Signature ready. Press Save changes');
  } catch (e) { toast(e.message); }
}
document.addEventListener('change', async e => {
  if (e.target.dataset.input !== 'sigfile') return;
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 12e6) { e.target.value = ''; return toast('Picture is too big. Choose one under 12 MB'); }
  try { sigPrep = await sigLoad(f); const form = e.target.closest('form'), sl = form.querySelector('[data-input=sigstr]'); if (sl) sl.value = 0.88; sigShow(form, sigRender(sigPrep, 0.88)); toast('Signature ready. Press Save changes'); }
  catch (er) { sigPrep = null; e.target.value = ''; toast(er.message); }
});

/* ---------- User Logins (Admin only) ---------- */
ICONS.logins = ICONS.users;
let loginUsers = null, loginErr = '';
async function loginCall(body) {
  const { data, error } = await sb.functions.invoke('manage-users', { body });
  if (error) return { ok: false, error: /404|not found|Failed to send|fetch/i.test(error.message) ? 'The login service is not set up yet. Deploy the "manage-users" function in Supabase (see supabase/functions/manage-users/index.ts).' : error.message };
  return data || { ok: false, error: 'No answer from the server' };
}
async function loadLogins() {
  const r = await loginCall({ action: 'list' }); if (r.ok) { loginUsers = r.users; loginErr = ''; } else { loginUsers = []; loginErr = r.error; }
  if (page === 'logins') render();
}
function vLogins() {
  if (loginUsers === null) { loadLogins(); return '<div class="card"><h3>User Logins</h3><p>Loading…</p></div>'; }
  const prof = em => db.admins.find(a => (a.email || '').toLowerCase() === String(em || '').toLowerCase());
  const eligible = db.admins.filter(a => !loginUsers.some(u => (u.email || '').toLowerCase() === (a.email || '').toLowerCase()));
  const done = newLogin ? `<div class="card" style="border-left:5px solid var(--accent);margin-bottom:14px"><h3>Login created for ${esc(newLogin.name)}</h3><p>Give them these two things. The password is shown only here, so note it down now.</p><p>User ID: <b>${esc(newLogin.id)}</b><br>Password: <b>${esc(newLogin.password)}</b></p><button class="sm ghost" data-act="dismissLogin">Done, hide this</button></div>` : '';
  return `${done}<div class="grid g2"><div class="card"><h3>Create a login for an employee</h3>
  ${eligible.length ? `<form data-form="createLogin" autocomplete="off"><div class="f"><label>Employee (added in Employees with a sign-in role)</label><select name="emp" data-input="empsel" required><option value="">— select employee —</option>${eligible.map(a => `<option value="${a.id}">${esc(a.name)} — ${esc(ROLE_LABEL[a.level] || a.level)}</option>`).join('')}</select></div>
  <p class="hint" id="idprev" style="margin-top:0">Pick an employee to see the User ID.</p>
  <div class="f"><label>Password (at least 8 characters)</label><input type="text" name="password" required minlength="8" maxlength="72" autocomplete="new-password" placeholder="Choose a password"></div>
  <button>Create login</button></form>` : '<p>Everyone with a sign-in role already has a login.</p><p><button class="sm" data-act="go" data-v="staff">Open Employees to add a person</button></p>'}
  <p class="hint">The employee must be added in Employees first, with a role other than Helper. The User ID is made from their name and is saved on their profile automatically. Only an Admin sees this screen.</p></div>
  <div class="card"><h3>Logins (${loginUsers.length})</h3>${loginErr ? `<p class="red">${esc(loginErr)}</p>` : ''}
  <div class="scroll"><table><tr><th>User ID</th><th>Profile</th><th></th></tr>${loginUsers.map(u => { const a = prof(u.email); return `<tr><td><b>${esc(showId(u.email))}</b><br><small class="mut">${u.last ? 'Last sign-in ' + fmtD(u.last) : 'Never signed in'}</small></td><td>${a ? esc(a.name) + '<br>' + tag(a.level, 'gold') : '<small class="mut">No profile yet. Add one in Employees.</small>'}</td><td><button class="sm ghost" data-act="loginPass" data-v="${esc(u.id)}">New password</button> <button class="sm ghost" data-act="loginDel" data-v="${esc(u.id)}" aria-label="Remove login">✕</button></td></tr>`; }).join('') || '<tr><td colspan=3 class="mut">No logins</td></tr>'}</table></div></div></div>`;
}
let newLogin = null;
/* a login name made from the employee's name: suresh.kumar, and suresh.kumar2 if it is taken */
function suggestId(name) {
  const taken = new Set([...(loginUsers || []).map(u => (u.email || '').toLowerCase()), ...db.admins.map(a => (a.email || '').toLowerCase())]);
  let base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || 'user'; if (base.length < 3) base += '.user'; base = base.slice(0, 26);
  let id = base, n = 2; while (taken.has(id + LOGIN_DOMAIN)) id = base + n++; return id;
}
async function createLogin(d) {
  const a = db.admins.find(x => x.id == d.emp), password = d.password;
  if (!a) return toast('Choose the employee'); if (password.length < 8) return toast('Password must be at least 8 characters');
  const email = a.email ? loginId(a.email) : loginId(suggestId(a.name));
  toast('Creating login…'); const r = await loginCall({ action: 'create', email, password });
  if (!r.ok) return toast(r.error);
  a.email = email; save(); newLogin = { name: a.name, id: showId(email), password }; loginUsers = null; render(); toast('Login created for ' + a.name);
}

/* ---------- Reports ---------- */
const rpt = { tab: 'pv', type: 'all', onlyDue: false, from: '', to: '', q: '', status: 'all' };
const RTABS = [['pv', '1. Billed vs Paid'], ['od', '2. Overdue amounts'], ['rt', '3. Returns'], ['dl', '4. Returns not picked / delayed']];
function reportData() {
  const inR = d => (!rpt.from || d >= rpt.from) && (!rpt.to || d <= rpt.to), q = rpt.q.toLowerCase();
  const parties = db.parties.filter(p => (rpt.type === 'all' || p.type === rpt.type) && (!q || (p.name + p.id + p.city).toLowerCase().includes(q)));
  const sum = (rows, i) => rows.reduce((t, r) => t + (+r[i] || 0), 0);
  const filt = [rpt.type !== 'all' ? (rpt.type === 'customer' ? 'Customers only' : 'Suppliers only') : 'Customers & suppliers', rpt.from ? 'From ' + fmtD(rpt.from) : '', rpt.to ? 'To ' + fmtD(rpt.to) : '', rpt.q ? 'Search: ' + rpt.q : ''];
  if (rpt.tab === 'pv') {
    const L = parties.map(p => { const bs = db.bills.filter(b => b.partyId === p.id && inR(b.date)), billed = bs.reduce((t, b) => t + b.total, 0), paid = bs.reduce((t, b) => t + paidOf(b), 0);
      const ret = p.type === 'customer' ? db.returns.filter(r => r.partyId === p.id && inR(r.date)).reduce((t, r) => t + r.amount, 0) : 0, due = billed - paid - ret;
      return { p, billed, paid, ret, due, od: due > 0 && bs.some(isOver) }; }).filter(x => (x.billed || x.ret) && (!rpt.onlyDue || x.due > 0.005)).sort((a, b) => b.due - a.due);
    const rows = L.map(x => [`${x.p.name} (${x.p.id})`, x.p.type === 'vendor' ? 'Supplier' : 'Customer', x.p.city, x.billed, x.paid, x.ret, x.due]);
    return { title: 'Billed vs Paid Report', sub: [...filt, rpt.onlyDue ? 'Only parties with due amount' : ''].filter(Boolean).join(' | '), head: ['Party', 'Type', 'Town / City', 'Billed', 'Paid', 'Returns', 'Due'], types: ['t', 't', 't', 'm', 'm', 'm', 'm'],
      rows, foot: ['Total', '', '', sum(rows, 3), sum(rows, 4), sum(rows, 5), sum(rows, 6)], flags: L.map(x => x.od), ids: L.map(x => x.p.id) };
  }
  if (rpt.tab === 'od') {
    const L = parties.map(p => { const ob = db.bills.filter(b => b.partyId === p.id && isOver(b) && inR(b.date)); return { p, ob, amt: ob.reduce((t, b) => t + dueOf(b), 0) }; }).filter(x => x.amt > 0).sort((a, b) => b.amt - a.amt);
    const rows = L.map(x => [`${x.p.name} (${x.p.id})`, x.p.phone, x.p.city, x.ob.length, x.amt, Math.max(...x.ob.map(overDays)), ledger(x.p.id).balance]);
    return { title: 'Overdue Amounts Report', sub: filt.filter(Boolean).join(' | '), head: ['Party', 'Phone', 'Town / City', 'Overdue bills', 'Overdue amount', 'Max days late', 'Total balance'], types: ['t', 't', 't', 'n', 'm', 'n', 'm'],
      rows, foot: ['Total', '', '', sum(rows, 3), sum(rows, 4), '', sum(rows, 6)], flags: L.map(() => true), ids: L.map(x => x.p.id) };
  }
  if (rpt.tab === 'rt') {
    const R = db.returns.filter(r => inR(r.date) && (rpt.status === 'all' || r.status === rpt.status) && (!q || ((P(r.partyId)?.name || '') + r.id + (P(r.partyId)?.city || '')).toLowerCase().includes(q)));
    const rows = R.map(r => [r.id, fmtD(r.date), P(r.partyId)?.name, P(r.partyId)?.city, r.item, r.qty, r.amount, r.status]);
    return { title: 'Return Material Report', sub: [rpt.from ? 'From ' + fmtD(rpt.from) : '', rpt.to ? 'To ' + fmtD(rpt.to) : '', rpt.status !== 'all' ? 'Status: ' + rpt.status : ''].filter(Boolean).join(' | ') || 'All returns',
      head: ['Return ID', 'Date', 'Customer', 'Town / City', 'Item', 'Qty', 'Credit', 'Status'], types: ['t', 't', 't', 't', 't', 'n', 'm', 't'], rows, foot: ['Total', '', '', '', '', sum(rows, 5), sum(rows, 6), ''], flags: R.map(retDelayed), ids: R.map(r => r.partyId) };
  }
  const D = db.returns.filter(retDelayed).filter(r => !q || ((P(r.partyId)?.name || '') + r.id + (P(r.partyId)?.city || '')).toLowerCase().includes(q));
  const rows = D.map(r => [r.id, P(r.partyId)?.name, P(r.partyId)?.city, r.item, r.qty, Math.floor((new Date(today()) - new Date(r.date)) / 864e5)]);
  return { title: 'Returns Not Picked / Delayed', sub: 'Returns waiting for pickup for more than 2 days', head: ['Return ID', 'Customer', 'Town / City', 'Item', 'Qty', 'Days waiting'], types: ['t', 't', 't', 't', 'n', 'n'], rows, foot: null, flags: D.map(() => true), ids: D.map(r => r.partyId) };
}
function vReports() {
  const r = reportData(), cell = (v, t) => t === 'm' ? inr(v) : esc(v ?? ''), show = k => rpt.tab === k;
  const f = (l, inner) => `<div class="f"><label>${l}</label>${inner}</div>`;
  return `<div class="card"><div class="rtabs">${RTABS.map(([k, l]) => `<button class="sm ${rpt.tab === k ? '' : 'ghost'}" data-act="rtab" data-v="${k}">${l}</button>`).join(' ')}</div>
  <div class="row" style="margin-top:12px">
   ${show('pv') || show('od') ? f('Show', `<select data-input="rpt" data-k="type"><option value="all" ${rpt.type === 'all' ? 'selected' : ''}>Customers &amp; suppliers</option><option value="customer" ${rpt.type === 'customer' ? 'selected' : ''}>Customers only</option><option value="vendor" ${rpt.type === 'vendor' ? 'selected' : ''}>Suppliers only</option></select>`) : ''}
   ${show('rt') ? f('Status', `<select data-input="rpt" data-k="status"><option value="all">All</option><option ${rpt.status === 'Pending Pickup' ? 'selected' : ''}>Pending Pickup</option><option ${rpt.status === 'Picked' ? 'selected' : ''}>Picked</option></select>`) : ''}
   ${show('dl') ? '' : f('From date', `<input type="date" data-input="rpt" data-k="from" value="${rpt.from}">`) + f('To date', `<input type="date" data-input="rpt" data-k="to" value="${rpt.to}">`)}
   ${f('Search', `<input data-input="rpt" data-k="q" placeholder="name / code / town" value="${esc(rpt.q)}">`)}
   ${show('pv') ? `<label class="chk"><input type="checkbox" data-input="rpt" data-k="onlyDue" ${rpt.onlyDue ? 'checked' : ''}> Only with due amount</label>` : ''}
  </div>
  <p style="margin:6px 0 0"><button data-act="rprint">${ic('print')}Print</button> <button class="ghost" data-act="rpdf">${ic('download')}PDF</button> <button class="ghost" data-act="rcsv">${ic('download')}Excel / CSV</button> <span class="hint">${r.rows.length} record(s)</span></p></div>
  <div class="card scroll" style="margin-top:14px"><h3>${r.title}</h3><p class="hint">${esc(r.sub)}</p>
  <table class="rt"><thead><tr>${r.head.map((h, i) => `<th class="${r.types[i] !== 't' ? 'r' : ''}">${h}</th>`).join('')}<th></th></tr></thead><tbody>
  ${r.rows.map((row, n) => `<tr class="${r.flags[n] ? 'overdue' : ''}">${row.map((v, i) => `<td class="${r.types[i] !== 't' ? 'r' : ''}">${cell(v, r.types[i])}</td>`).join('')}
   <td>${P(r.ids[n]) ? `<button class="sm ghost" data-act="statement" data-v="${r.ids[n]}">Statement</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="${r.head.length + 1}" class="mut">No records for the selected filters</td></tr>`}</tbody>
  ${r.foot ? `<tfoot><tr>${r.foot.map((v, i) => `<td class="${r.types[i] !== 't' ? 'r' : ''}">${v === '' ? '' : cell(v, r.types[i])}</td>`).join('')}<td></td></tr></tfoot>` : ''}</table></div>`;
}
function downloadCsv(r) {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"', lines = [r.head.map(q).join(','), ...r.rows.map(row => row.map(q).join(',')), ...(r.foot ? [r.foot.map(q).join(',')] : [])];
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' })); a.download = r.title.replace(/\W+/g, '-') + '.csv'; a.click();
}

/* ---------- place suggestions ---------- */
function showSug(inp) {
  const box = $('#sug'); if (!box) return;
  const q = inp.value.trim().toLowerCase(), vendor = inp.dataset.kind === 'vendor';
  if (!q) { box.innerHTML = ''; return; }
  const pool = (vendor ? VENDOR_PLACES : AP_PLACES).slice();
  const known = new Set(pool.map(x => x[0].toLowerCase()));
  db.parties.forEach(p => { if (p.city && !known.has(p.city.toLowerCase()) && (vendor === (p.type === 'vendor'))) { known.add(p.city.toLowerCase()); pool.push([p.city, 'added earlier']); } });
  const starts = pool.filter(x => x[0].toLowerCase().startsWith(q)), has = pool.filter(x => !x[0].toLowerCase().startsWith(q) && x[0].toLowerCase().includes(q));
  const list = [...starts, ...has].slice(0, 40);
  box.innerHTML = list.map(x => `<div class="sug" data-act="pickPlace" data-v="${esc(x[0])}" data-s="${esc(x[1])}">${esc(x[0])} <small>${esc(x[1])}</small></div>`).join('') +
    (known.has(q) ? '' : `<div class="sug new" data-act="pickPlace" data-v="${esc(inp.value.trim())}" data-s="">+ Use "${esc(inp.value.trim())}" (not in list)</div>`);
}

/* ---------- events ---------- */
const ACT = {
  period: v => { per.key = v; render(); },
  periodApply: () => { const from = $('#pfrom').value, to = $('#pto').value; if (!from || !to) return toast('Choose both From and To dates'); if (from > to) return toast('From date must be before To date'); if ((new Date(to) - new Date(from)) / 864e5 > 3660) return toast('Choose a range of 10 years or less'); Object.assign(per, { key: 'custom', from, to }); render(); },
  rtab: v => { rpt.tab = v; render(); }, rprint: () => printDoc(reportDoc(reportData())), rpdf: () => { const r = reportData(); reportPdf(r).save(r.title.replace(/\W+/g, '-') + '.pdf'); }, rcsv: () => downloadCsv(reportData()),
  discBill: v => discountModal(v), dismissLogin: () => { newLogin = null; render(); },
  loginPass: async v => { const p = prompt('Type the new password (at least 8 characters):'); if (p === null) return; if (p.length < 8) return toast('Password must be at least 8 characters'); const r = await loginCall({ action: 'setPassword', id: v, password: p }); toast(r.ok ? 'Password changed' : r.error); },
  loginDel: async v => { const u = (loginUsers || []).find(x => x.id === v); if (!u || !confirm(`Remove the login ${showId(u.email)}? This person will no longer be able to sign in.`)) return; const r = await loginCall({ action: 'remove', id: v }); if (!r.ok) return toast(r.error); loginUsers = null; render(); toast('Login removed'); },
  printInv: v => printDoc(invoiceDoc(db.bills.find(b => b.id === v))), pdfInv: v => invoicePdf(db.bills.find(b => b.id === v)).save(v + '.pdf'),
  shareInv: v => { const b = db.bills.find(x => x.id === v), p = P(b.partyId); sendWhatsApp(invoicePdf(b), v + '.pdf', invoiceText(b), p, 'invoice'); },
  printSt: v => printDoc(statementDoc(v)), pdfSt: v => statementPdf(v).save('Statement-' + v + '.pdf'),
  shareSt: v => sendStatement(v),
  manualSend: () => { const j = manualJob; if (j) sharePdf(j.doc, j.filename, j.text, j.phone); }, remindAll, dueMode: v => { dueMode = v; render(); }, dueTab: v => { dueTab = v; render(); },
  gsParty: v => { const p = P(v); clearSearch(); filt = ''; sel[p.type] = v; go(p.type === 'vendor' ? 'vendors' : 'customers'); },
  gsBill: v => { clearSearch(); invoiceModal(v); }, bell: () => { dueTab = 'customer'; dueMode = 'tolerance'; go('dues'); },
  go: v => go(v), billTab: v => { billTab = v; render(); }, stageTab: v => { billView[billTab].status = v; render(); }, closeModal, print: () => window.print(), addRow, addEditRow: () => itemRow($('#eitems')),
  delRow: (v, el) => { const t = el.closest('table'); el.closest('tr').remove(); if (t.rows.length === 1) itemRow(t); recalc(); },
  editBill: editBillModal, delBill: deleteBill, retStatus: v => { retStatus = v; $('#retRegister').innerHTML = retRegister(retSel); }, sendRoute,
  pdfRoute: () => routePdf(chosenDriver()).save('Driver-route-' + today() + '.pdf'),
  pick: (v, el) => { sel[el.dataset.t] = v; billLimit = 15; render(); },
  pickPlace: (v, el) => { const f = el.closest('form'); f.querySelector('[name=city]').value = v; const st = el.dataset.s, sel = f.querySelector('select[name=state]'); if (sel && st && [...sel.options].some(o => o.value === st)) sel.value = st; $('#sug').innerHTML = ''; },
  newParty: v => modal(partyForm(v)), editParty: v => modal(partyForm(P(v).type, P(v))),
  invoice: invoiceModal, pay: payModal, statement: v => { stPeriod = { from: '', to: '' }; statementModal(v); },
  waText: v => { const [k, id] = v.split(':'), b = k === 'inv' ? db.bills.find(x => x.id === id) : null, p = P(k === 'inv' ? b.partyId : id); if (!p || !phone10(p)) return toast('No valid 10-digit mobile number saved for ' + (p ? p.name : 'this person')); window.open(waLink(p.phone, k === 'inv' ? invoiceText(b) : statementText(id)), '_blank'); toast('WhatsApp opened with the message. Press send there'); },
  stAll: v => { stPeriod = { from: '', to: '' }; statementModal(v); },
  stApply: v => { const from = $('#stfrom').value, to = $('#stto').value; if (!from && !to) return toast('Choose a From or To date'); if (from && to && from > to) return toast('From date must be before To date'); stPeriod = { from, to }; statementModal(v); },
  moreBills: () => { billLimit += 20; render(); },
  deliver: v => { setDelivered(db.bills.find(b => b.id === v), true); save(); render(); toast('Marked delivered'); },
  itemDone: (v, el) => { const [id, n] = v.split(':'), b = db.bills.find(x => x.id === id), it = b && b.items[+n]; if (!it) return; const inp = el.closest('.irow').querySelector('.dq'); let q = parseFloat(inp.value); if (isNaN(q) || q <= 0) return toast('Enter how many you delivered'); if (q > it.qty) return toast('Ordered quantity is only ' + it.qty); it.done = true; it.dq = q; b.delivery = allDone(b) ? 'Delivered' : 'Pending'; recalcTotal(b); save(); render(); snack(q + ' of ' + it.qty + ' ' + it.desc + ' delivered', () => { it.done = false; it.dq = 0; b.delivery = 'Pending'; recalcTotal(b); save(); render(); }); },
  retDone: (v, el) => { const x = db.returns.find(q => q.id === v); if (!x) return; const q = parseFloat(el.closest('.irow').querySelector('.pq').value); if (isNaN(q) || q <= 0) return toast('Enter how many you picked up'); if (q > x.qty) return toast('Only ' + x.qty + ' was to be picked up'); const was = { qty: x.qty, amount: x.amount, req: x.reqQty }, unit = x.amount / x.qty; x.reqQty = x.qty; x.qty = q; x.amount = money(unit * q); x.status = 'Picked'; save(); render(); snack(q + ' of ' + x.reqQty + ' ' + x.item + ' picked up', () => { x.qty = was.qty; x.amount = was.amount; x.reqQty = was.req; x.status = 'Pending Pickup'; save(); render(); }); },
  picked: v => { db.returns.find(r => r.id === v).status = 'Picked'; save(); render(); toast('Return picked up'); },
  sigPad: sigPadModal, sigUse,
  sigTab: v => { sigTabNow = v; $('#sigdraw').style.display = v === 'draw' ? '' : 'none'; $('#sigtype').style.display = v === 'type' ? '' : 'none'; $('#sigtab-draw').classList.toggle('ghost', v !== 'draw'); $('#sigtab-type').classList.toggle('ghost', v !== 'type'); },
  sigPadClear: () => { const cv = $('#sigcv'); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); sigInk = false; },
  sigClear: () => { const f = $('[data-form=savePerson]'); if (f) { f.elements.sig.value = ''; f.querySelector('[data-input=sigfile]').value = ''; $('#sigprev').innerHTML = '<span class="mut">No signature added</span>'; } },
  editPerson: v => { personEdit = +v; render(); }, cancelPerson: () => { personEdit = null; render(); },
  useSender: v => { const a = db.admins.find(x => x.id == v); if (!confirm(`Use ${a.phone} (${a.name}) as the WhatsApp and invoice number?`)) return; db.admins.forEach(x => x.sender = x === a); save(); render(); toast('WhatsApp number changed to ' + a.phone); },
  delPerson: async v => { const a = db.admins.find(x => x.id == v), e = a || db.employees.find(x => x.id == v); if (!e) return;
    if (a && a.sender && db.admins.length > 1) return toast('Choose another WhatsApp sender before deleting this person');
    if (!confirm(`Delete ${e.name}?` + (a && a.email ? ` Their login ${showId(a.email)} stays until you remove it in User Logins.` : ''))) return;
    if (await removeStaffRow(e.id)) { if (a) db.admins = db.admins.filter(x => x !== a); else db.employees = db.employees.filter(x => x !== e); personEdit = null; render(); } }
};
document.addEventListener('focusin', e => { if (e.target.dataset?.input === 'place') showSug(e.target); });
document.addEventListener('click', e => { if (!e.target.closest('.placebox')) { const sb = $('#sug'); if (sb) sb.innerHTML = ''; } const el = e.target.closest('[data-act]'); if (el && ACT[el.dataset.act]) ACT[el.dataset.act](el.dataset.v, el); });
$('#burger').onclick = () => $('#side').classList.toggle('open');
document.addEventListener('input', e => {
  const k = e.target.dataset.input; if (!k) return;
  if (k === 'filt') { filt = e.target.value; const pos = e.target.selectionStart; render(); const i = $('[data-input=filt]'); i.focus(); i.setSelectionRange(pos, pos); }
  if (k === 'rpt') { const t = e.target; rpt[t.dataset.k] = t.type === 'checkbox' ? t.checked : t.value; const pos = t.selectionStart, kk = t.dataset.k; render(); if (kk === 'q') { const i = $('[data-k=q]'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (_) {} } }
  if (k === 'place') showSug(e.target);
  if (k === 'pmonth' && e.target.value) { per.key = e.target.value; render(); }
  if (k === 'stMonth' && e.target.value) { const m = e.target.value, last = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate(); stPeriod = { from: m + '-01', to: m + '-' + String(last).padStart(2, '0') }; statementModal(e.target.dataset.v); }
  if (k === 'billStatus') { billView[billTab].status = e.target.value; render(); $('#billstatus').focus(); }
  if (k === 'billParty') { billView[billTab].party = e.target.value; render(); $('#billparty').focus(); }
  if (k === 'driver') { routeDriver = e.target.value; render(); }
  if (k === 'ldp' || k === 'lda') rowDisc(e.target, k);
  if (k === 'empsel') { const a = db.admins.find(x => x.id == e.target.value); $('#idprev').innerHTML = a ? 'User ID will be: <b>' + esc(showId(a.email) || suggestId(a.name)) + '</b>' : 'Pick an employee to see the User ID.'; }
  if (k === 'lvl') { $('#signsec').style.display = e.target.value ? '' : 'none'; $('#roleinfo').textContent = ROLE_INFO[e.target.value] || ROLE_INFO['']; }
  if (k === 'sigstr') { if (!sigPrep) return toast('Choose the signature picture again to adjust it'); try { sigShow(e.target.form, sigRender(sigPrep, +e.target.value)); } catch (er) { toast(er.message); } }
  if (k === 'sigtxt') document.querySelectorAll('.sigtxt').forEach(sp => sp.textContent = e.target.value || 'Your name');
  if (k === 'calc') recalc();
  if (k === 'fill') { const it = (window.__items || {})[e.target.value]; if (it) { const r = e.target.closest('tr'); r.querySelector('[name=desc]').value = it.desc; r.querySelector('[name=price]').value = it.price; recalc(); } }
  if (k === 'retBill') { retBill = e.target.value; $('#retLines').innerHTML = retTable(retSel, retBill); $('#retRegister').innerHTML = retRegister(retSel); }
  if (k === 'retParty') { retSel = e.target.value; retBill = ''; $('#retbill').innerHTML = retBillOpts(retSel); $('#retLines').innerHTML = retTable(retSel, retBill); $('#retRegister').innerHTML = retRegister(retSel); }
  if (k === 'retQty') {
    const l = retCache[+e.target.dataset.i]; let v = parseFloat(e.target.value);
    if (isNaN(v) || v < 0) v = 0;
    if (v > l.rem) { v = l.rem; e.target.value = v; toast(`Only ${l.rem} can be returned (delivered ${l.qty}, already returned ${l.done})`); }
    $('#rc' + e.target.dataset.i).textContent = inr(v * l.price);
    $('#retTotal').textContent = inr([...document.querySelectorAll('.rq')].reduce((t, x) => t + (parseFloat(x.value) || 0) * retCache[+x.dataset.i].price, 0));
  }
});
document.addEventListener('submit', e => {
  const f = e.target.dataset.form; if (!f) return; e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target)), id = e.target.dataset.id;
  if (f === 'createParty') { const type = e.target.dataset.type; const nid = addParty({ ...d, type }); save(); closeModal(); sel[type] = nid; render(); toast('Created ' + nid); }
  if (f === 'saveParty') { Object.assign(P(id), d, { tol: +d.tol }); save(); closeModal(); render(); toast('Saved'); }
  if (f === 'savePerson') return savePerson(d, id);
  if (f === 'saveDisc') return saveDisc(d, id);
  if (f === 'createLogin') return createLogin(d);
  if (f === 'pay' && !can('pay')) return toast('Only an Accountant, Owner or Admin can record payments');
  if (f === 'pay') { db.bills.find(b => b.id === id).pays.push({ date: d.date, amt: +d.amt }); save(); closeModal(); render(); toast('Payment recorded'); }
  if (f === 'editBill') return saveBillEdit(d, id);
  if (f === 'createBill') {
    const items = readItems('#items');
    if (!items.length) return toast('Add at least one item');
    const kind = e.target.dataset.kind; if (P(d.party)?.type !== kind) return toast('Pick a ' + (kind === 'vendor' ? 'supplier' : 'customer'));
    if (kind !== 'customer' || !isOwner()) items.forEach(i => { i.dp = 0; });
    const tot = items.reduce((a, i) => a + i.qty * i.price, 0), disc = newDisc(items);
    const bid = addBill(d.party, d.date, items, can('pay') ? Math.min(Math.max(+d.paid || 0, 0), money(tot - disc)) : 0, d.delivery);
    save(); sel[kind] = d.party; billTab = kind; billView[kind] = { party: '', status: (() => { const nb = db.bills.find(x => x.id === bid); return nb ? statusOf(nb) : 'pending'; })() }; go('bills'); invoiceModal(bid);
  }
  if (f === 'createReturn') {
    if (!d.bill) return toast('Select the invoice first');
    const lines = returnLines(d.party, d.bill), picks = [...document.querySelectorAll('.rq')].map(x => ({ l: lines[+x.dataset.i], q: parseFloat(x.value) || 0 })).filter(x => x.q > 0);
    if (!picks.length) return toast('Enter a return quantity for at least one item');
    const bad = picks.find(x => x.q > x.l.rem); if (bad) return toast(`Cannot return ${bad.q} of ${bad.l.key} — only ${bad.l.rem} left to return`);
    picks.forEach(({ l, q }) => db.returns.push({ id: 'RET-' + String(db.nextRet++).padStart(4, '0'), partyId: d.party, billId: l.b, date: today(), item: l.key, qty: q, amount: money(q * l.price), status: 'Pending Pickup', driver: '' }));
    save(); render(); toast(`${picks.length} item(s) returned — balance reduced`);
  }
});
/* icons in the fixed parts of the page, and the search box */
$('#botbtn').innerHTML = ic('chat'); $('#burger').innerHTML = ic('menu'); $('#gsicon').innerHTML = ic('search'); $('#bellicon').innerHTML = ic('bell'); $('#promoart').innerHTML = promoArt();
$('#gsin').addEventListener('input', showSearch); $('#gsin').addEventListener('focus', showSearch);
$('#gsin').addEventListener('keydown', e => { if (e.key === 'Escape') clearSearch(); if (e.key === 'Enter') { e.preventDefault(); $('#gsres .gsr')?.click(); } });
document.addEventListener('click', e => { if (!e.target.closest('#gs')) $('#gsres').classList.add('hidden'); });
/* animated brand letters */
document.querySelectorAll('[data-bn]').forEach(el => { el.innerHTML = [...el.dataset.bn].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join(''); });

/* ---------- login / startup ---------- */
async function start() {
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  try { await load(); } catch (e) { $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); $('#lerr').textContent = 'Could not load data: ' + e.message; return; }
  page = HOME[roleNow()] || 'none'; render();
  if (can('customers') && location.hash.startsWith('#statement/') && P(location.hash.split('/')[1])) statementModal(location.hash.split('/')[1]);
}
$('#lform').onsubmit = async e => {
  e.preventDefault(); $('#lerr').textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email: loginId($('#lemail').value), password: $('#lpass').value });
  if (error) $('#lerr').textContent = error.message; else { authEmail = loginId($('#lemail').value); start(); }
};
ACT.logout = async () => { await sb.auth.signOut(); location.reload(); };
(async () => {
  sb = supabase.createClient(SB_URL, SB_KEY);
  const { data } = await sb.auth.getSession();
  if (data.session) { authEmail = data.session.user?.email || ''; start(); }
})();
