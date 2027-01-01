const $ = id => document.getElementById(id);
const form = $('form'), authForm = $('auth'), month = $('month');
const now = new Date();
const today = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const colors = ['#0f766e','#e09f3e','#335c67','#9e2a2b','#7b6d8d','#5b8c5a','#8d99ae'];
let editing = null, charts = [];

async function api(url, method = 'GET', body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = r.status === 204 ? null : await r.json();
  if (!r.ok) {
    if (r.status === 401 && !$('app').hidden) showLogin();
    throw new Error(data.error);
  }
  return data;
}
const say = text => { $('message').textContent = text; };
const el = (tag, text, props) => Object.assign(document.createElement(tag), { textContent: text }, props);

function reset() {
  editing = null;
  form.reset();
  form.date.value = today;
  $('save').textContent = 'Add expense';
}
function showLogin() {
  $('app').hidden = true;
  authForm.hidden = false;
  $('list').replaceChildren();
}
function showApp(user) {
  authForm.hidden = true;
  authForm.reset();
  $('app').hidden = false;
  $('who').textContent = user.username;
  month.value = today.slice(0, 7);
  reset();
  load();
}
function draw(s) {
  if (!window.Chart) return say('Charts need an internet connection.');
  charts.forEach(c => c.destroy());
  charts = [
    new Chart($('pie'), { type: 'pie',
      data: { labels: s.categories.map(c => c.name), datasets: [{ data: s.categories.map(c => c.total), backgroundColor: colors }] },
      options: { maintainAspectRatio: false } }),
    new Chart($('trend'), { type: 'bar',
      data: { labels: s.trend.map(t => t.month), datasets: [{ label: 'Spent', data: s.trend.map(t => t.total), backgroundColor: colors[0] }] },
      options: { scales: { y: { beginAtZero: true } } } })
  ];
}
function row(x) {
  const li = el('li', ''), name = el('span', x.title);
  name.append(el('small', `${x.category}, ${x.date}`));
  li.append(name, el('b', x.amount.toFixed(2)),
    el('button', 'Edit', { onclick: () => {
      editing = x._id;
      for (const k of ['title','amount','category','date']) form[k].value = x[k];
      $('save').textContent = 'Save changes';
      form.title.focus();
    } }),
    el('button', 'Delete', { onclick: async () => {
      if (!confirm(`Delete "${x.title}"?`)) return;
      try { await api('/api/expenses/' + x._id, 'DELETE'); reset(); load(); }
      catch (e) { say(e.message); }
    } }));
  return li;
}
async function load() {
  say('');
  try {
    const items = await api('/api/expenses?month=' + month.value);
    $('list').replaceChildren(...items.map(row));
    if (!items.length) say('No expenses this month.');
    const s = await api('/api/summary?month=' + month.value);
    $('total').textContent = s.total.toFixed(2);
    draw(s);
  } catch (e) { say(e.message); }
}
authForm.onsubmit = async e => {
  e.preventDefault();
  const action = e.submitter?.value || 'login';
  try { showApp(await api('/api/' + action, 'POST', Object.fromEntries(new FormData(authForm)))); }
  catch (err) { say(err.message); }
};
form.onsubmit = async e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  try {
    await api('/api/expenses' + (editing ? '/' + editing : ''), editing ? 'PUT' : 'POST', data);
    month.value = data.date.slice(0, 7);
    reset();
    load();
  } catch (err) { say(err.message); }
};
$('logout').onclick = async () => { await api('/api/logout', 'POST'); showLogin(); say(''); };
month.onchange = load;
api('/api/me').then(showApp).catch(showLogin);