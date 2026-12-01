const select = document.getElementById('menu-restaurant');

async function loadRestaurants() {
  const { restaurants } = await api.get('/restaurants');
  select.innerHTML = restaurants.map((r) => `<option value="${r.id}">${escapeHtml(r.icon)} ${escapeHtml(r.name)}</option>`).join('');
  const wanted = queryParam('restaurant');
  if (wanted && restaurants.some((r) => r.id === wanted)) select.value = wanted;
}

async function loadMenu() {
  const restaurantId = select.value;
  const box = document.getElementById('menu-table');
  if (!restaurantId) {
    box.innerHTML = '<div class="empty">Create a restaurant first.</div>';
    return;
  }
  try {
    // GET /api/restaurants/:id/menu
    const { menu } = await api.get(`/restaurants/${encodeURIComponent(restaurantId)}/menu`);
    if (!menu.length) {
      box.innerHTML = '<div class="empty">No menu items yet.</div>';
      return;
    }
    box.innerHTML = `
      <table>
        <thead><tr><th>Item</th><th>Category</th><th>Price</th><th>Veg</th><th>Available</th><th></th></tr></thead>
        <tbody>
          ${menu.map((m) => `
            <tr>
              <td><strong>${escapeHtml(m.name)}</strong><div class="small muted">${escapeHtml(m.description || '')}</div></td>
              <td>${escapeHtml(m.category)}</td>
              <td>${money(m.price)}</td>
              <td>${m.vegetarian ? '<span class="badge green">Veg</span>' : ''}</td>
              <td><label class="checkbox"><input type="checkbox" data-toggle="${m.id}" ${m.available ? 'checked' : ''}> ${m.available ? 'Yes' : 'No'}</label></td>
              <td class="row">
                <button class="btn small secondary" data-edit="${m.id}">Edit</button>
                <button class="btn small danger" data-delete="${m.id}">Delete</button>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>`;

    box.querySelectorAll('[data-toggle]').forEach((input) => input.addEventListener('change', async () => {
      try {
        // PATCH sends only the field that changed.
        await api.patch(`/menu-items/${encodeURIComponent(input.dataset.toggle)}`, { available: input.checked });
        toast(`Item marked ${input.checked ? 'available' : 'unavailable'}`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
      loadMenu();
    }));
    box.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => menuItemForm(menu.find((m) => m.id === b.dataset.edit))));
    box.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
      const item = menu.find((m) => m.id === b.dataset.delete);
      if (!confirm(`Delete ${item.name}?`)) return;
      try {
        await api.delete(`/menu-items/${encodeURIComponent(item.id)}`);
        toast('Menu item deleted', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
      loadMenu();
    }));
  } catch (err) {
    box.innerHTML = errorAlert(err);
  }
}

function menuItemForm(existing) {
  const m = existing || {};
  formModal(existing ? `Edit ${existing.name}` : 'Add menu item', `
    ${formField('name', 'Name', m.name, { full: true })}
    ${formField('category', 'Category', m.category, { placeholder: 'Mains' })}
    ${formField('price', 'Price (LKR)', m.price, { type: 'number', step: 'any' })}
    ${formField('description', 'Description', m.description, { full: true })}
    ${formCheckbox('vegetarian', 'Vegetarian', m.vegetarian)}
    ${formCheckbox('available', 'Available', existing ? m.available : true)}
  `, async (form) => {
    const body = formBody(form, { numbers: ['price'], checkboxes: ['vegetarian', 'available'] });
    if (existing) await api.put(`/menu-items/${encodeURIComponent(existing.id)}`, body);
    else await api.post(`/restaurants/${encodeURIComponent(select.value)}/menu`, body);
    toast(existing ? 'Menu item updated' : 'Menu item added', 'success');
    loadMenu();
  });
}

async function init() {
  if (!requireRole('admin')) return;
  select.addEventListener('change', loadMenu);
  document.getElementById('add-item').addEventListener('click', () => menuItemForm(null));
  try {
    await loadRestaurants();
    await loadMenu();
  } catch (err) {
    document.getElementById('menu-table').innerHTML = errorAlert(err);
  }
}

init();
