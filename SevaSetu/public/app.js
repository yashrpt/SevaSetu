// SevaSetu frontend: plain JavaScript that talks to the Express API (/api/...)
const SLOTS = ['09:00 AM – 11:00 AM', '11:00 AM – 01:00 PM', '02:00 PM – 04:00 PM', '04:00 PM – 06:00 PM', '06:00 PM – 08:00 PM'];
let token = localStorage.getItem('ss_token');
let me = JSON.parse(localStorage.getItem('ss_user') || 'null');
let view = 'home';
let f = { q: '', cat: '', city: '' };
let cats = [];
let authRole = 'customer';
let afterLogin = null;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function toast(m) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = m;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) logout(true);
    throw new Error(data.error || 'Something went wrong');
  }
  return data;
}

function go(v) { view = v; render(); }
function modal(h) { $('ov').innerHTML = `<div class="modal" onclick="if(event.target===this)closeM()"><div>${h}</div></div>`; }
function closeM() { $('ov').innerHTML = ''; }

// ---------- navigation ----------
function nav() {
  $('nav').innerHTML = me
    ? `<span class="mu">${esc(me.name)}</span>
       <button class="btn s" onclick="go('dash')">${{ customer: 'My bookings', provider: 'Jobs', admin: 'Admin' }[me.role]}</button>
       <button class="btn s" onclick="logout()">Logout</button>`
    : `<button class="btn s" onclick="authM('reg')">Register</button> <button class="btn" onclick="authM('login')">Login</button>`;
}

async function render() {
  nav();
  try {
    if (view === 'dash' && me) await showDash();
    else await showHome();
  } catch (e) { toast(e.message); }
}

// ---------- home / providers ----------
async function showHome() {
  if (!cats.length) cats = await api('/categories');
  const cities = await api('/cities');
  $('app').innerHTML = `<h2>Trusted home services, one tap away</h2>
    <div class="row">
      <input id="q" placeholder="Search electrician, AC, cleaning…" value="${esc(f.q)}" oninput="f.q=this.value;loadList()">
      <select onchange="f.city=this.value;loadList()">
        <option value="">All cities</option>
        ${cities.map((c) => `<option ${f.city === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      </select>
    </div>
    <div class="chips">
      <span class="chip ${f.cat === '' ? 'on' : ''}" onclick="f.cat='';showHome()">All</span>
      ${cats.map((c) => `<span class="chip ${f.cat == c.id ? 'on' : ''}" onclick="f.cat=${c.id};showHome()">${c.icon} ${esc(c.name)}</span>`).join('')}
    </div>
    <div class="grid" id="plist"></div>`;
  loadList();
}

async function loadList() {
  const list = await api('/providers?' + new URLSearchParams(f));
  $('plist').innerHTML = list.length ? list.map((p) => `
    <div class="card">
      <div style="font-size:26px">${p.icon}</div>
      <b>${esc(p.business_name)}</b> <span class="tag">✔ Verified</span>
      <div class="mu">${esc(p.category)} · 📍 ${esc(p.city)}</div>
      <p>${esc(p.bio)}</p>
      <div class="mu">${p.rating ? '★ ' + p.rating.toFixed(1) : '★ New'} · ${p.experience} yrs · ${p.jobs} jobs</div>
      <div class="row" style="margin-top:10px;align-items:center">
        <b>₹${p.rate}/visit</b><button class="btn" onclick="bookM(${p.id},'${esc(p.business_name).replace(/'/g, '')}',${p.rate})">Book now</button>
      </div>
    </div>`).join('') : '<p class="mu">No providers match your filters.</p>';
}

// ---------- booking ----------
function bookM(id, name, rate) {
  if (!me || me.role !== 'customer') { afterLogin = () => bookM(id, name, rate); return authM('login'); }
  const today = new Date().toISOString().slice(0, 10);
  modal(`<h2>Book ${name}</h2>
    <label>Date</label><input type="date" id="bd" min="${today}">
    <label>Time slot</label><select id="bs">${SLOTS.map((s) => `<option>${s}</option>`).join('')}</select>
    <label>Address</label><input id="ba">
    <label>Problem</label><textarea id="bp" rows="3" placeholder="Describe what needs fixing"></textarea>
    <div class="row"><button class="btn s" onclick="closeM()">Cancel</button>
    <button class="btn" onclick="book(${id})">Confirm · ₹${rate}</button></div>`);
}

async function book(provider_id) {
  try {
    await api('/bookings', { method: 'POST', body: { provider_id, date: $('bd').value, slot: $('bs').value, address: $('ba').value.trim(), problem: $('bp').value.trim() } });
    closeM(); toast('Booking request sent'); go('dash');
  } catch (e) { toast(e.message); }
}

async function setStatus(id, status) {
  try { await api(`/bookings/${id}/status`, { method: 'PATCH', body: { status } }); render(); }
  catch (e) { toast(e.message); }
}

// ---------- dashboards ----------
function bookingCard(b) {
  let actions = '';
  if (me.role === 'customer' && ['Pending', 'Accepted'].includes(b.status))
    actions = `<button class="btn r" onclick="setStatus(${b.id},'Cancelled')">Cancel</button>`;
  if (me.role === 'provider' && b.status === 'Pending')
    actions = `<button class="btn g" onclick="setStatus(${b.id},'Accepted')">Accept</button> <button class="btn r" onclick="setStatus(${b.id},'Rejected')">Reject</button>`;
  if (me.role === 'provider' && b.status === 'Accepted')
    actions = `<button class="btn g" onclick="setStatus(${b.id},'Completed')">Mark completed</button>`;
  return `<div class="card"><b>${esc(b.business_name)}</b> <span class="st-${b.status}">● ${b.status}</span>
    <div class="mu">${esc(b.category)} · ${b.date} · ${b.slot}</div>
    ${me.role !== 'customer' ? `<div class="mu">Customer: ${esc(b.customer_name)}</div>` : ''}
    <p>${esc(b.problem)}</p><div class="mu">📍 ${esc(b.address)} · ₹${b.amount}</div>
    <div style="margin-top:8px">${actions}</div></div>`;
}

async function showDash() {
  const bookings = await api('/bookings');
  if (me.role === 'customer') {
    $('app').innerHTML = `<h2>My bookings</h2><div class="grid">${bookings.map(bookingCard).join('') || '<p class="mu">No bookings yet.</p>'}</div>`;
  } else if (me.role === 'provider') {
    const done = bookings.filter((b) => b.status === 'Completed');
    $('app').innerHTML = `<h2>Incoming jobs</h2>
      <p class="mu">${bookings.length} total · ${done.length} completed · ₹${done.reduce((s, b) => s + b.amount, 0)} earned</p>
      <div class="grid">${bookings.map(bookingCard).join('') || '<p class="mu">No jobs yet.</p>'}</div>`;
  } else {
    const [s, provs] = await Promise.all([api('/admin/stats'), api('/admin/providers')]);
    const box = (l, v) => `<div class="card">${l}<br><b style="font-size:24px">${v}</b></div>`;
    $('app').innerHTML = `<h2>Admin overview</h2>
      <div class="row">${box('Users', s.users)}${box('Providers', s.providers)}${box('Bookings', s.bookings)}${box('Pending', s.pending)}${box('Completed', s.completed)}</div>
      <h2>Provider verification</h2>
      <div class="grid">${provs.map((p) => `<div class="card"><b>${esc(p.business_name)}</b>
        <div class="mu">${esc(p.category)} · ${esc(p.city)}</div>
        <p class="${p.verified ? 'st-Completed' : 'st-Pending'}">${p.verified ? 'Verified' : 'Hidden from customers'}</p>
        <button class="btn ${p.verified ? 'r' : 'g'}" onclick="verify(${p.id},${!p.verified})">${p.verified ? 'Suspend' : 'Verify'}</button></div>`).join('')}</div>`;
  }
}

async function verify(id, verified) {
  await api(`/admin/providers/${id}/verify`, { method: 'PATCH', body: { verified } });
  render();
}

// ---------- login / register ----------
async function authM(mode, role) {
  if (role) authRole = role;
  const reg = mode === 'reg';
  if (reg && authRole === 'admin') authRole = 'customer';
  if (!cats.length) cats = await api('/categories');
  const tabs = [['customer', 'Customer'], ['provider', 'Service Provider']].concat(reg ? [] : [['admin', 'Admin']]);
  modal(`<h2>${reg ? 'Create account' : 'Login'}</h2>
    <div class="chips">${tabs.map((t) => `<span class="chip ${authRole === t[0] ? 'on' : ''}" onclick="authM('${mode}','${t[0]}')">${t[1]}</span>`).join('')}</div>
    ${reg ? `<label>Full name</label><input id="an" autocomplete="name"><label>Phone</label><input id="ap" type="tel">` : ''}
    <label>Email</label><input id="ae" type="email" autocomplete="email">
    <label>Password</label><input id="aw" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}">
    ${reg && authRole === 'provider' ? `
      <label>Business name</label><input id="ab">
      <label>Service category</label><select id="ac">${cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
      <div class="row"><div><label>City</label><input id="ay"></div><div><label>Rate per visit (₹)</label><input id="aq" type="number" min="1"></div></div>` : ''}
    <div id="aerr" style="color:var(--er);min-height:18px;font-size:13px"></div>
    <button class="btn" style="width:100%" onclick="${reg ? 'register()' : 'doLogin()'}">${reg ? 'Register' : 'Login'}</button>
    <p class="mu" style="text-align:center">${reg ? 'Already have an account? ' : 'New here? '}
      <a href="#" onclick="authM('${reg ? 'login' : 'reg'}');return false" style="color:var(--pr)">${reg ? 'Login' : 'Register'}</a></p>`);
}

const err = (m) => { $('aerr').textContent = m; };

async function doLogin() {
  try {
    finish(await api('/login', { method: 'POST', body: { email: $('ae').value.trim(), password: $('aw').value, role: authRole } }));
  } catch (e) { err(e.message); }
}

async function register() {
  const body = { name: $('an').value.trim(), phone: $('ap').value.trim(), email: $('ae').value.trim(), password: $('aw').value, role: authRole };
  if (authRole === 'provider') Object.assign(body, { business: $('ab').value, category_id: +$('ac').value, city: $('ay').value, rate: +$('aq').value });
  try { finish(await api('/register', { method: 'POST', body })); } catch (e) { err(e.message); }
}

function finish(d) {
  token = d.token; me = d.user;
  localStorage.setItem('ss_token', token);
  localStorage.setItem('ss_user', JSON.stringify(me));
  closeM(); toast('Welcome, ' + me.name);
  const a = afterLogin; afterLogin = null;
  if (a) { nav(); a(); } else go(me.role === 'customer' ? 'home' : 'dash');
}

function logout(expired) {
  token = null; me = null;
  localStorage.removeItem('ss_token'); localStorage.removeItem('ss_user');
  if (expired) toast('Session expired, please login again');
  go('home');
}

render();
