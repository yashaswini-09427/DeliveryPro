const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast('Could not save in this browser', true); } };
const today = () => new Date().toLocaleDateString('en-CA');
const money = n => '₹' + Number(n).toLocaleString('en-IN');
const STAT = ['Pending', 'Preparing', 'Out for Delivery', 'Delivered', 'Cancelled'];
const METHODS = ['UPI', 'Credit Card', 'Cash on Delivery', 'Net Banking', 'Mobile Wallet'];

/* ---------- Data ---------- */
const rows = (keys, list) => list.map((r, i) => ({ id: i + 1, ...Object.fromEntries(keys.split(',').map((k, j) => [k, r[j]])) }));
const seed = {
  restaurants: rows('name,cuisine,location,contact,rating,status', [['Spice Hub','Indian','Indiranagar','9876500001',4.5,'Open'],['Pizza Point','Italian','Koramangala','9876500002',4.2,'Open'],['Wok Box','Chinese','Jayanagar','9876500003',4.0,'Closed']]),
  partners: rows('name,phone,vehicle,rating,status', [['Ravi Kumar','9000000001','Bike',4.7,'On Delivery'],['Asha N','9000000002','Scooter',4.8,'Available'],['Imran S','9000000003','Bicycle',4.3,'Break']]),
  customers: rows('name,email,phone,address', [['Priya Sharma','priya@example.com','9111100001','12 MG Road'],['Arjun Rao','arjun@example.com','9111100002','45 HSR Layout'],['Neha Iyer','neha@example.com','9111100003','8 Whitefield Main Road']]),
  orders: rows('customer,restaurant,items,amount,address,partner,status,date', [['Priya Sharma','Spice Hub','Biryani x2',540,'12 MG Road','Ravi Kumar','Out for Delivery',today()],['Arjun Rao','Pizza Point','Margherita',320,'45 HSR Layout','','Preparing',today()],['Neha Iyer','Wok Box','Hakka noodles',260,'8 Whitefield Main Road','Asha N','Delivered','2026-11-18'],['Priya Sharma','Pizza Point','Pasta',290,'12 MG Road','','Pending',today()]]),
  payments: rows('order,customer,amount,method,status,date', [[1,'Priya Sharma',540,'UPI','Paid',today()],[2,'Arjun Rao',320,'Credit Card','Paid',today()],[3,'Neha Iyer',260,'Cash on Delivery','Paid','2026-11-18'],[4,'Priya Sharma',290,'Mobile Wallet','Pending',today()]]),
  reviews: rows('customer,type,target,stars,comment', [['Neha Iyer','Restaurant','Wok Box',4,'Tasty and hot'],['Priya Sharma','Delivery Partner','Ravi Kumar',5,'Very polite']])
};
const db = load('dp_data', seed);
const save = () => store('dp_data', db);
const names = t => db[t].map(x => x.name);

/* ---------- Module definitions: [key, label, type, options] ---------- */
const forms = {
  orders: [['customer','Customer','select',() => names('customers')],['restaurant','Restaurant','select',() => names('restaurants')],['items','Items'],['amount','Amount (₹)','number'],['address','Delivery address'],['partner','Delivery partner','select',() => ['', ...db.partners.filter(p => p.status !== 'Offline' && p.status !== 'Break').map(p => p.name)]],['status','Status','select',STAT],['method','Payment method','select',METHODS]],
  restaurants: [['name','Restaurant name'],['cuisine','Cuisine'],['location','Location'],['contact','Contact','tel'],['rating','Rating (1-5)','number'],['status','Status','select',['Open','Closed']]],
  partners: [['name','Name'],['phone','Phone','tel'],['vehicle','Vehicle','select',['Bike','Scooter','Bicycle','Car']],['rating','Rating (1-5)','number'],['status','Status','select',['Available','On Delivery','Offline','Break']]],
  customers: [['name','Name'],['email','Email','email'],['phone','Phone','tel'],['address','Address']],
  payments: [],
  reviews: [['customer','Customer','select',() => names('customers')],['type','Review for','select',['Restaurant','Delivery Partner']],['target','Restaurant or partner','select',() => [...names('restaurants'), ...names('partners')]],['stars','Stars','select',[5,4,3,2,1]],['comment','Comment']]
};
const TITLES = { dashboard:'📊 Dashboard', orders:'🧾 Orders', restaurants:'🍽️ Restaurants', partners:'🛵 Delivery partners', tracking:'📍 Tracking', routes:'🗺️ Routes', payments:'💳 Payments', customers:'👥 Customers', reviews:'⭐ Reviews', reports:'📈 Reports' };
const ACCESS = { Admin: Object.keys(TITLES), Restaurant: ['dashboard','orders','restaurants','reviews','reports'], 'Delivery Partner': ['dashboard','tracking','routes','reviews'], Customer: ['tracking','restaurants','reviews'] };
const canEdit = v => user.role === 'Admin' || (user.role === 'Restaurant' && (v === 'orders' || v === 'restaurants')) || (user.role === 'Customer' && v === 'reviews');
let user = load('dp_user', null), view, filter = '', trackId, timer;

/* ---------- Helpers ---------- */
function toast(msg, bad) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' err' : ''); t.textContent = msg;
  $('#toasts').append(t); setTimeout(() => t.remove(), 3000);
}
function modal(html, onSubmit) {
  const m = $('#modal');
  m.innerHTML = `<form>${html}<button class="btn">${onSubmit ? 'Confirm' : 'Close'}</button> ${onSubmit ? '<button type="button" class="btn ghost" id="cancel">Cancel</button>' : ''}</form>`;
  if (onSubmit) $('#cancel').onclick = () => m.close();
  m.firstChild.onsubmit = e => { e.preventDefault(); if (!onSubmit || onSubmit(e.target) !== false) m.close(); };
  m.showModal();
}
const table = (head, body) => `<div class="card scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body.join('') || `<tr><td colspan="${head.length}">No records found. Add one or clear the search.</td></tr>`}</tbody></table></div>`;
const bars = (title, data, fmt = v => v) => {
  const max = Math.max(1, ...data.map(d => d[1]));
  return `<div class="card"><h3>${title}</h3>${data.map(([l, v]) => `<div class="bar"><span>${esc(l)}</span><div><i style="display:block;width:${v / max * 100}%"></i></div><span>${fmt(v)}</span></div>`).join('')}</div>`;
};
const stats = list => `<div class="grid">${list.map(([l, v]) => `<div class="card stat">${l}<b>${v}</b></div>`).join('')}</div>`;
const sum = list => list.reduce((a, x) => a + Number(x.amount), 0);
const revenue = () => sum(db.payments.filter(p => p.status === 'Paid'));
const byStatus = () => STAT.map(s => [s, db.orders.filter(o => o.status === s).length]);
const monthly = () => Object.entries(db.payments.filter(p => p.status === 'Paid').reduce((m, p) => (m[p.date.slice(0, 7)] = (m[p.date.slice(0, 7)] || 0) + Number(p.amount), m), {})).sort();
const performance = () => db.partners.map(p => [p.name, db.orders.filter(o => o.partner === p.name && o.status === 'Delivered').length]);

/* ---------- CRUD ---------- */
function edit(type, id) {
  const old = db[type].find(x => x.id === id);
  const pay = type === 'orders' && db.payments.find(p => p.order === id);
  const data = { ...old, method: pay ? pay.method : METHODS[0] };
  const fields = forms[type].map(([k, label, kind = 'text', opts]) => {
    if (kind !== 'select') {
      const extra = kind === 'number' ? `min="1" step="any" ${k === 'rating' ? 'max="5"' : ''}` : kind === 'tel' ? 'pattern="[0-9]{10}" title="10 digits"' : 'pattern=".*\\S.*"';
      return `<label>${label}<input name="${k}" type="${kind}" ${extra} required value="${esc(data[k])}"></label>`;
    }
    const list = [...(typeof opts === 'function' ? opts() : opts)];
    if (data[k] && !list.includes(data[k])) list.push(data[k]);
    return `<label>${label}<select name="${k}" ${k === 'partner' ? '' : 'required'}>${list.map(o => `<option value="${esc(o)}" ${o == data[k] ? 'selected' : ''}>${esc(o || 'Unassigned')}</option>`).join('')}</select></label>`;
  }).join('');
  modal(`<h3>${old ? 'Edit' : 'Add'} record</h3>${fields}`, form => {
    const v = Object.fromEntries(new FormData(form));
    if (type === 'orders' && v.status === 'Out for Delivery' && !v.partner) { toast('Assign a delivery partner first', true); return false; }
    if (type === 'reviews' && !names(v.type === 'Restaurant' ? 'restaurants' : 'partners').includes(v.target)) { toast('Choose a name that matches the review type', true); return false; }
    if ('name' in v && db[type].some(x => x.id !== id && x.name.toLowerCase() === v.name.toLowerCase())) { toast('That name already exists', true); return false; }
    const { method, ...record } = v;
    ['amount','rating','stars'].forEach(k => { if (k in record) record[k] = Number(record[k]); });
    const item = old || { id: Date.now(), date: today() };
    if (old && record.name && old.name !== record.name) rename(type, old.name, record.name);
    Object.assign(item, record);
    if (!old) db[type].push(item);
    if (type === 'orders') syncOrder(item, method);
    save(); render(); toast('Saved');
  });
}
function rename(type, from, to) {
  const key = { restaurants: 'restaurant', partners: 'partner', customers: 'customer' }[type];
  [...db.orders, ...db.payments, ...db.reviews].forEach(x => { if (x[key] === from) x[key] = to; if (x.target === from) x.target = to; });
}
function syncOrder(o, method) {
  let p = db.payments.find(x => x.order === o.id);
  if (!p) db.payments.push(p = { id: Date.now() + 1, order: o.id, status: 'Pending', date: o.date });
  Object.assign(p, { customer: o.customer, amount: o.amount, method: method || p.method });
  if (p.status !== 'Refunded') p.status = o.status === 'Cancelled' ? (p.status === 'Paid' ? 'Paid' : 'Cancelled') : (p.method === 'Cash on Delivery' && o.status !== 'Delivered' ? 'Pending' : 'Paid');
  freePartners();
}
function freePartners() {
  db.partners.forEach(p => {
    const busy = db.orders.some(o => o.partner === p.name && o.status === 'Out for Delivery');
    if (busy) p.status = 'On Delivery'; else if (p.status === 'On Delivery') p.status = 'Available';
  });
}
const remove = (type, id) => modal('<h3>Delete this record?</h3><p>This cannot be undone.</p>', () => {
  db[type] = db[type].filter(x => x.id !== id);
  if (type === 'orders') { db.payments = db.payments.filter(p => p.order !== id); freePartners(); }
  save(); render(); toast('Deleted');
});

/* ---------- Views ---------- */
function crud(type) {
  const q = $('#search').value.toLowerCase();
  const list = db[type].filter(x => Object.values(x).join(' ').toLowerCase().includes(q) && (!filter || x.status === filter));
  const statuses = [...new Set(db[type].map(x => x.status).filter(Boolean))];
  const cols = { orders: 'id,customer,restaurant,items,amount,partner,status', payments: 'order,customer,amount,method,status,date' }[type]?.split(',') || forms[type].map(f => f[0]);
  const cell = (x, k) => k === 'status' ? `<span class="tag">${esc(x[k])}</span>` : k === 'amount' ? money(x[k]) : k === 'stars' ? '★'.repeat(x[k]) + '☆'.repeat(5 - x[k]) : esc(x[k] || '—');
  const btn = (act, id, label) => `<button class="btn sm ${act === 'del' ? 'ghost' : ''}" data-act="${act}" data-id="${id}">${label}</button>`;
  return `<div class="tools">${forms[type].length && canEdit(type) ? btn('add', 0, '+ Add') : ''}
    ${statuses.length ? `<select id="filter" aria-label="Filter by status"><option value="">All statuses</option>${statuses.map(s => `<option ${s === filter ? 'selected' : ''}>${s}</option>`).join('')}</select>` : ''}</div>` +
    table([...cols.map(c => c[0].toUpperCase() + c.slice(1)), 'Actions'], list.map(x => `<tr>${cols.map(k => `<td>${cell(x, k)}</td>`).join('')}<td>${
      (type === 'customers' ? btn('history', x.id, 'Order history') : '') +
      (!canEdit(type) ? '' : type === 'payments' ? (x.status === 'Paid' ? btn('refund', x.id, 'Refund') : '—') : (type === 'reviews' ? '' : btn('edit', x.id, 'Edit')) + btn('del', x.id, 'Delete'))
    }</td></tr>`));
}
const views = {
  dashboard: () => stats([['Total orders', db.orders.length], ['Total revenue', money(revenue())], ['Active deliveries', db.orders.filter(o => o.status === 'Out for Delivery').length], ['Total customers', db.customers.length]]) +
    `<div class="grid">${bars('Order statistics', byStatus())}${bars('Revenue by month', monthly(), money)}${bars('Delivered orders by partner', performance())}</div><h3>Recent orders</h3>` +
    table(['ID','Customer','Amount','Status'], db.orders.slice(-5).reverse().map(o => `<tr><td>${o.id}</td><td>${esc(o.customer)}</td><td>${money(o.amount)}</td><td>${o.status}</td></tr>`)),
  tracking: () => {
    const o = db.orders.find(x => x.id === trackId) || db.orders.find(x => x.status === 'Out for Delivery') || db.orders[0];
    if (!o) return '<div class="card">No orders to track yet.</div>';
    trackId = o.id;
    const step = STAT.indexOf(o.status), p = db.partners.find(x => x.name === o.partner);
    return `<div class="tools"><select id="pick" aria-label="Order">${db.orders.map(x => `<option value="${x.id}" ${x.id === o.id ? 'selected' : ''}>#${x.id} ${esc(x.customer)}</option>`).join('')}</select>
      <button class="btn" data-act="sim">${timer ? 'Stop simulation' : 'Start simulation'}</button></div>
      <div class="grid"><div class="card"><h3>${o.status}</h3><ul class="timeline">${(step === 4 ? ['Cancelled'] : STAT.slice(0, 4)).map((s, i) => `<li class="${i <= step || step === 4 ? 'done' : ''}">${s}</li>`).join('')}</ul></div>
      <div class="card"><h3>Estimated delivery</h3><p>${['35-45 minutes','25-30 minutes','10-15 minutes','Delivered','Cancelled'][step]}</p><h3>Delivery partner</h3><p>${p ? `${esc(p.name)}<br>${esc(p.phone)}<br>${esc(p.vehicle)}, ★ ${p.rating}` : 'Not assigned yet'}</p></div></div>`;
  },
  routes: () => {
    // Simulated map: each address gets a stable point, then the nearest stop is visited next.
    const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100003, 7);
    let left = db.orders.filter(o => !['Delivered','Cancelled'].includes(o.status)).map(o => ({ ...o, x: 60 + hash(o.address) % 480, y: 30 + hash(o.address + 'y') % 240 }));
    let at = { x: 30, y: 150 }, total = 0; const path = [];
    const far = s => Math.hypot(s.x - at.x, s.y - at.y);
    while (left.length) { left.sort((a, b) => far(a) - far(b)); const n = left.shift(); total += far(n) / 40; path.push(at = n); }
    return `<div class="card"><h3>Suggested route: ${path.length} stops, about ${total.toFixed(1)} km (simulated)</h3><svg class="map" viewBox="0 0 640 300"><polyline fill="none" stroke="#F97316" stroke-width="3" stroke-dasharray="8 5" points="30,150 ${path.map(s => `${s.x},${s.y}`).join(' ')}"/><circle cx="30" cy="150" r="10"/><text x="10" y="175">Hub</text>${path.map((s, i) => `<circle cx="${s.x}" cy="${s.y}" r="9" fill="#F97316"/><text x="${s.x + 12}" y="${s.y + 4}">${i + 1}. ${esc(s.address)}</text>`).join('')}</svg></div>` +
      table(['Stop','Address','Customer','Partner'], path.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.address)}</td><td>${esc(s.customer)}</td><td>${esc(s.partner || 'Unassigned')}</td></tr>`));
  },
  reports: () => `<div class="tools">${['orders','revenue','performance','monthly'].map(r => `<button class="btn" data-act="csv" data-id="${r}">Export ${r} CSV</button>`).join('')}</div>` +
    stats([['Total orders', db.orders.length], ['Revenue', money(revenue())], ['Delivery success', Math.round(db.orders.filter(o => o.status === 'Delivered').length / (db.orders.length || 1) * 100) + '%']]) +
    bars('Orders by status', byStatus()) + bars('Monthly revenue', monthly(), money) + bars('Delivery performance', performance())
};
function exportCSV(kind) {
  const data = { orders: [['ID','Customer','Restaurant','Amount','Status','Date'], ...db.orders.map(o => [o.id,o.customer,o.restaurant,o.amount,o.status,o.date])], revenue: [['Order','Method','Amount','Status'], ...db.payments.map(p => [p.order,p.method,p.amount,p.status])], performance: [['Partner','Delivered'], ...performance()], monthly: [['Month','Revenue'], ...monthly()] }[kind];
  // Prefix formula characters so spreadsheets treat them as text
  const csv = data.map(r => r.map(c => `"${String(c).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `${kind}-report.csv`; a.click();
  toast('Report exported');
}
function render() {
  $('#auth').hidden = !!user; $('#app').hidden = !user;
  if (!user) return;
  const allowed = ACCESS[user.role], hash = location.hash.slice(1);
  view = allowed.includes(hash) ? hash : allowed[0];
  $('#nav').innerHTML = allowed.map(v => `<a href="#${v}" class="${v === view ? 'on' : ''}">${TITLES[v]}</a>`).join('');
  $('#profile').textContent = `👤 ${user.name} (${user.role})`;
  $('#view').innerHTML = `<h1>${TITLES[view]}</h1>` + (views[view] ? views[view]() : crud(view));
}

/* ---------- Events ---------- */
function stopSim() { clearInterval(timer); timer = null; }
function simulate() {
  if (timer) { stopSim(); return render(); }
  timer = setInterval(() => {
    const o = db.orders.find(x => x.id === trackId);
    const next = o && STAT[STAT.indexOf(o.status) + 1];
    if (!next || next === 'Cancelled' || o.status === 'Cancelled') { stopSim(); return render(); }
    if (next === 'Out for Delivery' && !o.partner) {
      const p = db.partners.find(x => x.status === 'Available');
      if (!p) { stopSim(); toast('No partner is available', true); return render(); }
      o.partner = p.name;
    }
    o.status = next; syncOrder(o); save(); render(); toast(`Order #${o.id}: ${next}`);
  }, 3000);
  render();
}
$('#view').onclick = e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const { act } = b.dataset, id = Number(b.dataset.id);
  if (act === 'add') edit(view);
  if (act === 'edit') edit(view, id);
  if (act === 'del') remove(view, id);
  if (act === 'sim') simulate();
  if (act === 'csv') exportCSV(b.dataset.id);
  if (act === 'refund') modal('<h3>Refund this payment?</h3>', () => { db.payments.find(p => p.id === id).status = 'Refunded'; save(); render(); toast('Refund simulated'); });
  if (act === 'history') {
    const c = db.customers.find(x => x.id === id);
    modal(`<h3>${esc(c.name)}'s orders</h3>${db.orders.filter(o => o.customer === c.name).map(o => `<p>#${o.id} ${esc(o.items)}, ${money(o.amount)}, ${o.status}</p>`).join('') || '<p>No orders yet.</p>'}`);
  }
};
$('#view').onchange = e => {
  if (e.target.id === 'filter') { filter = e.target.value; render(); }
  if (e.target.id === 'pick') { stopSim(); trackId = Number(e.target.value); render(); }
};
$('#search').oninput = () => {
  render();
  const q = $('#search').value.toLowerCase();
  if (views[view]) document.querySelectorAll('#view tbody tr').forEach(r => r.hidden = !r.textContent.toLowerCase().includes(q));
};
window.onhashchange = () => { stopSim(); filter = ''; $('#search').value = ''; $('#sidebar').classList.remove('open'); render(); };
$('#menu').onclick = () => $('#sidebar').classList.toggle('open');
$('#theme').onclick = () => store('dp_dark', document.body.classList.toggle('dark'));
$('#logout').onclick = () => { stopSim(); user = null; store('dp_user', null); location.hash = ''; render(); };

/* ---------- Simulated authentication (NOT secure) ---------- */
let registering = false;
const demo = ['admin','restaurant','partner','customer'].map((n, i) => ({ name: 'Demo ' + n, email: n + '@demo.com', password: 'demo123', role: ['Admin','Restaurant','Delivery Partner','Customer'][i] }));
const form = $('#authForm');
$('#authSwitch').onclick = () => {
  registering = !registering;
  form.elements.name.hidden = form.elements.role.hidden = !registering;
  form.elements.name.required = registering;
  form.querySelector('button').textContent = registering ? 'Register' : 'Log in';
  $('#authSwitch').textContent = registering ? 'I already have an account' : 'Create an account';
};
form.onsubmit = e => {
  e.preventDefault();
  const v = Object.fromEntries(new FormData(form)), users = load('dp_users', demo);
  v.email = v.email.toLowerCase();
  let found = users.find(u => u.email === v.email);
  if (registering) {
    if (found) return toast('That email is already registered', true);
    if (!v.name.trim()) return toast('Enter your name', true);
    users.push(found = v); store('dp_users', users);
  } else if (!found || found.password !== v.password) return toast('Wrong email or password', true);
  user = { name: found.name, role: found.role }; store('dp_user', user);
  form.reset(); render(); toast('Welcome, ' + user.name);
};
if (load('dp_dark', false)) document.body.classList.add('dark');
render();