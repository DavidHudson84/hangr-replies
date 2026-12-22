/* Hangr Replies (22 Dec 2026): one job, answering customers who text us back. Plan: AIOS plans/2026-12-22-hangr-messages-and-replies.md
   Same Supabase project and logins as Hangr Ops. Tables are closed to the browser; everything goes through the rp_*
   functions (hangr-ops migration 0144) and the `replies` edge function, which check the login and authenticator code.
   The publishable key below grants nothing on its own. */
const SB_URL = 'https://pswvmkrtnantiwjoexyq.supabase.co';
const SB_KEY = 'sb_publishable_ssdzvsceXUe5nQOIWiTUTA_Gs8QfWdL';
const sb = supabase.createClient(SB_URL, SB_KEY, window.HangrAuth ? { auth: { storage: HangrAuth.storage } } : {});
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { user: null, orgs: [], org: null, box: 'waiting', q: '', rows: [], mobile: null, thread: null, drafts: {}, sending: null };
const TZ = 'Australia/Melbourne';
const day = d => new Date(d).toLocaleDateString('en-AU', { timeZone: TZ, day: 'numeric', month: 'short' });
const when = d => `${day(d) === day(Date.now()) ? 'Today' : day(d)}, ${new Date(d).toLocaleTimeString('en-AU', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })}`;
const ago = d => { const m = Math.max(0, Math.round((Date.now() - new Date(d)) / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} hr` : `${Math.floor(m / 1440)} day${m >= 2880 ? 's' : ''}`; };
const phone = m => String(m).replace(/^\+61(\d{3})(\d{3})(\d{3})$/, '0$1 $2 $3');
const who = r => r.customer || phone(r.mobile);
function toast(m, bad) { $('.toast')?.remove(); const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.setAttribute('role', 'status'); t.textContent = m; document.body.append(t); setTimeout(() => t.remove(), bad ? 6000 : 2600); }
const uuid = () => crypto.randomUUID();
async function rpc(name, args = {}) {
  const { data, error } = await sb.rpc(name, args);
  if (error) { if (/mfa_required|Sign in first|JWT/i.test(error.message)) setTimeout(boot, 0); throw new Error(error.message); }
  return data;
}
async function call(body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(SB_URL + '/functions/v1/replies', { method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || SB_KEY) }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'That didn\'t work. Try again.');
  return j;
}

/* ---------- sign-in (new logins, passwords and first-time codes are set up in Hangr Ops) ---------- */
const LOGO = '<img class="logo" src="icon.svg" alt="">';
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return loginView();
  S.user = session.user;
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== 'aal2') return codeView();
  const { data: fresh } = await sb.rpc('mfa_fresh');
  if (fresh === false) return codeView(true);
  try {
    const h = await rpc('rp_home');
    S.orgs = h.orgs; S.org = S.orgs.find(o => o.id === localStorage.getItem('rp.org')) || S.orgs[0];
    shell(); route();
  } catch (e) {
    app.innerHTML = `<div class="login">${LOGO}<h2>Can't open Replies</h2><p>${esc(e.message)}</p><p class="mu">Signed in as ${esc(S.user.email)}.</p><button class="btn" id="re">Try again</button> <button class="btn g" id="so">Sign out</button></div>`;
    $('#re').onclick = boot; $('#so').onclick = signOut;
  }
}
function loginView() {
  app.innerHTML = `<form class="login">${LOGO}<h2>Hangr Replies</h2><p class="mu">Use your Hangr Ops login.</p>
    <label for="em">Email</label><input id="em" type="email" autocomplete="username" required>
    <label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required>
    <button class="btn">Sign in</button><p class="errt" id="lm" role="alert"></p><p class="mu"><a href="https://ops.hangr.au/" target="_blank" rel="noopener">Forgot your password? Reset it in Hangr Ops</a></p></form>`;
  $('form').onsubmit = async e => {
    e.preventDefault(); const b = $('.btn'); b.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#pw').value });
    if (!error) return boot();
    b.disabled = false; $('#lm').textContent = error.message === 'Invalid login credentials' ? 'Email or password not right.' : error.message;
  };
}
async function codeView(weekly) {
  const { data: f } = await sb.auth.mfa.listFactors();
  const factor = (f?.totp || []).find(x => x.status === 'verified');
  if (!factor) {
    app.innerHTML = `<div class="login">${LOGO}<h2>Set up your code first</h2><p>Sign in to <a href="https://ops.hangr.au/">Hangr Ops</a> once to set up the authenticator app, then come back here.</p><button class="btn" id="re">I've done that</button> <button class="btn g" id="so">Sign out</button></div>`;
    $('#re').onclick = async () => { await sb.auth.refreshSession(); boot(); }; $('#so').onclick = signOut; return;
  }
  app.innerHTML = `<form class="login">${LOGO}<h2>Enter your code</h2><p class="mu">${weekly ? 'This device asks once a week. ' : ''}The 6-digit code from your authenticator app.</p>
    <label for="mc">Code</label><input id="mc" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required>
    <button class="btn">Continue</button> <button type="button" class="btn g" id="so">Sign out</button><p class="errt" id="lm" role="alert"></p></form>`;
  $('#mc').focus(); $('#so').onclick = signOut;
  $('form').onsubmit = async e => {
    e.preventDefault();
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: $('#mc').value.trim() });
    if (error) return $('#lm').textContent = /invalid/i.test(error.message) ? "That code didn't match. Try the current one." : error.message;
    if (weekly) { const { data: fresh } = await sb.rpc('mfa_fresh'); if (fresh === false) return signOut(); }
    boot();
  };
}
async function signOut() {
  // stop this device getting notifications for someone who has signed out
  try { const s = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription(); if (s) { await sb.rpc('rp_push_remove', { p_endpoint: s.endpoint }); await s.unsubscribe(); } } catch { /* carry on signing out */ }
  navigator.clearAppBadge?.().catch(() => {});
  await sb.auth.signOut({ scope: 'local' }); location.hash = ''; location.reload();
}

/* ---------- list ---------- */
function shell() {
  app.innerHTML = `<div class="shell"><header class="top"><b>Hangr<i>.</i><span>Replies</span></b>
    ${S.orgs.length > 1 ? `<select id="og" aria-label="Business">${S.orgs.map(o => `<option value="${o.id}" ${o.id === S.org.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>` : ''}<button id="more">Settings</button></header>
    <div class="panes"><section class="list"><nav class="tabs"></nav><div class="find"><input id="q" type="search" placeholder="Search name or mobile" aria-label="Search name or mobile"></div><div class="rows"></div></section>
    <section class="conv"><p class="empty">Choose a conversation.</p></section></div></div>`;
  $('#more').onclick = settings;
  if ($('#og')) $('#og').onchange = e => { S.org = S.orgs.find(o => o.id === e.target.value); localStorage.setItem('rp.org', S.org.id); location.hash = '#/'; S.rows = []; list(); };
  let t; $('#q').oninput = e => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value.trim(); list(); }, 250); };
}
let listN = 0;
async function list() {
  const n = ++listN; let d;
  try { d = await rpc('rp_inbox', { p_org: S.org.id, p_box: S.box, p_q: S.q || null }); } catch (e) { if (n === listN && $('.rows')) $('.rows').innerHTML = `<p class="empty errt">${esc(e.message)}</p>`; return; }
  if (n !== listN || !$('.tabs')) return;
  S.rows = d.rows;
  if (navigator.setAppBadge) (d.waiting ? navigator.setAppBadge(d.waiting) : navigator.clearAppBadge()).catch(() => {});
  document.title = d.waiting ? `(${d.waiting}) Hangr Replies` : 'Hangr Replies';
  $('.tabs').innerHTML = [['waiting', 'Waiting', d.waiting], ['mine', 'For me', d.mine], ['done', 'Done', 0]].map(([k, l, c]) => `<button data-b="${k}" class="${!S.q && S.box === k ? 'on' : ''}">${l}${c ? `<em>${c}</em>` : ''}</button>`).join('');
  $$('.tabs button').forEach(b => b.onclick = () => { S.box = b.dataset.b; S.q = ''; $('#q').value = ''; list(); });
  const top = $('.rows').scrollTop;
  $('.rows').innerHTML = S.rows.map(r => {
    const late = r.n && Date.now() - new Date(r.since) > 4 * 3600e3;
    return `<button class="row ${r.mobile === S.mobile ? 'on' : ''}" data-m="${esc(r.mobile)}"><div class="h"><b>${esc(who(r))}</b><small class="${late ? 'late' : ''}">${r.n ? 'Waiting ' + ago(r.since) : when(r.last_at)}</small></div>
      <p>${esc(r.body)}</p>${r.store ? `<span class="chip">${esc(r.store)}</span>` : ''}${r.assigned ? `<span class="chip">With ${esc(r.assigned)}</span>` : ''}${r.viewing ? `<span class="chip warn">${esc(r.viewing)} is answering</span>` : ''}${!r.n && (r.note || r.by) ? `<small>${esc([r.note, r.by].filter(Boolean).join(' · '))}</small>` : ''}</button>`;
  }).join('') || `<p class="empty">${S.q ? 'No one matches that.' : S.box === 'waiting' ? 'All answered. Nothing waiting.' : S.box === 'mine' ? 'Nothing has been passed to you.' : 'Nothing here yet.'}</p>`;
  $('.rows').scrollTop = top;
  $$('.row').forEach(b => b.onclick = () => location.hash = '#/c/' + encodeURIComponent(b.dataset.m));
}

/* ---------- conversation ---------- */
function route() {
  if (!$('.shell')) return;
  const m = location.hash.match(/^#\/c\/(.+)$/), next = m ? decodeURIComponent(m[1]) : null;
  if (S.mobile && S.mobile !== next) leave();
  S.mobile = next; S.thread = null;
  $('.shell').classList.toggle('open', !!next);
  if (next) { $('.conv').innerHTML = '<p class="empty">Loading…</p>'; open(); } else $('.conv').innerHTML = '<p class="empty">Choose a conversation.</p>';
  list();
}
function leave() { sb.rpc('rp_thread', { p_org: S.org.id, p_mobile: S.mobile, p_look: false }).then(() => {}, () => {}); }
async function open() {
  const m = S.mobile, org = S.org.id; let t;
  try { t = await rpc('rp_thread', { p_org: org, p_mobile: m }); } catch (e) { if (m === S.mobile && !S.thread && $('.conv')) $('.conv').innerHTML = `<p class="empty errt">${esc(e.message)}</p>`; return; }
  if (m !== S.mobile || org !== S.org.id || !$('.conv')) return;
  const first = !S.thread, changed = first || JSON.stringify(S.thread) !== JSON.stringify(t);
  S.thread = t;
  if (first) frame();
  if (changed) paint(first);
}
function frame() {
  $('.conv').innerHTML = `<div class="chead"><button class="btn g back" aria-label="Back to list">&lsaquo;</button><div><h1></h1><span class="mu" id="sub"></span></div><a class="btn g" id="ring">Call</a><button class="btn g" id="opts">More</button></div>
    <div id="bans"></div><div class="msgs" aria-live="polite"></div>
    <form class="say"><textarea id="tx" rows="2" maxlength="800" placeholder="Type a reply" aria-label="Your reply"></textarea>
    <div class="acts"><button type="button" class="btn g" id="qk">Saved answers</button><span class="count"></span><span class="sp"></span><button type="button" class="btn g" id="dn">Done</button><button class="btn" id="sd">Send text</button></div></form>`;
  $('.back').onclick = () => location.hash = '#/';
  $('#opts').onclick = more; $('#qk').onclick = quick; $('#dn').onclick = finish;
  const tx = $('#tx'); tx.value = S.drafts[S.mobile] || '';
  tx.oninput = () => { S.drafts[S.mobile] = tx.value; count(); }; count();
  $('.say').onsubmit = e => { e.preventDefault(); send(); };
}
// how many texts the message is charged as: 160/153 per part, or 70/67 once it has an emoji or curly quote
function parts(s) { const uni = /[^\n\r\x20-\x7E£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€]/.test(s) || s.includes('`'), n = uni ? s.length : s.length + (s.match(/[\^{}\\[\]~|€]/g) || []).length; return n <= (uni ? 70 : 160) ? 1 : Math.ceil(n / (uni ? 67 : 153)); }
function count() { const v = $('#tx').value.trim(), tx = $('#tx'); $('.count').textContent = v ? `${v.length} characters, ${parts(v)} text${parts(v) > 1 ? 's' : ''}` : ''; tx.style.height = 'auto'; tx.style.height = Math.min(tx.scrollHeight + 2, 180) + 'px'; }
function paint(first) {
  const t = S.thread;
  $('.chead h1').textContent = who(t);
  $('#sub').textContent = [t.customer && phone(t.mobile), t.store, t.last_order && 'last order ' + day(t.last_order + 'T12:00:00')].filter(Boolean).join(' · ');
  $('#ring').href = 'tel:' + t.mobile;
  $('#bans').innerHTML = (t.viewing ? `<div class="ban">${esc(t.viewing)} has this open now. Check before you reply.</div>` : '') + (t.assigned ? `<div class="ban">Passed to ${esc(t.assigned)}</div>` : '')
    + (t.opted_out ? '<div class="ban bad">Opted out of all texts. Call them instead.</div>' : t.dnc ? '<div class="ban">No marketing texts. You can still reply.</div>' : '');
  $('#sd').disabled = t.opted_out || !!S.sending; $('#tx').disabled = t.opted_out; $('#dn').hidden = !t.open; $('#qk').hidden = t.opted_out;
  const box = $('.msgs'), end = first || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const st = { sending: 'Not confirmed yet', sent: 'Sent', delivered: 'Delivered' };
  box.innerHTML = t.messages.map(m => m.dir === 'in'
    ? `<div class="m"><div class="t">${esc(m.body)}</div><small>${when(m.at)}${m.kind === 'stop' ? ' · opted out' : m.kind === 'start' ? ' · opted back in' : m.status === 'done' && (m.note || m.by) ? ' · ' + esc([m.note || 'Done', m.by].filter(Boolean).join(', ')) : ''}</small></div>`
    : `<div class="m out ${m.auto ? 'auto' : ''}"><div class="t">${esc(m.body)}</div><small class="${m.status === 'failed' ? 'err' : ''}">${m.auto ? 'Automatic text' : esc(m.by || '')} · ${when(m.at)} · ${m.status === 'failed' ? 'Did not send: ' + esc(m.error || 'unknown') : st[m.status] || ''}</small></div>`).join('');
  if (end) box.scrollTop = box.scrollHeight;
}
async function send() {
  const body = $('#tx').value.trim(), m = S.mobile; if (!body || S.sending) return;
  const h = +new Intl.DateTimeFormat('en-AU', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(new Date());
  if ((h < 7 || h >= 20) && !confirm('It\'s outside 7am to 8pm. Text them now anyway?')) return;
  if (S.thread.viewing && !confirm(`${S.thread.viewing} has this open too. Send your reply anyway?`)) return;
  // the same id is reused if the connection drops, so trying again can't send a second text
  const k = m + '|' + body, id = S.retry?.k === k ? S.retry.id : uuid(); S.retry = { k, id };
  S.sending = id; $('#sd').disabled = true; $('#sd').textContent = 'Sending…';
  try {
    await call({ action: 'send', org: S.org.id, mobile: m, id, body });
    S.retry = null; delete S.drafts[m]; if (S.mobile === m) { $('#tx').value = ''; count(); } toast('Text sent');
  } catch (e) { if (!(e instanceof TypeError)) S.retry = null; toast(e instanceof TypeError ? 'No connection. Your reply is still here, so try again.' : e.message, true); }
  S.sending = null; if ($('#sd')) { $('#sd').textContent = 'Send text'; $('#sd').disabled = !!S.thread?.opted_out; }
  if (S.mobile === m) await open(); list();
}
const act = async (fn, ok, back) => { try { await fn(); toast(ok); if (back) location.hash = '#/'; else { await open(); list(); } } catch (e) { toast(e.message, true); } };

function sheet(html) { const d = document.createElement('dialog'); d.innerHTML = html; document.body.append(d); d.onclose = () => d.remove(); d.onclick = e => { if (e.target === d) d.close(); }; d.showModal(); $$('[data-x]', d).forEach(b => b.onclick = () => d.close()); return d; }
function finish() {
  const d = sheet(`<h2>Mark as done</h2><p class="mu">What happened? The customer won't see this.</p>${['No reply needed', 'Called them', 'Store will call them'].map(x => `<button class="opt">${x}</button>`).join('')}<input type="text" id="nt" placeholder="Or type a note" maxlength="200" aria-label="Note"><button class="btn" id="ok">Done</button> <button class="btn g" data-x>Cancel</button>`);
  const go = n => { d.close(); act(() => rpc('rp_set', { p_org: S.org.id, p_mobile: S.mobile, p_status: 'done', p_note: n }), 'Marked as done', true); };
  $$('.opt', d).forEach(b => b.onclick = () => go(b.textContent)); $('#ok', d).onclick = () => go($('#nt', d).value.trim() || 'Done');
}
function more() {
  const t = S.thread, d = sheet(`<h2>${esc(who(t))}</h2><button class="opt" data-a="pass">Pass to someone<small>They get a notification</small></button>${t.assigned_to ? '<button class="opt" data-a="unpass">Take back, so anyone can answer</button>' : ''}${t.open ? '' : '<button class="opt" data-a="re">Move back to Waiting</button>'}
    ${t.customer_id && !t.dnc && !t.opted_out ? '<button class="opt" data-a="mk">No marketing<small>No more offers. You can still text about their orders.</small></button>' : ''}${t.opted_out ? '' : '<button class="opt bad" data-a="all">Stop all texts<small>Use for a wrong number or a customer who has moved away</small></button>'}<button class="btn g" data-x>Close</button>`);
  const p = { p_org: S.org.id, p_mobile: S.mobile };
  $$('[data-a]', d).forEach(b => b.onclick = () => { d.close(); ({
    pass, unpass: () => act(() => call({ action: 'pass', org: S.org.id, mobile: S.mobile, user: null }), 'Anyone can answer it now'),
    re: () => act(() => rpc('rp_set', { ...p, p_status: 'open' }), 'Back in Waiting'),
    mk: () => confirm('Stop marketing texts to this customer? Only an admin can turn them back on.') && act(() => rpc('rp_stop', { ...p, p_what: 'marketing' }), 'No more marketing texts'),
    all: () => confirm('Stop every text to this number? You won\'t be able to text them back. Only an admin can undo it.') && act(() => rpc('rp_stop', { ...p, p_what: 'all' }), 'All texts stopped', true) })[b.dataset.a](); });
}
async function pass() {
  let r; try { r = await rpc('rp_people', { p_org: S.org.id }); } catch (e) { return toast(e.message, true); }
  const d = sheet(`<h2>Pass to</h2>${r.can.map(p => `<button class="opt" data-u="${p.user_id}">${esc(p.name)}${p.user_id === S.user.id ? ' (me)' : ''}</button>`).join('')}<button class="btn g" data-x>Cancel</button>`);
  $$('[data-u]', d).forEach(b => b.onclick = async () => { d.close(); const m = S.mobile, n = b.textContent;
    try { const x = await call({ action: 'pass', org: S.org.id, mobile: m, user: b.dataset.u }); toast(b.dataset.u === S.user.id ? 'It\'s yours now' : x.notified ? `Passed to ${n}` : `Passed to ${n}. They don't have notifications on, so let them know.`); if (b.dataset.u === S.user.id) { await open(); list(); } else location.hash = '#/'; } catch (e) { toast(e.message, true); } });
}
async function quick() {
  let r; try { r = await rpc('rp_quick', { p_org: S.org.id }); } catch (e) { return toast(e.message, true); }
  r = r.filter(x => x.live);
  const d = sheet(`<h2>Saved answers</h2>${r.map((x, i) => `<button class="opt" data-i="${i}">${esc(x.title)}<small>${esc(x.body)}</small></button>`).join('') || `<p class="mu">None are switched on yet.${S.org.admin ? ' Turn them on in Settings.' : ''}</p>`}<button class="btn g" data-x>Cancel</button>`);
  $$('[data-i]', d).forEach(b => b.onclick = () => { d.close(); const tx = $('#tx'), name = (S.thread.customer || '').split(' ')[0]; const v = r[b.dataset.i].body.replace(/\{name\}/g, name || 'there'); tx.value = tx.value.trim() ? tx.value.trim() + ' ' + v : v; tx.oninput(); tx.focus(); });
}

/* ---------- settings ---------- */
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
async function subscription() { return (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription() ?? null; }
async function pushOn() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Turn them on for Replies in this device\'s settings.');
  const reg = await navigator.serviceWorker.ready, { key } = await call({ action: 'key' });
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '=')), c => c.charCodeAt(0));
  const j = (await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw })).toJSON();
  await rpc('rp_push_save', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_device: navigator.userAgent });
  const t = await call({ action: 'test' }); if (!t.sent) throw new Error('Turned on, but the test notification didn\'t go. Try again in a minute.');
}
async function settings() {
  const o = S.org, can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, on = can && !!(await subscription().catch(() => null));
  const d = sheet(`<h2>Settings</h2><p class="mu">${esc(o.me)} · ${esc(o.name)}<br>Replies send from ${esc(phone(o.number))}</p>
    ${standalone() ? '' : `<h3>Put it on your phone</h3><p class="mu">${iOS ? 'In Safari, tap Share, then Add to Home Screen. Open Replies from there.' : 'Open the browser menu, then Install app or Add to Home screen.'}</p>`}
    <h3>Notifications</h3>${can ? `<button class="opt" id="pn">${on ? 'Turn off on this device' : 'Turn on for this device'}<small>${on ? 'On, 7am to 8pm' : 'Shows a first name and store, never the message'}</small></button>` : `<p class="mu">${iOS ? 'Add Replies to your Home Screen first, then open it from there and come back here.' : 'This browser can\'t show notifications.'}</p>`}
    ${o.admin ? '<h3>For admins</h3><button class="opt" id="pp">Who can answer replies</button><button class="opt" id="sa">Saved answers</button>' : ''}
    <button class="opt" id="so">Sign out of Hangr on this device</button><button class="btn g" data-x>Close</button>`);
  $('#so', d).onclick = signOut;
  if ($('#pn', d)) $('#pn', d).onclick = async e => { const b = e.currentTarget; b.disabled = true;
    try { if (on) { const s = await subscription(); await rpc('rp_push_remove', { p_endpoint: s.endpoint }); await s.unsubscribe(); toast('Notifications off'); } else { await pushOn(); toast('Notifications on'); } d.close(); } catch (x) { b.disabled = false; toast(x.message, true); } };
  if ($('#pp', d)) { $('#pp', d).onclick = () => { d.close(); people(); }; $('#sa', d).onclick = () => { d.close(); answers(); }; }
}
async function people() {
  let r; try { r = await rpc('rp_people', { p_org: S.org.id }); } catch (e) { return toast(e.message, true); }
  const d = sheet(`<h2>Who can answer replies</h2><p class="mu">They see replies for every store, but no sales or marketing screens here.</p>${r.can.map(p => `<button class="opt" ${p.fixed ? 'disabled' : `data-u="${p.user_id}" data-on="0"`}>${esc(p.name)}<small>${p.fixed ? 'Always, from their Hangr Ops role' : 'Can answer. Tap to remove.'}</small></button>`).join('')}
    ${r.others.length ? '<h3>Add someone</h3>' : ''}${r.others.map(p => `<button class="opt" data-u="${p.user_id}" data-on="1">${esc(p.name)}<small>Tap to add</small></button>`).join('')}<button class="btn g" data-x>Close</button>`);
  $$('[data-u]', d).forEach(b => b.onclick = async () => { try { await rpc('rp_access_set', { p_org: S.org.id, p_user: b.dataset.u, p_on: b.dataset.on === '1' }); d.close(); people(); } catch (e) { toast(e.message, true); } });
}
async function answers(edit) {
  let r; try { r = await rpc('rp_quick', { p_org: S.org.id }); } catch (e) { return toast(e.message, true); }
  if (edit === undefined) {
    const d = sheet(`<h2>Saved answers</h2><p class="mu">Only the ones switched on can be used.</p>${r.map((x, i) => `<button class="opt" data-i="${i}">${esc(x.title)} ${x.live ? '' : '<span class="chip warn">Off</span>'}<small>${esc(x.body)}</small></button>`).join('')}<button class="btn" id="nw">Add one</button> <button class="btn g" data-x>Close</button>`);
    $$('[data-i]', d).forEach(b => b.onclick = () => { d.close(); answers(r[b.dataset.i]); }); $('#nw', d).onclick = () => { d.close(); answers(null); }; return;
  }
  const x = edit || { title: '', body: '', live: true };
  const d = sheet(`<h2>${edit ? 'Edit' : 'New'} saved answer</h2><input type="text" id="qt" placeholder="Name" aria-label="Name" value="${esc(x.title)}"><textarea id="qb" rows="4" maxlength="800" placeholder="Wording. {name} becomes their first name." aria-label="Wording">${esc(x.body)}</textarea><label><input type="checkbox" id="ql" ${x.live ? 'checked' : ''}> Switched on</label><p><button class="btn" id="sv">Save</button> <button class="btn g" data-x>Cancel</button> ${edit ? '<button class="btn g" id="dl">Delete</button>' : ''}</p>`);
  $('#sv', d).onclick = async () => { try { await rpc('rp_quick_save', { p_org: S.org.id, p_id: edit?.id || null, p_title: $('#qt', d).value, p_body: $('#qb', d).value, p_live: $('#ql', d).checked }); d.close(); answers(); } catch (e) { toast(e.message, true); } };
  if ($('#dl', d)) $('#dl', d).onclick = async () => { if (!confirm('Delete this saved answer?')) return; try { await rpc('rp_quick_delete', { p_org: S.org.id, p_id: edit.id }); d.close(); answers(); } catch (e) { toast(e.message, true); } };
}

/* ---------- keep it fresh ---------- */
function refresh() { if (document.hidden || !$('.shell')) return; list(); if (S.mobile && !S.sending) open(); }
setInterval(refresh, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (window.HangrAuth?.signedOut() && S.user) location.reload(); else refresh(); } });
window.addEventListener('hashchange', route);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.t === 'open') { if (location.hash === e.data.hash) refresh(); else location.hash = e.data.hash; } else if (e.data?.t === 'new') refresh(); });
}
boot();
