let promotions = [];

function describe(p) {
  const value = p.type === 'PERCENT' ? `${p.value}% off` : `${money(p.value)} off`;
  const rules = [];
  if (p.minSubtotal) rules.push(`min ${money(p.minSubtotal)}`);
  if (p.maxDiscount) rules.push(`max ${money(p.maxDiscount)}`);
  return `${value}${rules.length ? ` <span class="small muted">(${rules.join(', ')})</span>` : ''}`;
}

function state(p) {
  if (!p.active) return '<span class="badge gray">Inactive</span>';
  if (p.expiresAt && p.expiresAt < new Date().toISOString().slice(0, 10)) return '<span class="badge red">Expired</span>';
  if (p.usageLimit && p.usedCount >= p.usageLimit) return '<span class="badge yellow">Used up</span>';
  return '<span class="badge green">Active</span>';
}

async function loadPromotions() {
  const box = document.getElementById('promos-table');
  try {
    // GET /api/promotions (admin only)
    ({ promotions } = await api.get('/promotions'));
    if (!promotions.length) {
      box.innerHTML = '<div class="empty">No promo codes yet.</div>';
      return;
    }
    box.innerHTML = `
      <table>
        <thead><tr><th>Code</th><th>Discount</th><th>Used</th><th>Expires</th><th>Status</th><th>Enabled</th><th></th></tr></thead>
        <tbody>
          ${promotions.map((p) => `
            <tr>
              <td><strong class="mono">${escapeHtml(p.code)}</strong><div class="small muted">${escapeHtml(p.description)}</div></td>
              <td>${describe(p)}</td>
              <td>${p.usedCount || 0}${p.usageLimit ? ` / ${p.usageLimit}` : ''}</td>
              <td class="small">${p.expiresAt ? escapeHtml(p.expiresAt) : '<span class="muted">Never</span>'}</td>
              <td>${state(p)}</td>
              <td><label class="checkbox"><input type="checkbox" data-toggle="${p.id}" ${p.active ? 'checked' : ''}></label></td>
              <td class="row">
                <button class="btn small secondary" data-edit="${p.id}">Edit</button>
                <button class="btn small danger" data-delete="${p.id}">Delete</button>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>`;

    box.querySelectorAll('[data-toggle]').forEach((input) => input.addEventListener('change', async () => {
      try {
        // PATCH /api/promotions/:id { active }
        await api.patch(`/promotions/${encodeURIComponent(input.dataset.toggle)}`, { active: input.checked });
        toast(`Promo ${input.checked ? 'enabled' : 'disabled'}`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
      loadPromotions();
    }));
    box.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => promoForm(promotions.find((p) => p.id === b.dataset.edit))));
    box.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
      const p = promotions.find((x) => x.id === b.dataset.delete);
      if (!confirm(`Delete promo code ${p.code}?`)) return;
      try {
        await api.delete(`/promotions/${encodeURIComponent(p.id)}`);
        toast('Promo deleted', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
      loadPromotions();
    }));
  } catch (err) {
    box.innerHTML = errorAlert(err);
  }
}

function promoForm(existing) {
  const p = existing || { type: 'PERCENT', active: true };
  formModal(existing ? `Edit ${existing.code}` : 'New promo code', `
    ${formField('code', 'Code', p.code, { placeholder: 'e.g. SUMMER15' })}
    ${formSelect('type', 'Type', [['PERCENT', 'Percentage off'], ['FLAT', 'Fixed amount off (LKR)']], p.type)}
    ${formField('description', 'Description', p.description, { full: true, placeholder: 'Shown to customers' })}
    ${formField('value', 'Value (% or LKR)', p.value, { type: 'number', step: 'any' })}
    ${formField('minSubtotal', 'Minimum subtotal (LKR)', p.minSubtotal || '', { type: 'number', step: 'any' })}
    ${formField('maxDiscount', 'Maximum discount (LKR)', p.maxDiscount || '', { type: 'number', step: 'any' })}
    ${formField('usageLimit', 'Usage limit', p.usageLimit || '', { type: 'number' })}
    ${formField('expiresAt', 'Expires on', p.expiresAt || '', { type: 'date' })}
    ${formCheckbox('active', 'Active', p.active)}
  `, async (form) => {
    const body = formBody(form, { numbers: ['value', 'minSubtotal', 'maxDiscount', 'usageLimit'], checkboxes: ['active'] });
    // PUT replaces the whole promotion; POST creates a new one.
    if (existing) await api.put(`/promotions/${encodeURIComponent(existing.id)}`, body);
    else await api.post('/promotions', body);
    toast(existing ? 'Promo updated' : 'Promo created', 'success');
    loadPromotions();
  });
}

if (requireRole('admin')) {
  document.getElementById('add-promo').addEventListener('click', () => promoForm(null));
  loadPromotions();
}
