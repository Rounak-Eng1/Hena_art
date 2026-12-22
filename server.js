const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();
const express = require('express');
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const cloudinary = require('cloudinary').v2;
const jwt = require('jsonwebtoken');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'priya123';
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret-in-env';

if (!MONGO_URI) {
  console.error('❌ MONGO_URI missing hai. Apni .env file ya Render Environment Variables check karein.');
  process.exit(1);
}
if (!process.env.ADMIN_PASSWORD || !process.env.JWT_SECRET) {
  console.warn('⚠️  Warning: Default ADMIN_PASSWORD ya JWT_SECRET use ho raha hai. Deploy se pehle .env mein set karein.');
}

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

/* ---------- MongoDB Schemas ---------- */
const defaultSettings = {
  key: 'main',
  artistName: 'Priya Mehndi Art',
  tagline: 'Bridal • Party • Arabic • Rajasthani Henna',
  about: 'Namaste! Main Priya hu, 5+ saal se mehndi laga rahi hu. Har design aapki khushi ke hisaab se custom banta hai.',
  whatsapp: '919999999999',
  instagram: 'priya.mehndi',
  facebook: '',
  youtube: '',
  slots: ['10:00 AM', '12:00 PM', '02:00 PM', '04:00 PM', '06:00 PM'],
  profilePhoto: '',
  profilePhotoPublicId: ''
};

const Settings = mongoose.model('Settings', new mongoose.Schema({
  key: { type: String, unique: true, default: 'main' },
  artistName: String,
  tagline: String,
  about: String,
  whatsapp: String,
  instagram: String,
  facebook: String,
  youtube: String,
  slots: [String],
  profilePhoto: { type: String, default: '' },
  profilePhotoPublicId: { type: String, default: '' }
}));

const Gallery = mongoose.model('Gallery', new mongoose.Schema({
  url: { type: String, required: true },
  publicId: { type: String, required: true },
  caption: { type: String, default: '' },
  category: { type: String, default: 'Other' }
}, { timestamps: true }));

const Review = mongoose.model('Review', new mongoose.Schema({
  name: { type: String, required: true },
  text: { type: String, required: true },
  rating: { type: Number, min: 1, max: 5, default: 5 }
}, { timestamps: true }));

const bookingSchema = new mongoose.Schema({
  date: { type: String, required: true },
  slot: { type: String, required: true },
  name: { type: String, default: '' },
  phone: { type: String, default: '' },
  note: { type: String, default: '' }
}, { timestamps: true });
bookingSchema.index({ date: 1, slot: 1 }, { unique: true });
const Booking = mongoose.model('Booking', bookingSchema);

/* ---------- Helpers ---------- */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const toClient = (doc) => {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  obj.id = String(obj._id);
  delete obj._id;
  delete obj.__v;
  delete obj.publicId;
  return obj;
};

const toSettings = (doc) => {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  delete obj._id;
  delete obj.__v;
  delete obj.key;
  delete obj.profilePhotoPublicId;
  return obj;
};

async function getSettings() {
  let s = await Settings.findOne({ key: 'main' });
  if (!s) s = await Settings.create(defaultSettings);
  return s;
}

/* ---------- Cloudinary Upload (Memory -> Stream) ---------- */
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(ALLOWED.has(file.mimetype) ? null : new Error('Sirf JPG/PNG/WEBP allowed'), ALLOWED.has(file.mimetype))
});

function uploadToCloudinary(buffer, folder) {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    return Promise.reject(new Error('Cloudinary keys .env mein set nahi hain'));
  }
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        transformation: [{ width: 1400, crop: 'limit' }, { quality: 'auto', fetch_format: 'auto' }]
      },
      (err, result) => (err ? reject(err) : resolve(result))
    );
    stream.end(buffer);
  });
}

const destroyFromCloudinary = (publicId) => {
  if (!publicId) return Promise.resolve();
  return cloudinary.uploader.destroy(publicId).catch(() => {});
};

/* ---------- Express App & Security ---------- */
const app = express();
app.set('trust proxy', 1); // Render / reverse proxy ke liye zaroori
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Bahut zyada galat attempts. 15 minute baad try karein.' }
});

function auth(req, res, next) {
  const token = req.get('x-admin-token');
  if (!token) return res.status(401).json({ error: 'Login required' });
  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Session expire ho gaya, dobara login karein' });
  }
}

/* ---------- Health Check ---------- */
app.get('/health', (req, res) => {
  res.json({ ok: true, db: mongoose.connection.readyState === 1 });
});

/* ---------- Public API ---------- */
app.get('/api/public', asyncHandler(async (req, res) => {
  const [settings, gallery, reviews, bookings] = await Promise.all([
    getSettings(),
    Gallery.find().sort({ createdAt: -1 }),
    Review.find().sort({ createdAt: -1 }),
    Booking.find({}, { date: 1, slot: 1, _id: 0 })
  ]);
  res.json({
    settings: toSettings(settings),
    gallery: gallery.map(toClient),
    reviews: reviews.map(toClient),
    bookings
  });
}));

app.post('/api/login', loginLimiter, (req, res) => {
  const a = Buffer.from(String(req.body.password || ''));
  const b = Buffer.from(ADMIN_PASSWORD);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Galat password' });
  }
  const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token });
});

/* ---------- Admin API ---------- */
const admin = express.Router();
admin.use(auth);

admin.put('/settings', asyncHandler(async (req, res) => {
  const s = req.body || {};
  const str = (v, n = 300) => String(v ?? '').trim().slice(0, n);
  const clean = (v) => str(v, 60).replace(/^@/, '').replace(/^https?:\/\/[^/]+\//, '').replace(/\/$/, '');
  const current = await getSettings();

  const slots = (Array.isArray(s.slots) ? s.slots : []).map((x) => str(x, 20)).filter(Boolean).slice(0, 12);
  current.artistName = str(s.artistName, 80) || current.artistName;
  current.tagline = str(s.tagline, 150);
  current.about = str(s.about, 800);
  current.whatsapp = str(s.whatsapp, 20).replace(/\D/g, '');
  current.instagram = clean(s.instagram);
  current.facebook = clean(s.facebook);
  current.youtube = clean(s.youtube);
  current.slots = slots.length ? slots : defaultSettings.slots;

  await current.save();
  res.json(toSettings(current));
}));

admin.post('/profile-photo', upload.single('image'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Image chahiye' });
  const uploaded = await uploadToCloudinary(req.file.buffer, 'henna-site/profile');
  const current = await getSettings();
  await destroyFromCloudinary(current.profilePhotoPublicId);
  current.profilePhoto = uploaded.secure_url;
  current.profilePhotoPublicId = uploaded.public_id;
  await current.save();
  res.json({ profilePhoto: current.profilePhoto });
}));

admin.post('/gallery', upload.array('images', 10), asyncHandler(async (req, res) => {
  if (!req.files?.length) return res.status(400).json({ error: 'Image chahiye' });
  const caption = String(req.body.caption || '').slice(0, 120);
  const category = String(req.body.category || 'Other').slice(0, 30);

  const uploaded = await Promise.all(
    req.files.map((f) => uploadToCloudinary(f.buffer, 'henna-site/gallery'))
  );
  const docs = await Gallery.insertMany(
    uploaded.map((u) => ({ url: u.secure_url, publicId: u.public_id, caption, category }))
  );
  res.json(docs.map(toClient));
}));

admin.put('/gallery/:id', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const g = await Gallery.findById(req.params.id);
  if (!g) return res.status(404).json({ error: 'Not found' });
  g.caption = String(req.body.caption ?? g.caption).slice(0, 120);
  g.category = String(req.body.category ?? g.category).slice(0, 30);
  await g.save();
  res.json(toClient(g));
}));

admin.delete('/gallery/:id', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.json({ ok: true });
  const g = await Gallery.findByIdAndDelete(req.params.id);
  if (g) await destroyFromCloudinary(g.publicId);
  res.json({ ok: true });
}));

const reviewFrom = (b) => ({
  name: String(b.name || '').trim().slice(0, 50),
  text: String(b.text || '').trim().slice(0, 400),
  rating: Math.min(5, Math.max(1, parseInt(b.rating, 10) || 5))
});

admin.post('/reviews', asyncHandler(async (req, res) => {
  const r = reviewFrom(req.body);
  if (!r.name || !r.text) return res.status(400).json({ error: 'Naam aur comment likho' });
  const item = await Review.create(r);
  res.json(toClient(item));
}));

admin.put('/reviews/:id', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const r = await Review.findByIdAndUpdate(req.params.id, reviewFrom(req.body), { new: true });
  if (!r) return res.status(404).json({ error: 'Not found' });
  res.json(toClient(r));
}));

admin.delete('/reviews/:id', asyncHandler(async (req, res) => {
  if (mongoose.isValidObjectId(req.params.id)) await Review.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
}));

admin.get('/bookings', asyncHandler(async (req, res) => {
  const list = await Booking.find().sort({ date: 1, slot: 1 });
  res.json(list.map(toClient));
}));

admin.post('/bookings', asyncHandler(async (req, res) => {
  const { date, slot } = req.body;
  const settings = await getSettings();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !settings.slots.includes(slot)) {
    return res.status(400).json({ error: 'Date/slot galat hai' });
  }
  try {
    const item = await Booking.create({
      date,
      slot,
      name: String(req.body.name || '').slice(0, 60),
      phone: String(req.body.phone || '').slice(0, 20),
      note: String(req.body.note || '').slice(0, 200)
    });
    res.json(toClient(item));
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Ye slot pehle se booked hai' });
    throw err;
  }
}));

admin.delete('/bookings/:id', asyncHandler(async (req, res) => {
  if (mongoose.isValidObjectId(req.params.id)) await Booking.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
}));

app.use('/api/admin', admin);
app.use((err, req, res, next) => res.status(400).json({ error: err.message || 'Error' }));

/* ---------- Start Server ---------- */
async function start() {
  await mongoose.connect(MONGO_URI);
  console.log('✅ MongoDB Atlas connected');

  // Sirf pehli baar default settings + sample reviews seed honge
  const existing = await Settings.findOne({ key: 'main' });
  if (!existing) {
    await Settings.create(defaultSettings);
    await Review.insertMany([
      { name: 'Anjali', text: 'Bahut sundar bridal mehndi lagayi, sabne tareef ki!', rating: 5 },
      { name: 'Sneha', text: 'Time pe aayi aur design ekdum latest tha.', rating: 5 }
    ]);
  }

  app.listen(PORT, () => console.log(`🚀 Site: http://localhost:${PORT}   Admin: http://localhost:${PORT}/admin.html`));
}

start().catch((err) => {
  console.error('❌ Server start nahi ho paya:', err.message);
  process.exit(1);
});
