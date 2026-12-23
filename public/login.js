// Login screen — exchanges default credentials for a JWT in localStorage

const TOKEN_KEY = 'vaco_dashboard_token';

async function login(event) {
    event.preventDefault();
    const errorEl = document.getElementById('login-error');
    const submit = document.getElementById('login-submit');
    errorEl.classList.add('hidden');
    submit.disabled = true;

    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: document.getElementById('username').value,
                password: document.getElementById('password').value
            })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Sign in failed');
        localStorage.setItem(TOKEN_KEY, data.token);
        window.location.replace('/');
    } catch (err) {
        errorEl.textContent = err.message;
        errorEl.classList.remove('hidden');
        submit.disabled = false;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    if (localStorage.getItem(TOKEN_KEY)) {
        window.location.replace('/');
        return;
    }
    document.getElementById('login-form').addEventListener('submit', login);
});
