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

let activePopoverId = null;
let activePopoverTrigger = null;

export function trapFocusInContainer(e, container) {
  if (e.key !== 'Tab' || !container) return;
  const focusables = Array.from(
    container.querySelectorAll(
      'button:not(.hidden):not(:disabled), [href], input:not(.hidden):not(:disabled), select:not(.hidden):not(:disabled), textarea:not(.hidden):not(:disabled), [tabindex]:not([tabindex="-1"]):not(.hidden)'
    )
  ).filter((el) => el.offsetParent !== null);
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey) {
    if (document.activeElement === first || !container.contains(document.activeElement)) {
      e.preventDefault();
      last.focus();
    }
  } else if (document.activeElement === last || !container.contains(document.activeElement)) {
    e.preventDefault();
    first.focus();
  }
}

function setPopoverTriggerExpanded(id, expanded) {
  if (!id) return;
  document.querySelectorAll(`[aria-controls="${id}"]`).forEach((btn) => {
    btn.setAttribute('aria-expanded', String(Boolean(expanded)));
  });
}

export function getActivePopover() {
  return document.querySelector('.popover-backdrop:not(.hidden)');
}

export function isConfirmDialogOpen() {
  return confirmDialogOpen;
}

export function hasBlockingModalOpen() {
  if (confirmDialogOpen) return true;
  if (getActivePopover()) return true;
  const cel = document.getElementById('session-complete-overlay');
  if (cel && !cel.classList.contains('hidden')) return true;
  return false;
}

export function openPopover(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const prevTrigger = activePopoverId
    ? activePopoverTrigger
    : (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  closeAllPopovers({ restoreFocus: false });
  activePopoverId = id;
  activePopoverTrigger = prevTrigger;
  el.classList.remove('hidden');
  setPopoverTriggerExpanded(id, true);
  const focusable = el.querySelector('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]');
  if (focusable) focusable.focus();
}

export function closeAllPopovers({ restoreFocus = true } = {}) {
  const hadOpen = Boolean(getActivePopover());
  const prevId = activePopoverId;
  const prevTrigger = activePopoverTrigger;
  document.querySelectorAll('.popover-backdrop').forEach((el) => {
    el.classList.add('hidden');
  });
  if (prevId) setPopoverTriggerExpanded(prevId, false);
  activePopoverId = null;
  activePopoverTrigger = null;
  if (restoreFocus && hadOpen && prevTrigger && prevTrigger.isConnected) {
    try { prevTrigger.focus(); } catch {}
  }
  return hadOpen;
}

export function initPopoverDismissal() {
  document.querySelectorAll('.popover-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeAllPopovers({ restoreFocus: true });
    });
  });
  document.querySelectorAll('[data-close-popover]').forEach((btn) => {
    btn.addEventListener('click', () => closeAllPopovers({ restoreFocus: true }));
  });
  // Keep Tab focus trapped inside open modal popovers (Escape is coordinated in main.js)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || confirmDialogOpen) return;
    const openPop = getActivePopover();
    if (openPop) trapFocusInContainer(e, openPop);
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

/* ==========================================================================
   Reusable Accessible Confirmation Dialog
   - Single-instance with re-entrancy guard (prevents duplicate dialogs)
   - Focus trap, capture-phase Escape (never closes underlying drawers/popovers),
     safe initial focus on Cancel, and focus restoration on close
   ========================================================================== */
let confirmDialogOpen = false;

const CONFIRM_ICONS = {
  standard:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5h.01"/></svg>',
  destructive:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M12 3L2.8 19.2a1.2 1.2 0 0 0 1.04 1.8h16.32a1.2 1.2 0 0 0 1.04-1.8L12 3z"/><path d="M12 9.5v4.5M12 17h.01"/></svg>',
};

function applyButtonVariant(btn, variant) {
  btn.classList.remove('btn-primary', 'btn-secondary', 'btn-tertiary', 'btn-danger');
  if (variant === 'danger') btn.classList.add('btn-danger');
  else if (variant === 'secondary') btn.classList.add('btn-secondary');
  else if (variant === 'tertiary') btn.classList.add('btn-tertiary');
  else btn.classList.add('btn-primary');
}

export function confirmDialog({
  title = 'Confirm Action',
  description = '',
  tone = 'standard',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmVariant = null,
  extraAction = null,
} = {}) {
  const backdrop = document.getElementById('confirm-dialog-backdrop');
  const panel = document.getElementById('confirm-dialog-panel');
  const iconEl = document.getElementById('confirm-dialog-icon');
  const titleEl = document.getElementById('confirm-dialog-title');
  const descEl = document.getElementById('confirm-dialog-desc');
  const actionsEl = document.getElementById('confirm-dialog-actions');
  const cancelBtn = document.getElementById('confirm-dialog-cancel');
  const extraBtn = document.getElementById('confirm-dialog-extra');
  const confirmBtn = document.getElementById('confirm-dialog-confirm');

  if (!backdrop || !panel || !cancelBtn || !confirmBtn || confirmDialogOpen) {
    return Promise.resolve(null);
  }

  confirmDialogOpen = true;
  const triggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const isDestructive = tone === 'destructive';

  panel.setAttribute('role', isDestructive ? 'alertdialog' : 'dialog');
  panel.classList.toggle('is-destructive', isDestructive);
  if (iconEl) iconEl.innerHTML = isDestructive ? CONFIRM_ICONS.destructive : CONFIRM_ICONS.standard;
  if (titleEl) titleEl.textContent = title;
  if (descEl) {
    descEl.textContent = description;
    descEl.classList.toggle('hidden', !description);
  }

  cancelBtn.textContent = cancelLabel;
  confirmBtn.textContent = confirmLabel;
  applyButtonVariant(confirmBtn, confirmVariant || (isDestructive ? 'danger' : 'primary'));

  const hasExtra = Boolean(extraAction && extraAction.label && extraBtn);
  if (extraBtn) {
    extraBtn.classList.toggle('hidden', !hasExtra);
    if (hasExtra) {
      extraBtn.textContent = extraAction.label;
      applyButtonVariant(extraBtn, extraAction.variant || 'primary');
    }
  }
  if (actionsEl) {
    actionsEl.classList.toggle('is-stacked', hasExtra);
  }

  backdrop.classList.remove('hidden');
  backdrop.setAttribute('aria-hidden', 'false');

  return new Promise((resolve) => {
    let settled = false;
    const openedAt = performance.now();

    const getFocusable = () =>
      Array.from(panel.querySelectorAll('button:not(.hidden):not(:disabled)'));

    const cleanup = (result) => {
      if (settled) return;
      settled = true;
      confirmDialogOpen = false;

      backdrop.classList.add('hidden');
      backdrop.setAttribute('aria-hidden', 'true');

      window.removeEventListener('keydown', onKeyDown, true);
      backdrop.removeEventListener('click', onBackdropClick);
      cancelBtn.removeEventListener('click', onCancel);
      confirmBtn.removeEventListener('click', onConfirm);
      extraBtn?.removeEventListener('click', onExtra);

      if (triggerEl && triggerEl.isConnected) {
        try { triggerEl.focus(); } catch {}
      }
      resolve(result);
    };

    const onCancel = () => cleanup(null);
    const onConfirm = () => cleanup('confirm');
    const onExtra = () => cleanup(extraAction?.value || 'extra');
    const onBackdropClick = (e) => {
      if (e.target === backdrop && performance.now() - openedAt > 180) cleanup(null);
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        cleanup(null);
        return;
      }
      if (e.key === 'Tab') {
        const focusables = getFocusable();
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !panel.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    backdrop.addEventListener('click', onBackdropClick);
    cancelBtn.addEventListener('click', onCancel);
    confirmBtn.addEventListener('click', onConfirm);
    if (hasExtra) extraBtn.addEventListener('click', onExtra);

    // Safe initial focus: always start on Cancel to prevent accidental destructive confirmation
    requestAnimationFrame(() => cancelBtn.focus());
  });
}
