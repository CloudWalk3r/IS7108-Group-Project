/**
 * Reviews widget (loaded by layout.js when the reviews feature exists).
 * Fills every <div data-widget="reviews" data-restaurant-id="..."> placeholder.
 *
 *   GET    /api/restaurants/:id/reviews?page=&limit=
 *   POST   /api/restaurants/:id/reviews
 *   DELETE /api/reviews/:id
 */
(() => {
  const PAGE_SIZE = 5;

  const stars = (rating) => {
    const full = Math.round(rating);
    return `<span class="stars" aria-label="${rating} out of 5">${'★'.repeat(full)}<span class="off">${'★'.repeat(5 - full)}</span></span>`;
  };

  function formHtml() {
    if (!Auth.token) {
      return `<p class="small muted"><a href="login.html?next=${encodeURIComponent(location.pathname + location.search)}">Log in</a> to review this restaurant after your order is delivered.</p>`;
    }
    return `
      <form class="review-form" novalidate>
        <div class="field">
          <label>Your rating</label>
          <div class="star-input">
            ${[5, 4, 3, 2, 1].map((n) => `<input type="radio" name="rating" id="star-${n}" value="${n}"><label for="star-${n}" title="${n} star${n > 1 ? 's' : ''}">★</label>`).join('')}
          </div>
        </div>
        <div class="field">
          <label for="review-comment">Comment</label>
          <textarea id="review-comment" name="comment" rows="3" maxlength="500" placeholder="How was the food?"></textarea>
        </div>
        <div class="review-error"></div>
        <button class="btn small" type="submit">Post review</button>
      </form>`;
  }

  async function load(el, page = 1) {
    const id = el.dataset.restaurantId;
    try {
      const data = await api.get(`/restaurants/${encodeURIComponent(id)}/reviews?page=${page}&limit=${PAGE_SIZE}`);
      const user = Auth.user;
      el.innerHTML = `
        <div class="row between wrap">
          <h3 style="margin:0">Reviews</h3>
          <div>${stars(data.averageRating)} <strong>${Number(data.averageRating).toFixed(1)}</strong> <span class="muted small">(${data.total} review${data.total === 1 ? '' : 's'})</span></div>
        </div>
        <div style="margin-top:8px">
          ${data.reviews.length ? data.reviews.map((r) => `
            <div class="review">
              <div class="row between">
                <div><strong>${escapeHtml(r.userName)}</strong> ${stars(r.rating)}</div>
                <div class="small muted">${formatDate(r.createdAt)}
                  ${user && (user.id === r.userId || user.role === 'admin') ? `<button class="link-btn" data-delete="${r.id}">Delete</button>` : ''}
                </div>
              </div>
              <div class="small">${escapeHtml(r.comment)}</div>
            </div>`).join('') : '<p class="muted small">No reviews yet.</p>'}
        </div>
        ${data.totalPages > 1 ? `
          <div class="row" style="justify-content:center;margin:10px 0">
            <button class="btn small secondary" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>← Newer</button>
            <span class="small muted">Page ${page} of ${data.totalPages}</span>
            <button class="btn small secondary" data-page="${page + 1}" ${page >= data.totalPages ? 'disabled' : ''}>Older →</button>
          </div>` : ''}
        <hr class="divider">
        ${formHtml()}`;

      el.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => load(el, Number(b.dataset.page))));
      el.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
        if (!confirm('Delete this review?')) return;
        try {
          await api.delete(`/reviews/${encodeURIComponent(b.dataset.delete)}`);
          toast('Review deleted', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
        load(el, 1);
      }));

      const form = el.querySelector('.review-form');
      if (form) {
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const rating = Number((form.querySelector('input[name=rating]:checked') || {}).value || 0);
          try {
            await api.post(`/restaurants/${encodeURIComponent(id)}/reviews`, { rating, comment: form.comment.value.trim() });
            toast('Thanks for your review!', 'success');
            load(el, 1);
          } catch (err) {
            form.querySelector('.review-error').innerHTML = errorAlert(err);
            showFieldErrors(form, err);
          }
        });
      }
    } catch (err) {
      el.innerHTML = errorAlert(err);
    }
  }

  function mount() {
    document.querySelectorAll('[data-widget="reviews"]').forEach((el) => {
      if (el.dataset.mounted || !el.dataset.restaurantId) return;
      el.dataset.mounted = '1';
      el.innerHTML = '<div class="spinner"></div>';
      load(el);
    });
  }

  document.addEventListener('widgets:scan', mount);
  mount();
})();
