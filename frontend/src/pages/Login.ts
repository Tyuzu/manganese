import "../../css/login.css";

import { div, h2, form, label, input, button } from '../components/ui/dom';
import { apiFetch } from '../api/api';
import { authActions } from '../state/appState';
import { router } from '../main';

export function createLoginPage(): HTMLElement {
  const errorDiv = div({ className: 'fluent-form-error' });
  const urlParams = new URLSearchParams(window.location.search);
  const redirectTarget = urlParams.get('redirect');
  let isSignup = false;

  const title = h2({ className: 'fluent-login-title' }, 'Login');
  const usernameInput = input({
    type: 'text', required: true, placeholder: 'Username', className: 'fluent-input', minlength: 3, maxlength: 64
  });
  const passwordInput = input({
    type: 'password', required: true, minlength: 6, className: 'fluent-input'
  });

  const submitButton = button({ type: 'submit', className: 'fluent-primary-button full-width' }, 'Sign In');
  const modeButton = button({ type: 'button', className: 'fluent-guest-button' }, 'Create an Account');
  const guestButton = button({ type: 'button', className: 'fluent-guest-button' }, 'Continue as Guest');

  modeButton.addEventListener('click', () => {
    isSignup = !isSignup;
    title.textContent = isSignup ? 'Sign Up' : 'Login';
    submitButton.textContent = isSignup ? 'Create Account' : 'Sign In';
    modeButton.textContent = isSignup ? 'Back to Sign In' : 'Create an Account';
    errorDiv.textContent = '';
  });

  const loginForm = form({
    className: 'fluent-login-form',
    onSubmit: async (e: Event) => {
      e.preventDefault();
      errorDiv.textContent = '';

      const username = (usernameInput as HTMLInputElement).value.trim();
      const password = (passwordInput as HTMLInputElement).value;
      try {
        const endpoint = isSignup ? '/signup' : '/login';
        const res = await apiFetch<{ handle: string; roles: string[] }>(endpoint, {
          method: 'POST', body: JSON.stringify({ username, password })
        });
        const assignedRoles = Array.isArray(res.roles) ? res.roles : ['user'];
        authActions.login(res.handle || username, assignedRoles);

        const destination = redirectTarget ? decodeURIComponent(redirectTarget) : '/';
        router.navigate(destination);
      } catch (err: any) {
        errorDiv.textContent = err?.message || 'Authentication failed';
      }
    }
  },
    div({ className: 'fluent-field' }, label({ className: 'fluent-field-label' }, 'Username'), usernameInput),
    div({ className: 'fluent-field' }, label({ className: 'fluent-field-label' }, 'Password'), passwordInput),
    submitButton,
    modeButton,
    guestButton,
    errorDiv
  );

  guestButton.addEventListener('click', () => {
    authActions.guest();
    const destination = redirectTarget ? decodeURIComponent(redirectTarget) : '/';
    router.navigate(destination);
  });

  return div({ className: 'fluent-login-card' }, title, loginForm);
}