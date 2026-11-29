const profileForm = document.getElementById('profile-form');
const passwordForm = document.getElementById('password-form');

async function loadProfile() {
  try {
    // GET /api/auth/me (Authorization: Bearer <token>)
    const { user } = await api.get('/auth/me');
    document.getElementById('email').value = user.email;
    document.getElementById('role').value = user.role;
    document.getElementById('name').value = user.name;
    document.getElementById('phone').value = user.phone || '';
  } catch (err) {
    document.getElementById('profile-message').innerHTML = errorAlert(err);
  }
}

profileForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const message = document.getElementById('profile-message');
  message.innerHTML = '';
  try {
    // PUT /api/auth/me replaces the editable profile fields
    const data = await api.put('/auth/me', Object.fromEntries(new FormData(profileForm)));
    Auth.save(data);
    renderHeader();
    message.innerHTML = '<div class="alert success">Profile updated.</div>';
    showFieldErrors(profileForm, { details: [] });
  } catch (err) {
    message.innerHTML = errorAlert(err);
    showFieldErrors(profileForm, err);
  }
});

passwordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const message = document.getElementById('password-message');
  message.innerHTML = '';
  try {
    // PUT /api/auth/password -> 204 No Content
    await api.put('/auth/password', Object.fromEntries(new FormData(passwordForm)));
    passwordForm.reset();
    showFieldErrors(passwordForm, { details: [] });
    message.innerHTML = '<div class="alert success">Password changed.</div>';
  } catch (err) {
    message.innerHTML = errorAlert(err);
    showFieldErrors(passwordForm, err);
  }
});

if (requireLogin()) loadProfile();
