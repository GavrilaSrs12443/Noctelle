/* ==========================================================================
   Noctelle V2 — UI Helpers with Deduplicated Toasts & Accessible Popovers
   ========================================================================== */

const activeToasts = new Map(); // toastKey -> { el, dismissTimerId, removeTimerId }
const recentMessages = new Map(); // message -> timestamp

function cancelToastTimers(entry) {
  if (!entry) return;
  if (entry.dismissTimerId) {
    clearTimeout(entry.dismissTimerId);
    entry.dismissTimerId = null;
  }
  if (entry.removeTimerId) {
    clearTimeout(entry.removeTimerId);
    entry.removeTimerId = null;
  }
}

export function showToast(message, type = 'info', duration = 3000, options = {}) {
  const stack = document.getElementById('toast-stack');
  if (!stack || !message) return;

  const replaceKey = options?.key ? `key:${options.key}` : null;
  const toastKey = replaceKey || message;
  const typeClass = type === 'reward' ? 'toast-reward' : type === 'error' ? 'toast-error' : '';

  // Single-slot replaceable notification (e.g., theme updates) — always reflect latest state immediately
  if (activeToasts.has(toastKey)) {
    const existing = activeToasts.get(toastKey);
    cancelToastTimers(existing);
    existing.el.className = `toast ${typeClass}`.trim();
    existing.el.style.opacity = '';
    existing.el.style.transform = '';
    existing.el.style.transition = '';
    existing.el.dataset.toastKey = toastKey;
    existing.el.dataset.toastMsg = message;
    existing.el.textContent = message;
    if (!existing.el.isConnected) {
      stack.appendChild(existing.el);
    }
    scheduleToastDismiss(toastKey, existing, duration);
    return;
  }

  // Deduplicate identical recent non-keyed toasts
  if (!replaceKey) {
    const now = Date.now();
    const lastSeen = recentMessages.get(message) || 0;
    if (now - lastSeen < 2200) return;
    recentMessages.set(message, now);
  }

  // Cap max simultaneous toasts to 2 so they never clutter the sanctuary
  while (stack.children.length >= 2) {
    const oldest = stack.firstElementChild;
    if (!oldest) break;
    const oldKey = oldest.dataset.toastKey || oldest.dataset.toastMsg;
    if (oldKey && activeToasts.has(oldKey)) {
      cancelToastTimers(activeToasts.get(oldKey));
      activeToasts.delete(oldKey);
    }
    oldest.remove();
  }

  const el = document.createElement('div');
  el.className = `toast ${typeClass}`.trim();
  el.dataset.toastKey = toastKey;
  el.dataset.toastMsg = message;
  el.textContent = message;
  stack.appendChild(el);

  const entry = { el, dismissTimerId: null, removeTimerId: null };
  activeToasts.set(toastKey, entry);
  scheduleToastDismiss(toastKey, entry, duration);
}

function scheduleToastDismiss(toastKey, entry, duration) {
  entry.dismissTimerId = window.setTimeout(() => {
    entry.dismissTimerId = null;
    entry.el.style.opacity = '0';
    entry.el.style.transform = 'translateY(-6px)';
    entry.el.style.transition = 'opacity 200ms ease, transform 200ms ease';
    entry.removeTimerId = window.setTimeout(() => {
      entry.removeTimerId = null;
      entry.el.remove();
      if (activeToasts.get(toastKey) === entry) {
        activeToasts.delete(toastKey);
      }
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
