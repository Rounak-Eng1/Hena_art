/* Shared helpers: used by both the public site and the admin panel */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

async function api(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  const token = sessionStorage.getItem('adminToken');
  if (token) headers['x-admin-token'] = token;
  if (opts.json) { headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(opts.json); }
  const res = await fetch(url, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Error'); e.status = res.status; throw e; }
  return data;
}

function waLink(number, text) {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

function socialLinks(s) {
  const out = [];
  if (s.instagram) out.push({ name: 'Instagram', handle: '@' + s.instagram, url: 'https://instagram.com/' + s.instagram, icon: '📸' });
  if (s.facebook) out.push({ name: 'Facebook', handle: s.facebook, url: 'https://facebook.com/' + s.facebook, icon: '👍' });
  if (s.youtube) out.push({ name: 'YouTube', handle: s.youtube, url: 'https://youtube.com/@' + s.youtube.replace(/^@/, ''), icon: '▶️' });
  return out;
}

/* Month calendar. opts: { getSlots(), getBookings(), isAdmin, onSelect(dateStr) } */
function Calendar(root, opts) {
  const now = new Date();
  let y = now.getFullYear(), m = now.getMonth(), selected = null;
  const todayStr = ymd(now.getFullYear(), now.getMonth(), now.getDate());

  function render() {
    const first = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    const slots = opts.getSlots();
    const bookings = opts.getBookings();
    let h = `<div class="cal-head"><button type="button" class="cal-nav" data-n="-1" aria-label="Pichla mahina">‹</button>
      <h3>${MONTHS[m]} ${y}</h3>
      <button type="button" class="cal-nav" data-n="1" aria-label="Agla mahina">›</button></div>
      <div class="cal-grid">${DOW.map((d) => `<span class="dow">${d}</span>`).join('')}`;
    for (let i = 0; i < first; i++) h += '<span></span>';
    for (let d = 1; d <= days; d++) {
      const ds = ymd(y, m, d);
      const c = bookings.filter((b) => b.date === ds).length;
      const full = c >= slots.length;
      const past = ds < todayStr && !opts.isAdmin;
      const cls = ['day', ds === selected ? 'sel' : '', ds === todayStr ? 'today' : '', full ? 'full' : c ? 'part' : ''].join(' ');
      h += `<button type="button" class="${cls}" data-date="${ds}" ${past ? 'disabled' : ''}>${d}${c ? '<i class="dot"></i>' : ''}</button>`;
    }
    h += `</div><div class="legend"><span><i class="dot part"></i> Kuch slots booked</span><span><i class="dot full"></i> Poora booked</span></div>`;
    root.innerHTML = h;
  }

  root.addEventListener('click', (e) => {
    const nav = e.target.closest('.cal-nav');
    if (nav) { m += +nav.dataset.n; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } render(); return; }
    const day = e.target.closest('.day');
    if (day && !day.disabled) { selected = day.dataset.date; render(); opts.onSelect(selected); }
  });

  render();
  return { render, get selected() { return selected; } };
}
