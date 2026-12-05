// SevaSetu backend: Express REST API (MongoDB) + serves the frontend from /public
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const { db, init, nextId } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || 'change-this-secret-in-production';
const SLOTS = ['09:00 AM – 11:00 AM', '11:00 AM – 01:00 PM', '02:00 PM – 04:00 PM', '04:00 PM – 06:00 PM', '06:00 PM – 08:00 PM'];
const NO_OID = { projection: { _id: 0 } };

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- helpers ----------
const sign = (u) => jwt.sign({ id: u.id, role: u.role, name: u.name }, SECRET, { expiresIn: '7d' });
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
// wrap async handlers so errors become 500 responses instead of crashing
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch((e) => { console.error(e); res.status(500).json({ error: 'Server error' }); });

function auth(roles = []) {
  return (req, res, next) => {
    const h = req.headers.authorization || '';
    try {
      req.user = jwt.verify(h.replace('Bearer ', ''), SECRET);
    } catch {
      return res.status(401).json({ error: 'Please login first' });
    }
    if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ error: 'Not allowed' });
    next();
  };
}

// ---------- auth ----------
app.post('/api/register', wrap(async (req, res) => {
  const { name, email, phone, password, role, business, category_id, city, rate } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'Name, email and password are required' });
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  if (!['customer', 'provider'].includes(role)) return res.status(400).json({ error: 'Invalid role' });
  if (role === 'provider' && (!business || !category_id || !city || !rate))
    return res.status(400).json({ error: 'Enter business name, category, city and rate' });
  if (await db.users.findOne({ email: email.toLowerCase() }))
    return res.status(409).json({ error: 'This email is already registered' });

  const user = {
    id: await nextId('users'), name: name.trim(), email: email.toLowerCase(), phone: phone || '',
    password: bcrypt.hashSync(password, 10), role, created_at: new Date().toISOString(),
  };
  try {
    await db.users.insertOne({ ...user });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'This email is already registered' });
    throw e;
  }
  if (role === 'provider') {
    try {
      await db.providers.insertOne({
        id: await nextId('providers'), user_id: user.id, category_id: Number(category_id),
        business_name: business.trim(), bio: 'New provider on SevaSetu.', experience: 0,
        rate: Number(rate), city: city.trim(), rating: 0, jobs: 0, verified: true,
      });
    } catch (e) {
      await db.users.deleteOne({ id: user.id }); // roll back so the email isn't left half-registered
      throw e;
    }
  }
  res.json({ token: sign(user), user: publicUser(user) });
}));

app.post('/api/login', wrap(async (req, res) => {
  const { email, password, role } = req.body;
  const user = await db.users.findOne({ email: String(email || '').toLowerCase() });
  if (!user || !bcrypt.compareSync(password || '', user.password))
    return res.status(401).json({ error: 'Incorrect email or password' });
  if (user.role !== role)
    return res.status(403).json({ error: `This is a ${user.role} account. Select that option above.` });
  res.json({ token: sign(user), user: publicUser(user) });
}));

// ---------- public data ----------
app.get('/api/categories', wrap(async (_req, res) =>
  res.json(await db.categories.find({}, NO_OID).sort({ id: 1 }).toArray())));

app.get('/api/cities', wrap(async (_req, res) =>
  res.json((await db.providers.distinct('city', { verified: true })).sort())));

app.get('/api/providers', wrap(async (req, res) => {
  const { q = '', cat = '', city = '' } = req.query;
  const filter = { verified: true };
  if (cat !== '') filter.category_id = Number(cat);
  if (city !== '') filter.city = String(city);

  const cats = new Map((await db.categories.find({}, NO_OID).toArray()).map((c) => [c.id, c]));
  const needle = String(q).toLowerCase();
  const rows = (await db.providers.find(filter, NO_OID).sort({ rating: -1, jobs: -1 }).toArray())
    .map((p) => ({ ...p, category: cats.get(p.category_id)?.name, icon: cats.get(p.category_id)?.icon }))
    .filter((p) => `${p.business_name} ${p.bio} ${p.category}`.toLowerCase().includes(needle));
  res.json(rows);
}));

// ---------- bookings ----------
app.post('/api/bookings', auth(['customer']), wrap(async (req, res) => {
  const { provider_id, date, slot, address, problem } = req.body;
  if (!provider_id || !date || !slot || !address || !problem) return res.status(400).json({ error: 'Please fill all fields' });
  if (!SLOTS.includes(slot)) return res.status(400).json({ error: 'Invalid time slot' });
  if (date < new Date().toISOString().slice(0, 10)) return res.status(400).json({ error: 'Choose a future date' });
  const p = await db.providers.findOne({ id: Number(provider_id), verified: true });
  if (!p) return res.status(404).json({ error: 'Provider not found' });
  const id = await nextId('bookings');
  await db.bookings.insertOne({
    id, customer_id: req.user.id, provider_id: p.id, date, slot, address, problem,
    amount: p.rate, status: 'Pending', created_at: new Date().toISOString(),
  });
  res.json({ id });
}));

app.get('/api/bookings', auth(), wrap(async (req, res) => {
  const { role, id } = req.user;
  let filter = {};
  if (role === 'customer') filter = { customer_id: id };
  else if (role === 'provider') {
    const mine = await db.providers.find({ user_id: id }, { projection: { id: 1, _id: 0 } }).toArray();
    filter = { provider_id: { $in: mine.map((p) => p.id) } };
  }
  const bookings = await db.bookings.find(filter, NO_OID).sort({ id: -1 }).toArray();

  const provs = new Map((await db.providers.find({ id: { $in: [...new Set(bookings.map((b) => b.provider_id))] } }, NO_OID).toArray()).map((p) => [p.id, p]));
  const cats = new Map((await db.categories.find({}, NO_OID).toArray()).map((c) => [c.id, c]));
  const users = new Map((await db.users.find({ id: { $in: [...new Set(bookings.map((b) => b.customer_id))] } }, NO_OID).toArray()).map((u) => [u.id, u]));

  res.json(bookings.map((b) => ({
    ...b,
    business_name: provs.get(b.provider_id)?.business_name,
    category: cats.get(provs.get(b.provider_id)?.category_id)?.name,
    customer_name: users.get(b.customer_id)?.name,
  })));
}));

// Allowed status changes: who can move a booking from -> to
const RULES = {
  customer: { Pending: ['Cancelled'], Accepted: ['Cancelled'] },
  provider: { Pending: ['Accepted', 'Rejected'], Accepted: ['Completed'] },
};
app.patch('/api/bookings/:id/status', auth(['customer', 'provider']), wrap(async (req, res) => {
  const b = await db.bookings.findOne({ id: Number(req.params.id) });
  if (!b) return res.status(404).json({ error: 'Booking not found' });
  const prov = await db.providers.findOne({ id: b.provider_id });
  const owner = req.user.role === 'customer' ? b.customer_id : prov?.user_id;
  if (owner !== req.user.id) return res.status(403).json({ error: 'Not your booking' });
  const next = req.body.status;
  if (!(RULES[req.user.role][b.status] || []).includes(next)) return res.status(400).json({ error: `Cannot change ${b.status} to ${next}` });
  // conditional update guards against double-clicks / races (status must still be what we validated)
  const r = await db.bookings.updateOne({ id: b.id, status: b.status }, { $set: { status: next } });
  if (!r.modifiedCount) return res.status(409).json({ error: 'Booking was just updated, please refresh' });
  if (next === 'Completed') await db.providers.updateOne({ id: b.provider_id }, { $inc: { jobs: 1 } });
  res.json({ ok: true });
}));

// ---------- admin ----------
app.get('/api/admin/stats', auth(['admin']), wrap(async (_req, res) => {
  const [users, providers, bookings, pending, completed] = await Promise.all([
    db.users.countDocuments({ role: { $ne: 'admin' } }),
    db.providers.countDocuments(),
    db.bookings.countDocuments(),
    db.bookings.countDocuments({ status: 'Pending' }),
    db.bookings.countDocuments({ status: 'Completed' }),
  ]);
  res.json({ users, providers, bookings, pending, completed });
}));
app.get('/api/admin/providers', auth(['admin']), wrap(async (_req, res) => {
  const cats = new Map((await db.categories.find({}, NO_OID).toArray()).map((c) => [c.id, c]));
  const rows = await db.providers.find({}, NO_OID).sort({ id: 1 }).toArray();
  res.json(rows.map((p) => ({ ...p, category: cats.get(p.category_id)?.name })));
}));
app.patch('/api/admin/providers/:id/verify', auth(['admin']), wrap(async (req, res) => {
  await db.providers.updateOne({ id: Number(req.params.id) }, { $set: { verified: !!req.body.verified } });
  res.json({ ok: true });
}));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

init()
  .then(() => app.listen(PORT, () => console.log(`SevaSetu running at http://localhost:${PORT}`)))
  .catch((e) => { console.error('Could not connect to MongoDB:', e.message); process.exit(1); });
