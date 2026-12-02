let restaurants = [];

async function loadRestaurants() {
  const box = document.getElementById('restaurants-table');
  try {
    // GET /api/restaurants
    ({ restaurants } = await api.get('/restaurants'));
    await Features.ready;
    const nameCell = (r) => (Features.has('menu')
      ? `<a href="restaurant.html?id=${encodeURIComponent(r.id)}"><strong>${escapeHtml(r.name)}</strong></a>`
      : `<strong>${escapeHtml(r.name)}</strong>`);
    if (!restaurants.length) {
      box.innerHTML = '<div class="empty">No restaurants yet.</div>';
      return;
    }
    box.innerHTML = `
      <table>
        <thead><tr><th></th><th>Name</th><th>Cuisine</th><th>Rating</th><th>Address</th><th>Phone</th><th></th></tr></thead>
        <tbody>
          ${restaurants.map((r) => `
            <tr>
              <td style="font-size:1.6rem">${escapeHtml(r.icon)}</td>
              <td>${nameCell(r)}<div class="small muted mono">${escapeHtml(r.id)}</div></td>
              <td>${escapeHtml(r.cuisine)}</td>
              <td><span class="rating">★ ${Number(r.rating).toFixed(1)}</span></td>
              <td class="small">${escapeHtml(r.address)}</td>
              <td class="small">${escapeHtml(r.phone)}</td>
              <td class="row">
                <button class="btn small secondary" data-edit="${r.id}">Edit</button>
                <button class="btn small danger" data-delete="${r.id}">Delete</button>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>`;

    box.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => restaurantForm(restaurants.find((r) => r.id === b.dataset.edit))));
    box.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', () => deleteRestaurant(restaurants.find((r) => r.id === b.dataset.delete))));
  } catch (err) {
    box.innerHTML = errorAlert(err);
  }
}

async function deleteRestaurant(r) {
  if (!confirm(`Delete ${r.name} and all of its menu items?`)) return;
  try {
    // DELETE /api/restaurants/:id -> 204 No Content (409 if it has active orders)
    await api.delete(`/restaurants/${encodeURIComponent(r.id)}`);
    toast(`${r.name} deleted`, 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
  loadRestaurants();
}

function restaurantForm(existing) {
  const r = existing || { location: {} };
  formModal(existing ? `Edit ${existing.name}` : 'Add restaurant', `
    ${formField('name', 'Name', r.name, { full: true })}
    ${formField('cuisine', 'Cuisine', r.cuisine)}
    ${formField('icon', 'Icon (emoji)', r.icon || '🍽️')}
    ${formField('description', 'Description', r.description, { full: true })}
    ${formField('address', 'Address', r.address, { full: true })}
    ${formField('phone', 'Phone', r.phone, { placeholder: '+94 11 234 5678' })}
    ${formField('openingHours', 'Opening hours', r.openingHours || '10:00 - 22:00')}
    ${formField('lat', 'Latitude', r.location.lat ?? 6.9, { type: 'number', step: 'any' })}
    ${formField('lng', 'Longitude', r.location.lng ?? 79.86, { type: 'number', step: 'any' })}
  `, async (form) => {
    const body = formBody(form, { numbers: ['lat', 'lng'] });
    // PUT replaces an existing restaurant; POST creates a new one.
    if (existing) await api.put(`/restaurants/${encodeURIComponent(existing.id)}`, body);
    else await api.post('/restaurants', body);
    toast(existing ? 'Restaurant updated' : 'Restaurant created', 'success');
    loadRestaurants();
  });
}

if (requireRole('admin')) {
  document.getElementById('add-restaurant').addEventListener('click', () => restaurantForm(null));
  loadRestaurants();
}
