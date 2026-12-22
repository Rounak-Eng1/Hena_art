const $ = (id) => document.getElementById(id);
let state = { settings: {}, gallery: [], reviews: [], bookings: [] };
let cal, editingReview = null;

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}
async function safe(fn) {
  try { return await fn(); }
  catch (e) {
    if (e.status === 401) { sessionStorage.removeItem('adminToken'); showLogin(); }
    else toast(e.message);
  }
}

/* ---------- login ---------- */
function showLogin() { $('appView').hidden = true; $('loginView').hidden = false; }
async function showApp() {
  $('loginView').hidden = true; $('appView').hidden = false;
  await loadAll();
}
async function loadAll() {
  const pub = await api('/api/public');
  const bookings = await api('/api/admin/bookings');
  state = { ...pub, bookings };
  $('barName').textContent = state.settings.artistName + ' — Admin';
  renderCal(); renderGallery(); renderReviews(); fillSettings();
}
$('loginBtn').onclick = async () => {
  try {
    const { token } = await api('/api/login', { method: 'POST', json: { password: $('pw').value } });
    sessionStorage.setItem('adminToken', token); $('loginErr').textContent = '';
    showApp();
  } catch (e) { $('loginErr').textContent = e.message; }
};
$('pw').addEventListener('keydown', (e) => e.key === 'Enter' && $('loginBtn').click());
$('logout').onclick = () => { sessionStorage.removeItem('adminToken'); showLogin(); };

/* ---------- tabs ---------- */
$('tabs').onclick = (e) => {
  const b = e.target.closest('.tab'); if (!b) return;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t === b));
  ['cal', 'gal', 'rev', 'set'].forEach((k) => ($('p-' + k).hidden = k !== b.dataset.t));
};

/* ---------- calendar ---------- */
function renderCal() {
  if (!cal) {
    cal = Calendar($('calendar'), {
      getSlots: () => state.settings.slots, getBookings: () => state.bookings, isAdmin: true,
      onSelect: renderSlotList
    });
  } else cal.render();
  renderSlotList(); renderUpcoming();
}
function renderSlotList() {
  const date = cal.selected;
  if (!date) { $('slotList').innerHTML = '<p class="hint">Calendar se koi din chuniye</p>'; return; }
  $('slotsTitle').textContent = new Date(date + 'T00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('slotList').innerHTML = state.settings.slots.map((t) => {
    const b = state.bookings.find((x) => x.date === date && x.slot === t);
    return b
      ? `<div class="slot-row taken"><span><b>${esc(t)}</b> — ${esc(b.name || 'Booked')} ${b.phone ? '• ' + esc(b.phone) : ''} ${b.note ? '<br><small>' + esc(b.note) + '</small>' : ''}</span>
         <span class="row">${b.phone ? `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${esc(waLink(b.phone.replace(/\D/g, ''), 'Namaste ' + (b.name || '') + ', aapki booking ' + date + ' ' + t + ' ke liye confirm hai.'))}">WhatsApp</a>` : ''}
         <button class="btn btn-danger btn-sm" data-free="${esc(b.id)}">Free karo</button></span></div>`
      : `<div class="slot-row free"><span><b>${esc(t)}</b> — Khaali</span>
         <button class="btn btn-main btn-sm" data-book="${esc(t)}">Book karo</button></div>`;
  }).join('');
}
function renderUpcoming() {
  const now = new Date();
  const today = ymd(now.getFullYear(), now.getMonth(), now.getDate());
  const list = state.bookings.filter((b) => b.date >= today).sort((a, b) => (a.date + a.slot).localeCompare(b.date + b.slot));
  $('upcoming').innerHTML = list.length
    ? list.map((b) => `<div class="slot-row taken"><span><b>${esc(b.date)}</b> • ${esc(b.slot)} — ${esc(b.name || 'Booked')} ${esc(b.phone)}</span></div>`).join('')
    : '<p class="hint">Abhi koi booking nahi</p>';
}
let pendingBooking = null;

function openBookModal(date, slot) {
  pendingBooking = { date, slot };
  const nice = new Date(date + 'T00:00').toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'long', year: 'numeric'
  });
  $('bmMeta').textContent = `${nice} • ${slot}`;
  $('bookForm').reset();
  $('bookModal').classList.add('open');
  $('bookModal').setAttribute('aria-hidden', 'false');
  setTimeout(() => $('bmName').focus(), 120);
}

function closeBookModal() {
  pendingBooking = null;
  $('bookModal').classList.remove('open');
  $('bookModal').setAttribute('aria-hidden', 'true');
}

$('bmClose').onclick = $('bmCancel').onclick = closeBookModal;
$('bookModal').onclick = (e) => { if (e.target === $('bookModal')) closeBookModal(); };
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('bookModal').classList.contains('open')) closeBookModal();
});

$('bookForm').onsubmit = (e) => {
  e.preventDefault();
  if (!pendingBooking) return;
  const { date, slot } = pendingBooking;
  const name = $('bmName').value.trim();
  const phone = $('bmPhone').value.trim();
  const note = $('bmNote').value.trim();
  safe(async () => {
    $('bmSave').disabled = true;
    $('bmSave').textContent = 'Saving...';
    try {
      await api('/api/admin/bookings', { method: 'POST', json: { date, slot, name, phone, note } });
      closeBookModal();
      await loadAll();
      toast('Booking confirm ho gayi ✅');
    } finally {
      $('bmSave').disabled = false;
      $('bmSave').textContent = 'Confirm Booking';
    }
  });
};

$('slotList').onclick = (e) => {
  const free = e.target.closest('[data-free]');
  if (free) return safe(async () => { await api('/api/admin/bookings/' + free.dataset.free, { method: 'DELETE' }); await loadAll(); toast('Slot free ho gaya'); });
  const book = e.target.closest('[data-book]');
  if (book) openBookModal(cal.selected, book.dataset.book);
};


/* ---------- gallery ---------- */
function renderGallery() {
  $('galAdmin').innerHTML = state.gallery.length ? state.gallery.map((g) =>
    `<div class="a-item"><img src="${esc(g.url)}" alt=""><div class="body">
      <small><b>${esc(g.category)}</b></small>
      <input class="field" style="margin:0" value="${esc(g.caption)}" placeholder="Caption" data-cap="${esc(g.id)}">
      <button class="btn btn-danger btn-sm" data-del="${esc(g.id)}">Delete</button></div></div>`).join('')
    : '<p class="hint">Abhi koi photo nahi. Upar se upload karein.</p>';
}
$('gUp').onclick = () => safe(async () => {
  const files = $('gFiles').files; if (!files.length) return toast('Photo chuniye');
  const fd = new FormData();
  [...files].forEach((f) => fd.append('images', f));
  fd.append('caption', $('gCap').value); fd.append('category', $('gCat').value || 'Other');
  $('gUp').disabled = true; $('gUp').textContent = 'Uploading...';
  try { await api('/api/admin/gallery', { method: 'POST', body: fd }); }
  finally { $('gUp').disabled = false; $('gUp').textContent = '⬆️ Upload'; }
  $('gFiles').value = ''; $('gCap').value = ''; await loadAll(); toast('Upload ho gaya ✅');
});
$('galAdmin').onclick = (e) => {
  const d = e.target.closest('[data-del]');
  if (d && confirm('Ye photo delete karni hai?')) safe(async () => { await api('/api/admin/gallery/' + d.dataset.del, { method: 'DELETE' }); await loadAll(); });
};
$('galAdmin').addEventListener('change', (e) => {
  const c = e.target.dataset.cap;
  if (c) safe(async () => { await api('/api/admin/gallery/' + c, { method: 'PUT', json: { caption: e.target.value } }); toast('Caption save'); });
});

/* ---------- reviews ---------- */
function renderReviews() {
  $('revAdmin').innerHTML = state.reviews.map((r) =>
    `<div class="card"><div class="stars" style="color:var(--gold)">${'★'.repeat(r.rating)}</div><p>“${esc(r.text)}”</p><b>— ${esc(r.name)}</b>
     <div class="row" style="margin-top:10px"><button class="btn btn-ghost btn-sm" data-edit="${esc(r.id)}">Edit</button><button class="btn btn-danger btn-sm" data-rdel="${esc(r.id)}">Delete</button></div></div>`).join('')
    || '<p class="hint">Koi comment nahi</p>';
}
function resetReviewForm() { editingReview = null; $('rName').value = $('rText').value = ''; $('rRate').value = '5'; $('rvTitle').textContent = 'Naya comment jodein'; $('rCancel').hidden = true; }
$('rSave').onclick = () => safe(async () => {
  const json = { name: $('rName').value, text: $('rText').value, rating: $('rRate').value };
  if (editingReview) await api('/api/admin/reviews/' + editingReview, { method: 'PUT', json });
  else await api('/api/admin/reviews', { method: 'POST', json });
  resetReviewForm(); await loadAll(); toast('Comment save ho gaya');
});
$('rCancel').onclick = resetReviewForm;
$('revAdmin').onclick = (e) => {
  const ed = e.target.closest('[data-edit]');
  if (ed) {
    const r = state.reviews.find((x) => x.id === ed.dataset.edit); editingReview = r.id;
    $('rName').value = r.name; $('rText').value = r.text; $('rRate').value = r.rating;
    $('rvTitle').textContent = 'Comment edit karein'; $('rCancel').hidden = false; scrollTo({ top: 0, behavior: 'smooth' });
  }
  const del = e.target.closest('[data-rdel]');
  if (del && confirm('Ye comment delete karna hai?')) safe(async () => { await api('/api/admin/reviews/' + del.dataset.rdel, { method: 'DELETE' }); await loadAll(); });
};

/* ---------- settings ---------- */
function fillSettings() {
  const s = state.settings;
  $('sName').value = s.artistName; $('sWa').value = s.whatsapp; $('sTag').value = s.tagline; $('sAbout').value = s.about;
  $('sIg').value = s.instagram; $('sFb').value = s.facebook; $('sYt').value = s.youtube; $('sSlots').value = s.slots.join(', ');
}
$('sSave').onclick = () => safe(async () => {
  await api('/api/admin/settings', { method: 'PUT', json: {
    artistName: $('sName').value, whatsapp: $('sWa').value, tagline: $('sTag').value, about: $('sAbout').value,
    instagram: $('sIg').value, facebook: $('sFb').value, youtube: $('sYt').value,
    slots: $('sSlots').value.split(',')
  } });
  await loadAll(); toast('Save ho gaya ✅');
});
$('pUp').onclick = () => safe(async () => {
  const f = $('pFile').files[0]; if (!f) return toast('Photo chuniye');
  const fd = new FormData(); fd.append('image', f);
  $('pUp').disabled = true; $('pUp').textContent = 'Uploading...';
  try { await api('/api/admin/profile-photo', { method: 'POST', body: fd }); }
  finally { $('pUp').disabled = false; $('pUp').textContent = 'Upload'; }
  $('pFile').value = ''; await loadAll(); toast('Profile photo update ✅');
});

/* ---------- start ---------- */
if (sessionStorage.getItem('adminToken')) safe(showApp); else showLogin();
