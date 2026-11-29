const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const message = document.getElementById('message');

function nextPage() {
  const next = queryParam('next');
  // Only allow same-site relative redirects.
  return next && next.startsWith('/') && !next.startsWith('//') ? next : 'index.html';
}

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
    loginForm.classList.toggle('hidden', tab.dataset.tab !== 'login');
    registerForm.classList.toggle('hidden', tab.dataset.tab !== 'register');
    message.innerHTML = '';
  });
});

async function submit(form, path) {
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  message.innerHTML = '';
  try {
    const body = Object.fromEntries(new FormData(form));
    // POST /api/auth/login or /api/auth/register -> { token, user }
    const data = await api.post(path, body);
    Auth.save(data);
    location.href = nextPage();
  } catch (err) {
    message.innerHTML = errorAlert(err);
    showFieldErrors(form, err);
  } finally {
    button.disabled = false;
  }
}

loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(loginForm, '/auth/login');
});

registerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(registerForm, '/auth/register');
});
