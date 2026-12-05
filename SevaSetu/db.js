// Database setup: MongoDB. Collections, indexes and seed data are created automatically on first run.
// Connection string comes from MONGODB_URI (default: local MongoDB). Database name: MONGODB_DB (default: sevasetu).
require('dotenv').config();
const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');

const URI = process.env.MONGODB_URI;

if (!URI) {
    throw new Error("MONGODB_URI is missing");
}
const DB_NAME = process.env.MONGODB_DB || 'sevasetu';

const client = new MongoClient(URI);
const db = {};

// Numeric auto-increment ids (keeps the frontend/API identical to the old SQLite version)
async function nextId(name) {
  const r = await client.db(DB_NAME).collection('counters')
    .findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
  return r.seq;
}

async function init() {
  await client.connect();
  const d = client.db(DB_NAME);
  Object.assign(db, {
    users: d.collection('users'),
    categories: d.collection('categories'),
    providers: d.collection('providers'),
    bookings: d.collection('bookings'),
    counters: d.collection('counters'),
  });

  await db.users.createIndex({ email: 1 }, { unique: true });
  await db.users.createIndex({ id: 1 }, { unique: true });
  await db.categories.createIndex({ id: 1 }, { unique: true });
  await db.categories.createIndex({ name: 1 }, { unique: true });
  await db.providers.createIndex({ id: 1 }, { unique: true });
  await db.providers.createIndex({ user_id: 1 });
  await db.bookings.createIndex({ id: 1 }, { unique: true });
  await db.bookings.createIndex({ customer_id: 1 });
  await db.bookings.createIndex({ provider_id: 1 });

  // ---- Seed data (runs only when collections are empty) ----
  if ((await db.categories.countDocuments()) === 0) {
    const cats = [
      ['Electrician', '⚡', 199], ['Plumber', '🚰', 249], ['Mason', '🧱', 599],
      ['Carpenter', '🔨', 299], ['Painter', '🎨', 499], ['AC Repair', '❄️', 399],
      ['Home Cleaning', '✨', 799], ['Appliance Repair', '🧺', 299], ['Pest Control', '🐛', 699],
      ['Packers & Movers', '🚚', 1499], ['Gardening', '🌳', 349], ['Locksmith', '🔑', 249],
    ];
    await db.categories.insertMany(cats.map(([name, icon, base_price], i) => ({ id: i + 1, name, icon, base_price })));
    await db.counters.updateOne({ _id: 'categories' }, { $set: { seq: cats.length } }, { upsert: true });
  }

  if ((await db.providers.countDocuments()) === 0) {
    // [business, category_id, rate, city, experience, rating, jobs, bio]
    const provs = [
      ['Rajesh Rapid Electricals', 1, 249, 'Gurugram', 8, 5.0, 42, 'Wiring, inverter setup, MCB panels and lighting with full safety compliance.'],
      ['Verma Quick Plumbing', 2, 299, 'Delhi NCR', 10, 4.7, 65, 'Concealed leakage fixes, bathroom fittings, tank sensors and booster pumps.'],
      ['Yadav Civil & Tile Works', 3, 649, 'Delhi NCR', 15, 4.5, 48, 'Tile renovation, granite slabs, plaster patching and terrace waterproofing.'],
      ['Tiwari Fine Woodworks', 4, 349, 'Mumbai', 12, 4.6, 53, 'Modular kitchen repair, wardrobe channels and door lock fitting.'],
      ['Patel Royale Wall Finishes', 5, 549, 'Ahmedabad', 11, 4.8, 34, 'Dust-free sanding, premium emulsion, waterproof exterior coatings.'],
      ['CoolBreeze AC Care', 6, 449, 'Bengaluru', 7, 4.9, 88, 'Jet-pump servicing, gas charging and inverter PCB repair.'],
      ['SparkleHome Deep Hygiene', 7, 899, 'Gurugram', 5, 4.9, 39, 'Eco-friendly deep cleaning for 1-4 BHK, sofa and kitchen degreasing.'],
      ['Nair Appliance Clinic', 8, 329, 'Pune', 9, 4.7, 71, 'Same-day repair for washing machines, fridges and RO purifiers.'],
      ['ShieldGuard Herbal Pest Care', 9, 749, 'Hyderabad', 6, 4.8, 61, 'Odorless gel and spray treatments safe for kids and pets.'],
      ['Gill SafeShift Logistics', 10, 1599, 'Chandigarh', 9, 4.7, 94, 'Insured local shifting, fragile packing and furniture reassembly.'],
      ['GreenNest Lawn Care', 11, 399, 'Bengaluru', 6, 4.9, 44, 'Balcony gardens, lawn upkeep, organic fertilizer and pruning.'],
      ['24x7 Precision Lock & Key', 12, 299, 'Mumbai', 8, 4.8, 112, 'Non-destructive emergency opening and smart lock setup.'],
    ];
    await db.providers.insertMany(provs.map(([business_name, category_id, rate, city, experience, rating, jobs, bio], i) => ({
      id: i + 1, user_id: null, category_id, business_name, bio, experience, rate, city, rating, jobs, verified: true,
    })));
    await db.counters.updateOne({ _id: 'providers' }, { $set: { seq: provs.length } }, { upsert: true });
  }

  if (!(await db.users.findOne({ role: 'admin' }))) {
    await db.users.insertOne({
      id: await nextId('users'), name: 'Admin', email: 'admin@sevasetu.in', phone: '',
      password: bcrypt.hashSync('Password@123', 10), role: 'admin', created_at: new Date().toISOString(),
    });
  }
}

module.exports = { db, init, nextId, client };
