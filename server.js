require('dotenv').config({ path: __dirname + '/../.env' });
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const mongoose = require('mongoose');
const path = require('path');

const User = mongoose.model('User', new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true }
}));
const Expense = mongoose.model('Expense', new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  title: { type: String, required: true, trim: true, maxlength: 80 },
  amount: { type: Number, required: true, min: 0.01 },
  category: { type: String, required: true, enum: ['Food','Transport','Housing','Bills','Shopping','Health','Other'] },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }
}), 'expenses');

const app = express();
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 86400000 }
}));
app.use(express.static(path.join(__dirname, '../public')));

const wrap = fn => (req, res) => fn(req, res).catch(e =>
  res.status(['ValidationError','CastError'].includes(e.name) ? 400 : 500).json({ error: e.message }));
const auth = (req, res, next) =>
  req.session.userId ? next() : res.status(401).json({ error: 'Please log in.' });
const pick = ({ title, amount, category, date }) => ({ title, amount, category, date });

function signIn(req, res, user) {
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Login failed.' });
    req.session.userId = String(user._id);
    req.session.username = user.username;
    res.json({ username: user.username });
  });
}
function credentials(body) {
  const { username, password } = body || {};
  if (typeof username !== 'string' || typeof password !== 'string') return null;
  return { username: username.trim().toLowerCase(), password };
}

app.post('/api/register', wrap(async (req, res) => {
  const c = credentials(req.body);
  if (!c || c.username.length < 3 || c.password.length < 6)
    return res.status(400).json({ error: 'Username needs 3+ characters and password 6+.' });
  if (await User.exists({ username: c.username }))
    return res.status(409).json({ error: 'That username is taken.' });
  const first = (await User.countDocuments()) === 0;
  const user = await User.create({ username: c.username, password: await bcrypt.hash(c.password, 10) });
  // Expenses saved before login existed go to the first account
  if (first) await Expense.collection.updateMany({ userId: { $exists: false } }, { $set: { userId: user._id } });
  signIn(req, res, user);
}));
app.post('/api/login', wrap(async (req, res) => {
  const c = credentials(req.body);
  const user = c && await User.findOne({ username: c.username });
  if (!user || !(await bcrypt.compare(c.password, user.password)))
    return res.status(401).json({ error: 'Wrong username or password.' });
  signIn(req, res, user);
}));
app.post('/api/logout', (req, res) => req.session.destroy(() => res.status(204).end()));
app.get('/api/me', auth, (req, res) => res.json({ username: req.session.username }));

app.get('/api/expenses', auth, wrap(async (req, res) => {
  const filter = { userId: req.session.userId };
  if (/^\d{4}-\d{2}$/.test(req.query.month)) filter.date = new RegExp('^' + req.query.month);
  res.json(await Expense.find(filter).sort({ date: -1, _id: -1 }));
}));
app.post('/api/expenses', auth, wrap(async (req, res) =>
  res.status(201).json(await Expense.create({ ...pick(req.body), userId: req.session.userId }))));
app.put('/api/expenses/:id', auth, wrap(async (req, res) => {
  const doc = await Expense.findOneAndUpdate({ _id: req.params.id, userId: req.session.userId },
    pick(req.body), { new: true, runValidators: true });
  doc ? res.json(doc) : res.status(404).json({ error: 'Expense not found' });
}));
app.delete('/api/expenses/:id', auth, wrap(async (req, res) => {
  await Expense.findOneAndDelete({ _id: req.params.id, userId: req.session.userId });
  res.status(204).end();
}));
app.get('/api/summary', auth, async (req, res) => {
  try {
    const query = new URLSearchParams({ user: req.session.userId, month: req.query.month || '' });
    const r = await fetch(`${process.env.ANALYTICS_URL || 'http://127.0.0.1:5001'}/summary?${query}`);
    res.status(r.status).json(await r.json());
  } catch {
    res.status(503).json({ error: 'Start the Python analytics service to see totals.' });
  }
});

mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/expense_tracker')
  .then(() => app.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('http://localhost:' + (process.env.PORT || 3000))))
  .catch(e => { console.error('MongoDB connection failed:', e.message); process.exit(1); })
require('child_process')
  .spawn('python', [path.join(__dirname, '../analytics/app.py')], { stdio: 'inherit' })
  .on('error', e => console.error('Python did not start:', e.message));
  