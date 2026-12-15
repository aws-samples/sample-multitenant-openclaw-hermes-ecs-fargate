// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// OpenClaw + Hermes Workshop - vanilla JS single page app (no build step).
//
// All dynamic content is written with textContent and DOM nodes (never as
// markup strings), so a user name or any other server value cannot inject HTML.
const API = '/api';
let token = localStorage.getItem('token') || '';
let currentUser = null;
let oidcEnabled = false;
let oidcLoginUrl = '';
let activeTab = 'tabSlots'; // a slow response must not overwrite a panel the admin has already left

// Handle OIDC callback - token is in URL hash
(function checkOidcCallback() {
  const hash = window.location.hash;
  if (hash.startsWith('#token=')) {
    token = hash.substring(7);
    localStorage.setItem('token', token);
    history.replaceState(null, '', '/');
  }
})();

function qs(sel) { return document.querySelector(sel); }

// h('div', {class: 'card'}, child, 'text', ...) builds a DOM element.
// Attributes go through setAttribute; 'on*' keys are event handlers; strings
// become text nodes. A link target is only accepted if it is http(s) or a
// same-origin path.
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'href') el.setAttribute('href', safeUrl(v));
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

function safeUrl(u) {
  const s = String(u);
  return (/^https?:\/\//i.test(s) || s.startsWith('/')) ? s : '#';
}

function mount(target, ...nodes) { target.replaceChildren(...nodes); }
function app() { return qs('#app'); }
function api(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (token) opts.headers['Authorization'] = `Bearer ${token}`;
  if (body) opts.body = JSON.stringify(body);
  return fetch(`${API}${path}`, opts).then(async r => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.detail || `HTTP ${r.status}`);
    return data;
  });
}

function showError(el, message) {
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
}

// -- Render functions --

function ssoBlock(orText) {
  if (!oidcEnabled) return null;
  return [
    h('a', { href: oidcLoginUrl, class: 'sso-btn' }, 'SSO Login'),
    h('div', { class: 'sso-or' }, orText),
  ];
}

function renderLogin() {
  mount(app(), h('div', { class: 'card' },
    h('h2', {}, 'Login'),
    h('div', { id: 'error', class: 'error hidden' }),
    ssoBlock('or login with username/password'),
    h('input', { id: 'username', placeholder: 'Username', autocomplete: 'username' }),
    h('input', {
      id: 'password', type: 'password', placeholder: 'Password', autocomplete: 'current-password',
      onkeydown: e => { if (e.key === 'Enter') doLogin(); },
    }),
    h('button', { id: 'loginBtn', onclick: doLogin }, 'Login'),
    h('div', { class: 'link-row' },
      h('a', { id: 'toRegister', onclick: renderRegister }, "Don't have an account? Register")),
  ));
}

function renderRegister() {
  mount(app(), h('div', { class: 'card' },
    h('h2', {}, 'Register'),
    h('div', { id: 'error', class: 'error hidden' }),
    ssoBlock('or register with username/password'),
    h('input', { id: 'username', placeholder: 'Choose a username', autocomplete: 'username' }),
    h('input', {
      id: 'password', type: 'password', placeholder: 'Choose a password', autocomplete: 'new-password',
      onkeydown: e => { if (e.key === 'Enter') doRegister(); },
    }),
    h('button', { id: 'registerBtn', onclick: doRegister }, 'Register & Get Your Instance'),
    h('div', { class: 'link-row' },
      h('a', { id: 'toLogin', onclick: renderLogin }, 'Already have an account? Login')),
  ));
}

function instanceCards(inst) {
  const openclaw = h('div', { class: 'instance-card' },
    h('p', { class: 'agent-title agent-openclaw' }, '\u{1F99E} OpenClaw Agent'),
    h('p', { class: 'mt10' }, h('strong', {}, 'Slot: '), inst.slot_id),
    h('p', { class: 'mt8' }, h('strong', {}, 'Control UI:')),
    h('p', {}, h('a', { href: inst.access_url, target: '_blank', rel: 'noopener noreferrer' }, 'Open OpenClaw Control UI')),
    h('p', { class: 'mt8' }, h('strong', {}, 'Gateway Token:')),
    h('div', { class: 'token-box' }, inst.gateway_token),
    h('p', { class: 'hint mt12' }, 'Open the Control UI in a new tab to chat with the agent.'),
  );
  const hermes = h('div', { class: 'instance-card hermes-card' },
    h('p', { class: 'agent-title agent-hermes' }, '\u{1F916} Hermes Agent'),
    h('p', { class: 'mt10' }, h('strong', {}, 'Slot: '), inst.slot_id),
    h('p', { class: 'mt8' }, h('strong', {}, 'Web UI:')),
    h('p', {}, h('a', { href: `/h/${encodeURIComponent(inst.slot_id)}/`, target: '_blank', rel: 'noopener noreferrer' }, 'Open Hermes Web UI')),
    h('p', { class: 'mt8' }, h('strong', {}, 'Web UI Password:')),
    h('div', { class: 'token-box' }, inst.gateway_token),
    h('p', { class: 'mt8' }, h('strong', {}, 'Feishu connection (optional):')),
    h('p', { class: 'hint' }, 'Run ',
      h('code', { class: 'inline-code' }, 'bash scripts/configure-feishu-hermes.sh'),
      ' in a terminal to connect a Feishu bot.'),
  );
  return [openclaw, hermes];
}

function renderDashboard() {
  const u = currentUser;
  const inst = u.instance;
  const isAdmin = u.role === 'admin';

  const body = inst
    ? instanceCards(inst)
    : [
      h('button', { id: 'assignBtn', onclick: doAssign }, '\u{1F680} Get My Instance'),
      h('div', { id: 'assignError', class: 'error hidden mt12' }),
    ];

  const nodes = [h('div', { class: 'card' },
    h('div', { class: 'row-between' },
      h('h2', {}, `Welcome, ${u.username}`),
      h('a', { id: 'logoutBtn', class: 'logout', onclick: doLogout }, 'Logout')),
    body,
  )];

  if (isAdmin) {
    nodes.push(h('div', { class: 'card mt20' },
      h('h2', {}, 'Admin Panel'),
      h('div', { class: 'tabs' },
        h('div', { class: 'tab active', id: 'tabSlots', onclick: () => { setActiveTab('tabSlots'); loadSlots(); } }, 'Slots'),
        h('div', { class: 'tab', id: 'tabUsers', onclick: () => { setActiveTab('tabUsers'); loadUsers(); } }, 'Users'),
        h('div', { class: 'tab', id: 'tabBatch', onclick: () => { setActiveTab('tabBatch'); renderBatch(); } }, 'Batch Create')),
      h('div', { id: 'adminContent' }),
    ));
  }
  activeTab = 'tabSlots';
  mount(app(), ...nodes);
  if (isAdmin) loadSlots();
}

function setActiveTab(id) {
  activeTab = id;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  qs(`#${id}`).classList.add('active');
}

function table(headers, rows) {
  return h('table', { class: 'admin-table' },
    h('tr', {}, headers.map(t => h('th', {}, t))),
    rows.map(cells => h('tr', {}, cells.map(c => h('td', {}, c)))));
}

function openLink(url) {
  return url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Open') : '-';
}

// -- Admin panel sub-views --

async function loadSlots() {
  const box = qs('#adminContent');
  try {
    const slots = await api('GET', '/tenants');
    if (activeTab !== 'tabSlots') return;
    const rows = slots.map(s => [
      s.slot_id,
      h('span', { class: `badge badge-${String(s.status).replace(/[^a-z-]/gi, '')}` }, s.status),
      s.assigned_username || '-',
      h('span', { class: 'small' }, s.gateway_token ? s.gateway_token.substring(0, 12) + '...' : '-'),
    ]);
    mount(box,
      table(['Slot', 'Status', 'User', 'Token'], rows),
      h('p', { class: 'hint mt12' },
        `${slots.filter(s => s.status === 'available').length} available / ${slots.length} total`));
  } catch (e) {
    if (activeTab === 'tabSlots') mount(box, h('p', { class: 'error' }, e.message));
  }
}

async function loadUsers() {
  const box = qs('#adminContent');
  try {
    const users = await api('GET', '/tenants/users');
    if (activeTab !== 'tabUsers') return;
    const rows = users.map(u => [
      u.username, u.role, u.slot_id || '-', h('span', { class: 'small' }, openLink(u.access_url)),
    ]);
    mount(box, table(['Username', 'Role', 'Slot', 'Instance'], rows));
  } catch (e) {
    if (activeTab === 'tabUsers') mount(box, h('p', { class: 'error' }, e.message));
  }
}

function renderBatch() {
  mount(qs('#adminContent'),
    h('p', { class: 'hint mb12' }, 'Create multiple users and assign instances in one click.'),
    h('input', { id: 'batchCount', type: 'number', value: '10', min: '1', max: '50', placeholder: 'Number of users' }),
    h('input', { id: 'batchPrefix', value: 'user', placeholder: 'Username prefix (e.g. user -> user-01, user-02)' }),
    h('button', { id: 'batchBtn', onclick: doBatch }, 'Create Users & Assign'),
    h('div', { id: 'batchResult', class: 'mt16' }),
  );
}

// CSV cells that start with = + - @ are prefixed with a quote so a spreadsheet
// does not run them as a formula; quotes and separators are escaped.
function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function doBatch() {
  const count = parseInt(qs('#batchCount').value, 10) || 10;
  const prefix = qs('#batchPrefix').value || 'user';
  const btn = qs('#batchBtn');
  const out = qs('#batchResult');
  btn.disabled = true;
  btn.textContent = 'Creating...';
  try {
    const result = await api('POST', '/tenants/batch', { count, username_prefix: prefix });
    const rows = result.created.map(c => [
      c.username, c.password, c.slot_id || '-',
      h('span', { class: 'small' }, c.access_url ? openLink(c.access_url) : (c.error || '-')),
    ]);
    const csv = ['username,password,slot_id,access_url,gateway_token']
      .concat(result.created.map(c =>
        [c.username, c.password, c.slot_id, c.access_url, c.gateway_token || ''].map(csvCell).join(',')))
      .join('\n');
    mount(out,
      h('p', { class: 'success' }, `Created ${result.created.length} users`),
      table(['Username', 'Password', 'Slot', 'Instance'], rows),
      h('button', {
        class: 'btn-secondary mt12', id: 'downloadCsv',
        onclick: () => {
          const blob = new Blob([csv], { type: 'text/csv' });
          // A blob: URL made here from our own data; h() would rewrite it, so build the link by hand.
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'workshop-users.csv';
          a.click();
          URL.revokeObjectURL(a.href);
        },
      }, 'Download CSV'));
  } catch (e) {
    mount(out, h('p', { class: 'error' }, e.message));
  }
  btn.disabled = false;
  btn.textContent = 'Create Users & Assign';
}

// -- Actions --

async function doLogin() {
  const username = qs('#username').value.trim();
  const password = qs('#password').value;
  try {
    const data = await api('POST', '/login', { username, password });
    token = data.token;
    localStorage.setItem('token', token);
    await loadMe();
  } catch (e) {
    showError(qs('#error'), e.message);
  }
}

async function doRegister() {
  const username = qs('#username').value.trim();
  const password = qs('#password').value;
  try {
    const data = await api('POST', '/register', { username, password });
    token = data.token;
    localStorage.setItem('token', token);
    await loadMe();
  } catch (e) {
    showError(qs('#error'), e.message);
  }
}

async function doAssign() {
  const btn = qs('#assignBtn');
  btn.disabled = true;
  btn.textContent = 'Assigning...';
  try {
    await api('POST', '/assign');
    await loadMe();
  } catch (e) {
    showError(qs('#assignError'), e.message);
    btn.disabled = false;
    btn.textContent = '\u{1F680} Get My Instance';
  }
}

function doLogout() {
  token = '';
  currentUser = null;
  localStorage.removeItem('token');
  renderLogin();
}

async function loadMe() {
  try {
    currentUser = await api('GET', '/me');
    renderDashboard();
  } catch {
    token = '';
    localStorage.removeItem('token');
    renderLogin();
  }
}

// -- Init --
async function init() {
  // Check if OIDC is available
  try {
    const cfg = await fetch(`${API}/auth/oidc/config`).then(r => r.json());
    oidcEnabled = cfg.enabled;
    oidcLoginUrl = cfg.login_url || '';
  } catch { /* OIDC not available, use password login */ }

  if (token) { loadMe(); } else { renderLogin(); }
}
init();
