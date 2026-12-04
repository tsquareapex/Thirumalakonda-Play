/* In-app chat assistant for signed-in staff. Works from the data already loaded in the app:
   fixed commands, no external AI service. Uses the helpers defined in app.js. */
const BOT_CHIPS = [['Overdue list', 'overdue'], ['Today sales', 'today sales'], ['This month', 'month sales'], ['Pending deliveries', 'pending deliveries'], ['Pending returns', 'pending returns'], ['Help', 'help']];
const BOT_HELP = `Type a command, for example:
• balance Ravi  (name, code or mobile)
• statement Ravi  – full history
• send reminder Ravi  – PDF on WhatsApp
• send all reminders
• invoice 12  /  send invoice 12
• new order Ravi
• overdue, today sales, month sales
• pending deliveries, pending returns`;
const botBtn = (label, act, v, extra = '') => `<button type="button" class="sm ghost" data-act="${act}" data-v="${esc(v)}" ${extra}>${esc(label)}</button>`;
function botSay(text, buttons = '', who = 'bot') {
  const log = $('#botlog'), d = document.createElement('div');
  d.className = 'bm ' + who; d.textContent = text;
  if (buttons) d.insertAdjacentHTML('beforeend', `<div class="acts">${buttons}</div>`);
  log.appendChild(d); log.scrollTop = log.scrollHeight;
}
const botMenu = () => BOT_CHIPS.map(([l, c]) => botBtn(l, 'botCmd', c)).join('');

/* every word typed must appear in the customer's name, code, town or mobile; an exact code, mobile or name wins */
function botFind(q) {
  const exact = db.parties.filter(p => [p.id, p.phone, p.name].some(v => String(v).toLowerCase() === q));
  if (exact.length) return exact;
  const words = q.split(/\s+/);
  return db.parties.filter(p => { const hay = `${p.name} ${p.id} ${p.city} ${p.phone}`.toLowerCase(); return words.every(w => hay.includes(w)); });
}
function botParty(id, intent) {
  const p = P(id), l = ledger(id), sup = p.type === 'vendor';
  if (intent === 'order') { sel[p.type] = id; go(sup ? 'sbill' : 'bill'); $('#bot').classList.add('hidden'); return; }
  if (intent === 'statement') { statementModal(id); return botSay(`Opened the full transaction history of ${p.name}.`); }
  if (intent === 'send') { botSay(`Sending the statement PDF to ${p.name} (${p.phone || 'no number'})...`); return sendStatement(id); }
  botSay(`${p.name} (${p.id}) ${sup ? '– Supplier' : ''}
Mobile: ${p.phone || 'not saved'}
Total ${sup ? 'purchases' : 'sales'}: ${inr(l.total)}
Paid: ${inr(l.paid)}
Returns: ${inr(l.ret)}
Balance ${sup ? 'payable' : 'due'}: ${inr(l.balance)}
Overdue: ${inr(dueNow(l))}`, botBtn('Full history', 'botParty', id, 'data-c="statement"') + botBtn('Send PDF on WhatsApp', 'botParty', id, 'data-c="send"') + botBtn(sup ? 'New bill' : 'New order', 'botParty', id, 'data-c="order"'));
}

function botReply(raw) {
  const t = raw.toLowerCase().replace(/[?!,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(help|hi|hello|hey|menu)$/.test(t)) return botSay(BOT_HELP, botMenu());

  const inv = t.match(/\b(?:invoice|bill|inv)[\s#-]*0*(\d+)$/);
  if (inv) {
    const b = db.bills.find(x => parseInt(x.id.replace(/\D/g, ''), 10) === +inv[1]);
    if (!b) return botSay(`I could not find invoice ${inv[1]}.`);
    if (/\bsend\b/.test(t)) { botSay(`Sending ${b.id} to ${P(b.partyId)?.name}...`); return ACT.shareInv(b.id); }
    invoiceModal(b.id); return botSay(`Opened ${b.id} for ${P(b.partyId)?.name}.`);
  }

  if (/\ball\b.*\b(remind\w*|dues?|overdue)\b|\bremind\w* all\b/.test(t)) {
    dueTab = 'customer'; go('dues'); return botSay('Opened Due Reminders. Check the list, then tap "Send to all".');
  }

  const intent = /\b(send|remind|reminder|whatsapp)\b/.test(t) ? 'send' : /\b(statement|history|transactions?|ledger)\b/.test(t) ? 'statement' : /\b(new order|new bill|book)\b/.test(t) ? 'order' : 'balance';
  const name = t.replace(/\b(new (order|bill)|book|order|send|remind|reminders?|whatsapp|statement|history|transactions?|ledger|balance|dues?|overdue|pending|amount|payment|full|complete|pdf|show|view|list|customer|supplier|of|for|to|the|on|please|what|is|me)\b/g, ' ').replace(/\s+/g, ' ').trim();

  if (/\b(sales?|collections?|collected)\b/.test(t)) {
    const month = /\bmonth/.test(t), key = month ? today().slice(0, 7) : today(), hit = d => d.startsWith(key);
    const mine = db.bills.filter(b => P(b.partyId)?.type === 'customer'), bills = mine.filter(b => hit(b.date));
    const got = mine.flatMap(b => b.pays).filter(x => hit(x.date)).reduce((s, x) => s + x.amt, 0);
    return botSay(`${month ? 'This month' : 'Today'}:\nSales: ${inr(bills.reduce((s, b) => s + b.total, 0))} (${bills.length} bill(s))\nCollected: ${inr(got)}`);
  }
  if (/\bdeliver/.test(t)) {
    const L = db.bills.filter(b => b.delivery === 'Pending' && P(b.partyId)?.type === 'customer');
    return botSay(L.length ? `${L.length} pending deliveries:\n` + L.slice(0, 10).map(b => `• ${b.id} – ${P(b.partyId).name}, ${P(b.partyId).city}`).join('\n') : 'No pending deliveries.', botBtn('Driver route', 'go', 'route'));
  }
  if (/\breturns?\b/.test(t)) {
    const L = db.returns.filter(r => r.status === 'Pending Pickup');
    return botSay(L.length ? `${L.length} returns waiting for pickup:\n` + L.slice(0, 10).map(r => `• ${r.id} – ${P(r.partyId)?.name}: ${r.item} ×${r.qty}${retDelayed(r) ? ' (delayed)' : ''}`).join('\n') : 'No returns waiting for pickup.', botBtn('Open Returns', 'go', 'returns'));
  }

  if (!name) {
    if (/\b(overdue|dues?|reminders?)\b/.test(t)) {
      const L = db.parties.filter(p => p.type === 'customer').map(p => ({ p, od: dueNow(ledger(p.id)) })).filter(x => x.od > 0).sort((a, b) => b.od - a.od);
      return botSay(L.length ? `${L.length} customer(s) overdue, total ${inr(L.reduce((s, x) => s + x.od, 0))}. Top ${Math.min(L.length, 8)}:` : 'No overdue customers.',
        L.slice(0, 8).map(x => botBtn(`${x.p.name} ${inr(x.od)}`, 'botParty', x.p.id, 'data-c="balance"')).join('') + (L.length ? botBtn('Due Reminders page', 'go', 'dues') : ''));
    }
    if (intent === 'order') { go('bill'); return botSay('Opened a new customer order.'); }
    if (intent !== 'balance' || /\bbalance\b/.test(t)) return botSay('Which customer? Add the name, code or mobile, e.g. "balance Ravi".');
    return botSay('Sorry, I did not understand that.\n\n' + BOT_HELP, botMenu());
  }

  const found = botFind(name);
  if (!found.length) return botSay(`I could not find "${name}". Try the name, code or mobile number, or type help.`);
  if (found.length === 1) {
    const p = found[0], exact = [p.id, p.phone, p.name].some(v => String(v).toLowerCase() === name);
    if (intent === 'send' && !exact) return botSay('Tap to send:', botBtn(`Send to ${p.name} · ${p.phone || 'no number'}`, 'botParty', p.id, 'data-c="send"'));
    return botParty(p.id, intent);
  }
  // never guess between several matches: messages must go to the right person
  botSay(`${found.length} matches for "${name}". Which one?`, found.slice(0, 8).map(p => botBtn(`${p.name} · ${p.id} · ${p.city}`, 'botParty', p.id, `data-c="${intent}"`)).join(''));
}

ACT.botToggle = () => {
  const el = $('#bot'); el.classList.toggle('hidden');
  if (!el.classList.contains('hidden')) { if (!$('#botlog').children.length) botSay('Hello! I am the PLYSOFTWARE assistant. Pick an option or type "help".', botMenu()); $('#botin').focus(); }
};
ACT.botCmd = v => { botSay((BOT_CHIPS.find(c => c[1] === v) || [v])[0], '', 'me'); botReply(v); };
ACT.botParty = (v, el) => botParty(v, el.dataset.c);
$('#botform').addEventListener('submit', e => {
  e.preventDefault(); const q = $('#botin').value.trim(); if (!q || !db) return;
  $('#botin').value = ''; botSay(q, '', 'me'); botReply(q);
});
