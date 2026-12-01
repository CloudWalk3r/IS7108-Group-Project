const state = { search: '', cuisine: '' };

async function loadRestaurants() {
  const grid = document.getElementById('restaurants');
  const params = new URLSearchParams();
  if (state.search) params.set('search', state.search);
  if (state.cuisine) params.set('cuisine', state.cuisine);

  try {
    // GET /api/restaurants?search=...&cuisine=...
    const data = await api.get(`/restaurants?${params}`);
    await Features.ready;
    // The restaurant page belongs to the menu feature; without it the cards are not links.
    const tag = Features.has('menu') ? 'a' : 'div';
    renderCuisines(data.cuisines);
    document.getElementById('results-info').textContent =
      `${data.count} restaurant${data.count === 1 ? '' : 's'}${state.search ? ` matching "${state.search}"` : ''}`;

    if (!data.restaurants.length) {
      grid.innerHTML = '<div class="empty card"><div class="big">🍽️</div>No restaurants found. Try another search.</div>';
      return;
    }
    grid.innerHTML = data.restaurants.map((r) => `
      <${tag} class="card restaurant-card" ${tag === 'a' ? `href="restaurant.html?id=${encodeURIComponent(r.id)}"` : ''}>
        <div class="row">
          <div class="restaurant-icon">${escapeHtml(r.icon)}</div>
          <div>
            <h3>${escapeHtml(r.name)}</h3>
            <div class="small muted">${escapeHtml(r.cuisine)} · <span class="rating">★ ${Number(r.rating).toFixed(1)}</span>${r.reviewCount ? ` <span class="muted">(${r.reviewCount})</span>` : ''}</div>
          </div>
        </div>
        <p class="muted small" style="flex:1">${escapeHtml(r.description)}</p>
        <div class="small muted">📍 ${escapeHtml(r.address)}</div>
        <div class="small muted">🕒 ${escapeHtml(r.openingHours || '')}</div>
      </${tag}>`).join('');
  } catch (err) {
    grid.innerHTML = errorAlert(err);
  }
}

function renderCuisines(cuisines) {
  const container = document.getElementById('cuisines');
  const all = ['', ...cuisines];
  container.innerHTML = all.map((c) => `<button class="chip ${state.cuisine === c ? 'active' : ''}" data-cuisine="${escapeHtml(c)}">${c ? escapeHtml(c) : 'All'}</button>`).join('');
  container.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.cuisine = chip.dataset.cuisine;
      loadRestaurants();
    });
  });
}

document.getElementById('search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  state.search = document.getElementById('search').value.trim();
  loadRestaurants();
});

loadRestaurants();
