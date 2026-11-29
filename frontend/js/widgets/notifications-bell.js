/**
 * Notification bell shown in the header (loaded by layout.js when the
 * notifications feature exists). Polls GET /api/notifications every few seconds.
 */
(() => {
  const POLL_MS = 8000;
  let timer = null;

  function render(el, data) {
    el.innerHTML = `
      <button class="bell" aria-label="Notifications">🔔${data.unread ? `<span class="bell-count">${data.unread}</span>` : ''}</button>
      <div class="bell-menu hidden">
        <div class="row between bell-head"><strong>Notifications</strong><button class="link-btn" data-read-all>Mark all read</button></div>
        ${data.notifications.length ? data.notifications.map((n) => `
          <a class="bell-item ${n.read ? '' : 'unread'}" href="track.html?id=${encodeURIComponent(n.orderId)}" data-id="${n.id}">
            <div>${escapeHtml(n.message)}</div>
            <div class="small muted">${formatDate(n.createdAt)}</div>
          </a>`).join('') : '<div class="muted small bell-item">No notifications yet.</div>'}
      </div>`;

    const menu = el.querySelector('.bell-menu');
    el.querySelector('.bell').addEventListener('click', (e) => {
      e.stopPropagation();
      menu.classList.toggle('hidden');
    });
    el.querySelector('[data-read-all]').addEventListener('click', async (e) => {
      e.stopPropagation();
      await api.patch('/notifications', { read: true });
      refresh(el, true);
    });
    el.querySelectorAll('.bell-item[data-id]').forEach((item) => {
      item.addEventListener('click', () => {
        // Fire-and-forget: the browser is navigating to the order page.
        api.patch(`/notifications/${item.dataset.id}`, { read: true }).catch(() => {});
      });
    });
  }

  async function refresh(el, keepOpen = false) {
    if (!Auth.token) return;
    const wasOpen = keepOpen || !el.querySelector('.bell-menu.hidden');
    try {
      const data = await api.get('/notifications');
      const previous = Number(el.dataset.unread || 0);
      render(el, data);
      if (wasOpen && el.querySelector('.bell-menu')) el.querySelector('.bell-menu').classList.remove('hidden');
      if (data.unread > previous && el.dataset.loaded) toast(data.notifications[0].message);
      el.dataset.unread = data.unread;
      el.dataset.loaded = '1';
    } catch {
      // Not logged in any more or server down; try again on the next tick.
    }
  }

  function mount() {
    const el = document.querySelector('[data-widget="notifications"]');
    if (!el || el.dataset.mounted) return;
    el.dataset.mounted = '1';
    el.className = 'bell-wrap';
    el.innerHTML = '<button class="bell">🔔</button><div class="bell-menu hidden"></div>';
    refresh(el);
    clearInterval(timer);
    timer = setInterval(() => refresh(el), POLL_MS);
    document.addEventListener('click', () => {
      const menu = el.querySelector('.bell-menu');
      if (menu) menu.classList.add('hidden');
    });
  }

  document.addEventListener('widgets:scan', mount);
  mount();
})();
