/* ==========================================================================
   Noctelle V2 — UI Helpers with Deduplicated Toasts & Accessible Popovers
   ========================================================================== */

const activeToasts = new Map(); // message -> { el, timerId }
const recentMessages = new Map(); // message -> timestamp

export function showToast(message, type = 'info', duration = 3000) {
  const stack = document.getElementById('toast-stack');
  if (!stack || !message) return;

  const now = Date.now();
  // Deduplicate identical active or very recent toasts
  if (activeToasts.has(message)) {
    const existing = activeToasts.get(message);
    clearTimeout(existing.timerId);
    existing.timerId = scheduleToastDismiss(message, existing.el, duration);
    return;
  }
  const lastSeen = recentMessages.get(message) || 0;
  if (now - lastSeen < 2200) return;
  recentMessages.set(message, now);

  // Cap max simultaneous toasts to 2 so they never clutter the sanctuary
  while (stack.children.length >= 2) {
    const oldest = stack.firstElementChild;
    if (oldest) {
      const oldMsg = oldest.dataset.toastMsg;
      if (oldMsg && activeToasts.has(oldMsg)) {
        clearTimeout(activeToasts.get(oldMsg).timerId);
        activeToasts.delete(oldMsg);
      }
      oldest.remove();
    }
  }

  const el = document.createElement('div');
  el.className = `toast ${type === 'reward' ? 'toast-reward' : type === 'error' ? 'toast-error' : ''}`;
  el.dataset.toastMsg = message;
  el.textContent = message;
  stack.appendChild(el);

  const timerId = scheduleToastDismiss(message, el, duration);
  activeToasts.set(message, { el, timerId });
}

function scheduleToastDismiss(message, el, duration) {
  return window.setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'opacity 200ms ease, transform 200ms ease';
    window.setTimeout(() => {
      el.remove();
      activeToasts.delete(message);
    }, 220);
  }, duration);
}

export function openPopover(id) {
  const el = document.getElementById(id);
  if (!el) return;
  closeAllPopovers();
  el.classList.remove('hidden');
  const focusable = el.querySelector('button, input, select, [tabindex="0"]');
  if (focusable) focusable.focus();
}

export function closeAllPopovers() {
  document.querySelectorAll('.popover-backdrop').forEach((el) => {
    el.classList.add('hidden');
  });
}

export function initPopoverDismissal() {
  document.querySelectorAll('.popover-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeAllPopovers();
    });
  });
  document.querySelectorAll('[data-close-popover]').forEach((btn) => {
    btn.addEventListener('click', closeAllPopovers);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllPopovers();
      document.getElementById('session-complete-overlay')?.classList.add('hidden');
    }
  });
}

export function initOfflineIndicator() {
  const banner = document.getElementById('offline-banner');
  if (!banner) return;
  const sync = () => {
    banner.classList.toggle('hidden', navigator.onLine !== false);
  };
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  sync();
}

export function escapeHTML(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
