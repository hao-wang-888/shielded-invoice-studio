// Shielded Invoice Studio — demo prototype.
// No wallet, no network calls, no real funds. Commitments use salted SHA-256
// (WebCrypto) to demonstrate selective disclosure; they are NOT zero-knowledge
// proofs. Real settlement is designed for AnomaPay shielded transfers
// (mint -> transfer -> burn). See README.md.

'use strict';

/* ---------- pure helpers (unit-tested in test.mjs) ---------- */

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const fieldCommitment = (name, value, s) => sha256(`sis/v1|${name}|${value}|${s}`);
async function invoiceRoot(commitments) {
  return sha256(Object.keys(commitments).sort()
    .map((k) => `${k}:${commitments[k]}`).join('|'));
}

// Payment link payload: ONLY disclosed fields + commitment root.
// Hidden fields never enter the link, so they cannot leak from it.
function encodePaymentLink(inv) {
  const payload = {
    v: 1, id: inv.id, commitment: inv.root, due: inv.fields.due,
    disclosed: Object.fromEntries(inv.disclosed.map((k) => [k, inv.fields[k]])),
  };
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return b64;
}
function decodePaymentLink(b64) {
  const s = b64.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(decodeURIComponent(escape(atob(s))));
}

const LEAK_RULES = [
  [/\b\d+(\.\d+)?\s*(usdt|usdc|bnb|eth|sol|\$|usd|rmb|cny)\b/i, '💸 Amount in memo — reveals your rate.'],
  [/invoice|#\d+|inv-\w+/i, '🧾 Invoice number — lets outsiders count your clients/jobs.'],
  [/\b(for|from|client|to)\s+[A-Z][\w]+/, '🏢 Possible client/person name — reveals your client list.'],
  [/@|https?:|www\.|\.com\b/i, '🔗 Contact/link — ties the wallet to your identity.'],
  [/0x[0-9a-fA-F]{40}/, '👛 Wallet address in memo — links identities across payments.'],
  [/\b(salary|payroll|wage|bonus|rent|loan|tax)\b/i, '🧑‍💼 Payment purpose — reveals employment/financial details.'],
  [/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+\d/i,
    '📅 Date/period — helps outsiders reconstruct your billing cycle.'],
];
function leakCheck(memo) {
  if (!memo.trim()) return { score: null, leaks: ['Paste a memo first.'] };
  const leaks = LEAK_RULES.filter(([re]) => re.test(memo)).map(([, msg]) => msg);
  const score = Math.min(100, leaks.length * 20);
  if (!leaks.length) leaks.push('✅ No obvious leaks in the text — but a public transfer still exposes amount, parties and timing. Shielding fixes that part.');
  return { score, leaks };
}

async function verifyReceipt(receipt) {
  if (!receipt || receipt.type !== 'shielded-invoice-receipt/v1' || !receipt.revealed) {
    return { ok: false, reason: 'Not a shielded-invoice-receipt/v1 document.' };
  }
  const commitments = {};
  for (const [k, v] of Object.entries(receipt.revealed)) {
    if (!v || typeof v.value !== 'string' || typeof v.salt !== 'string') {
      return { ok: false, reason: `Field "${k}" is malformed.` };
    }
    commitments[k] = await fieldCommitment(k, v.value, v.salt);
  }
  const root = await invoiceRoot(commitments);
  return root === receipt.commitment
    ? { ok: true, reason: 'Every revealed field matches the invoice commitment.' }
    : { ok: false, reason: 'Commitment mismatch — a field was changed after the invoice was created.' };
}

const PRESETS = {
  freelancer: { seller: 'Hao — independent developer', client: 'Acme Studio',
    desc: 'Landing page + API integration', amount: 850, token: 'USDT',
    show: { amount: true, desc: true, client: false } },
  payroll: { seller: 'Studio Ops', client: 'Team member (private)',
    desc: 'January contractor payment', amount: 2400, token: 'USDC',
    show: { amount: true, desc: false, client: false } },
  merchant: { seller: 'Corner Coffee — BNB Chain checkout', client: 'Walk-in customer',
    desc: 'Order #4821', amount: 6.5, token: 'USDT',
    show: { amount: true, desc: true, client: false } },
};

if (typeof module !== 'undefined') {
  module.exports = { esc, sha256, fieldCommitment, invoiceRoot, encodePaymentLink,
    decodePaymentLink, leakCheck, verifyReceipt, PRESETS };
}

/* ---------- browser UI ---------- */
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const salt = () => [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  let current = null;
  const book = () => JSON.parse(localStorage.getItem('sis-book') || '[]');
  const saveBook = (b) => localStorage.setItem('sis-book', JSON.stringify(b));

  $('due').value = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);

  function renderBook() {
    const b = book();
    if (!b.length) { $('book').innerHTML = '<p class="muted">No invoices yet.</p>'; $('bookTotals').textContent = ''; return; }
    $('book').innerHTML = b.map((inv, i) => `
      <div class="inv">
        <strong>${esc(inv.id)}</strong> · ${esc(inv.fields.amount)} · ${esc(inv.fields.client)}
        · due ${esc(inv.fields.due)} · <span class="${inv.paid ? 'ok' : 'err'}">${inv.paid ? 'paid (simulated)' : 'unpaid'}</span>
        <button data-act="toggle" data-i="${i}" type="button">${inv.paid ? 'Mark unpaid' : 'Mark paid'}</button>
        <button data-act="load" data-i="${i}" type="button">Load</button>
        <button data-act="del" data-i="${i}" type="button">Delete</button>
      </div>`).join('');
    const totals = {};
    for (const inv of b) if (!inv.paid) {
      const [n, t] = inv.fields.amount.split(' ');
      totals[t] = (totals[t] || 0) + parseFloat(n);
    }
    $('bookTotals').textContent = 'Outstanding: ' +
      (Object.entries(totals).map(([t, n]) => `${n.toFixed(2)} ${t}`).join(', ') || 'nothing 🎉');
    $('book').querySelectorAll('button').forEach((btn) => btn.onclick = () => {
      const bb = book(); const inv = bb[+btn.dataset.i];
      if (btn.dataset.act === 'toggle') inv.paid = !inv.paid;
      if (btn.dataset.act === 'del') bb.splice(+btn.dataset.i, 1);
      if (btn.dataset.act === 'load') { current = inv; showInvoice(); }
      saveBook(bb); renderBook();
    });
  }

  function showInvoice() {
    const f = current.fields;
    const payerView = current.disclosed.map((k) => `${k}: ${f[k]}`).join('\n');
    const hidden = Object.keys(f).filter((k) => !current.disclosed.includes(k));
    $('invoiceOut').innerHTML = `
      <h3>Invoice ${esc(current.id)}</h3>
      <p><strong>Payer sees</strong> (payment-link payload):</p>
      <pre>${esc(payerView)}\ncommitment: ${esc(current.root.slice(0, 24))}…</pre>
      <p class="ok">Hidden from payer: ${esc(hidden.join(', ') || 'nothing')}.
      Hidden from everyone else: all of it.</p>`;
    $('publicView').textContent =
`from: 0xClientWallet…
to:   0xYourWallet…
value: ${f.amount}
memo: "${f.description}"
time: ${new Date().toLocaleString()}
→ anyone can build your client list,
  rates and monthly income.`;
    $('shieldedView').textContent =
`shielded pool: a transfer occurred
sender:   hidden
receiver: hidden
amount:   hidden
memo:     never on-chain
→ outsiders learn nothing about
  who paid whom, or how much.`;
    $('leakScore').textContent = 'public transfer ≈ 100/100 · shielded ≈ 0/100';
    $('leakBar').style.width = '100%';
    for (const id of ['receipt', 'verify', 'tamper', 'copyLink', 'printInvoice']) $(id).disabled = false;
    $('receiptOut').textContent = '';
    $('linkOut').hidden = true;
  }

  $('create').onclick = async () => {
    const fields = {
      seller: $('seller').value.trim(), client: $('client').value.trim(),
      description: $('desc').value.trim(),
      amount: `${$('amount').value} ${$('token').value}`, due: $('due').value,
    };
    if (!fields.seller || !fields.client || !(parseFloat($('amount').value) > 0) || !fields.due) {
      $('invoiceOut').innerHTML = '<p class="err">Fill in seller, client, a positive amount and due date.</p>';
      return;
    }
    const salts = {}, commitments = {};
    for (const [k, v] of Object.entries(fields)) {
      salts[k] = salt();
      commitments[k] = await fieldCommitment(k, v, salts[k]);
    }
    const root = await invoiceRoot(commitments);
    const disclosed = ['seller', 'due',
      ...($('showAmount').checked ? ['amount'] : []),
      ...($('showDesc').checked ? ['description'] : []),
      ...($('showClient').checked ? ['client'] : [])];
    current = { fields, salts, commitments, root, disclosed, paid: false,
      id: 'INV-' + root.slice(0, 8).toUpperCase(), createdAt: new Date().toISOString() };
    const b = book().filter((x) => x.id !== current.id);
    b.unshift(current); saveBook(b.slice(0, 50));
    showInvoice(); renderBook();
  };

  $('copyLink').onclick = async () => {
    if (!current) return;
    const link = `${location.origin}${location.pathname}#pay=${encodePaymentLink(current)}`;
    $('linkOut').hidden = false;
    $('linkOut').textContent = link;
    try { await navigator.clipboard.writeText(link); $('linkOut').textContent += '\n(copied ✓ — open it to see the payer view)'; }
    catch { $('linkOut').textContent += '\n(copy it manually — open it to see the payer view)'; }
  };
  $('printInvoice').onclick = () => window.print();

  const makeReceipt = (amountOverride) => ({
    type: 'shielded-invoice-receipt/v1', invoice: current.id,
    commitment: current.root, createdAt: current.createdAt,
    revealed: Object.fromEntries(Object.entries(current.fields).map(([k, v]) =>
      [k, { value: k === 'amount' && amountOverride ? amountOverride : v, salt: current.salts[k] }])),
    note: 'Owner-generated selective disclosure for accounting. Verify: sha256("sis/v1|field|value|salt"), root = sha256 of sorted "field:commitment" joined by "|".',
  });

  $('receipt').onclick = () => {
    if (!current) return;
    const receipt = makeReceipt();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }));
    a.download = `${current.id}-receipt.json`; a.click();
    $('receiptOut').textContent = JSON.stringify(receipt, null, 2);
  };
  $('verify').onclick = async () => {
    if (!current) return;
    const r = await verifyReceipt(makeReceipt());
    $('receiptOut').textContent = (r.ok ? '✅ ' : '❌ ') + r.reason;
  };
  $('tamper').onclick = async () => {
    if (!current) return;
    const r = await verifyReceipt(makeReceipt('1 USDT'));
    $('receiptOut').textContent = 'Tampered amount → ' + (r.ok ? '✅ (unexpected!)' : '❌ rejected: ' + r.reason);
  };
  $('verifyIn').onclick = async () => {
    try {
      const r = await verifyReceipt(JSON.parse($('receiptIn').value));
      $('receiptOut').textContent = (r.ok ? '✅ Valid receipt. ' : '❌ Invalid. ') + r.reason;
    } catch { $('receiptOut').textContent = '❌ That is not valid JSON.'; }
  };

  $('check').onclick = () => {
    const { score, leaks } = leakCheck($('memo').value);
    $('memoScore').textContent = score === null ? '' : `Leak score: ${score}/100`;
    $('leaks').innerHTML = leaks.map((l) => `<li>${esc(l)}</li>`).join('');
  };

  document.querySelectorAll('.preset').forEach((btn) => btn.onclick = () => {
    const p = PRESETS[btn.dataset.preset];
    $('seller').value = p.seller; $('client').value = p.client; $('desc').value = p.desc;
    $('amount').value = p.amount; $('token').value = p.token;
    $('showAmount').checked = p.show.amount; $('showDesc').checked = p.show.desc;
    $('showClient').checked = p.show.client;
    $('create').click();
  });

  $('tour').onclick = async () => {
    const out = $('tourOut'); out.hidden = false;
    const steps = [
      ['1/5 A freelancer invoice: payer sees amount + description, never the client list.', () => document.querySelector('[data-preset=freelancer]').click()],
      ['2/5 Compare: a public transfer leaks everything; a shielded one leaks nothing.', () => $('step2').scrollIntoView({ behavior: 'smooth' })],
      ['3/5 The invoice book lives only in this browser — mark it paid when settled.', () => $('step3').scrollIntoView({ behavior: 'smooth' })],
      ['4/5 Accounting still works: export a receipt, verify it, try tampering.', async () => { $('step4').scrollIntoView({ behavior: 'smooth' }); $('verify').click(); }],
      ['5/5 And check memos before they leak your business on-chain.', () => {
        $('step5').scrollIntoView({ behavior: 'smooth' });
        $('memo').value = 'Payment for Acme Studio website, invoice #12, 850 USDT';
        $('check').click();
      }],
    ];
    for (const [text, fn] of steps) {
      out.textContent = text; await fn();
      await new Promise((r) => setTimeout(r, 2600));
    }
    out.textContent = 'Demo done. Production path: invoice intent → AnomaPay shielded transfer on BNB Chain → receipt. No wallet or real funds were used.';
  };

  // Payer mode: opened via #pay= link
  if (location.hash.startsWith('#pay=')) {
    try {
      const p = decodePaymentLink(location.hash.slice(5));
      $('payerMode').hidden = false;
      $('payerModeOut').textContent =
        `invoice: ${p.id}\n` +
        Object.entries(p.disclosed).map(([k, v]) => `${k}: ${v}`).join('\n') +
        `\ncommitment: ${p.commitment.slice(0, 24)}…\n(hidden fields are not in this link)`;
      $('payerPay').onclick = () => {
        $('payerPayOut').textContent =
          '✅ Simulated shielded payment sent. In production this calls AnomaPay (mint → shielded transfer); outsiders would see only that a shielded transfer occurred.';
      };
      $('payerMode').scrollIntoView();
    } catch { /* malformed link: stay in seller mode */ }
  }

  renderBook();
}
