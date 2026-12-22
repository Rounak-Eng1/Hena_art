let data = { settings: {}, gallery: [], reviews: [], bookings: [] };
let pickedSlot = null;
let activeCat = 'All';
let cal;

const $ = (id) => document.getElementById(id);

function renderHeader() {
  const s = data.settings;
  document.title = s.artistName;
  $('artistName').textContent = s.artistName;
  $('footName').textContent = s.artistName;
  $('tagline').textContent = s.tagline;
  $('aboutText').textContent = s.about;
  $('yr').textContent = new Date().getFullYear();
  if (s.profilePhoto) $('avatar').innerHTML = `<img src="${esc(s.profilePhoto)}" alt="${esc(s.artistName)}" style="width:100%;height:100%;border-radius:50%;object-fit:cover">`;

  const hello = `Namaste ${s.artistName}! Mujhe mehndi ke baare mein jaankari chahiye.`;
  $('heroWa').href = $('fab').href = waLink(s.whatsapp, hello);

  const links = socialLinks(s).map((l) => `<a class="social" href="${esc(l.url)}" target="_blank" rel="noopener">${l.icon} ${esc(l.handle)}</a>`).join('');
  $('heroSocials').innerHTML = $('footSocials').innerHTML = links;
}

function renderGallery() {
  const cats = ['All', ...new Set(data.gallery.map((g) => g.category))];
  $('filters').innerHTML = cats.length > 2 ? cats.map((c) => `<button class="chip ${c === activeCat ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('') : '';
  const list = data.gallery.filter((g) => activeCat === 'All' || g.category === activeCat);
  $('galleryGrid').innerHTML = list.length
    ? list.map((g) => `<figure class="shot" data-src="${esc(g.url)}"><img loading="lazy" src="${esc(g.url)}" alt="${esc(g.caption || 'Mehndi design')}">${g.caption ? `<figcaption>${esc(g.caption)}</figcaption>` : ''}</figure>`).join('')
    : '<div class="empty" style="column-span:all">Designs jaldi aa rahe hain 🌿</div>';
}

function renderSlots() {
  const date = cal.selected;
  if (!date) return;
  const taken = new Set(data.bookings.filter((b) => b.date === date).map((b) => b.slot));
  if (pickedSlot && taken.has(pickedSlot)) pickedSlot = null;
  $('slotsTitle').textContent = new Date(date + 'T00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  $('slots').innerHTML = data.settings.slots.map((t) => {
    const isTaken = taken.has(t);
    return `<button class="slot ${pickedSlot === t ? 'sel' : ''}" data-slot="${esc(t)}" ${isTaken ? 'disabled' : ''}>${esc(t)}${isTaken ? '<small>Booked</small>' : ''}</button>`;
  }).join('');
  updateBookBtn();
}

function updateBookBtn() {
  const btn = $('bookWa');
  const date = cal.selected;
  if (!date || !pickedSlot) { btn.setAttribute('aria-disabled', 'true'); btn.removeAttribute('href'); return; }
  const nice = new Date(date + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const who = $('custName').value.trim();
  const msg = `Namaste ${data.settings.artistName}! ${who ? 'Main ' + who + ' hu. ' : ''}Mujhe ${nice} ko ${pickedSlot} ka slot book karna hai. Kya ye available hai?`;
  btn.href = waLink(data.settings.whatsapp, msg);
  btn.setAttribute('aria-disabled', 'false');
}

function renderReviews() {
  $('reviewList').innerHTML = data.reviews.length
    ? data.reviews.map((r) => `<div class="review"><div class="stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div><p>“${esc(r.text)}”</p><b>— ${esc(r.name)}</b></div>`).join('')
    : '<div class="empty">Reviews jaldi aayenge</div>';
}

async function init() {
  data = await api('/api/public');
  cal = Calendar($('calendar'), {
    getSlots: () => data.settings.slots,
    getBookings: () => data.bookings,
    isAdmin: false,
    onSelect: () => { pickedSlot = null; renderSlots(); }
  });
  renderHeader(); renderGallery(); renderReviews();

  $('filters').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) { activeCat = c.dataset.c; renderGallery(); } });
  $('galleryGrid').addEventListener('click', (e) => {
    const f = e.target.closest('.shot'); if (!f) return;
    $('lightbox').querySelector('img').src = f.dataset.src; $('lightbox').classList.add('open');
  });
  $('lightbox').addEventListener('click', () => $('lightbox').classList.remove('open'));
  $('slots').addEventListener('click', (e) => { const b = e.target.closest('.slot'); if (b && !b.disabled) { pickedSlot = b.dataset.slot; renderSlots(); } });
  $('custName').addEventListener('input', updateBookBtn);
}
init().catch(() => { document.body.insertAdjacentHTML('afterbegin', '<p style="padding:20px;text-align:center">Server se connect nahi ho paya. `npm start` chalaya?</p>'); });
