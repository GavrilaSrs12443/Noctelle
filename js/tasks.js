/* ==========================================================================
   Noctelle — To-Do List System & Active Task Timer Binding
   ========================================================================== */

import { store, uid } from './store.js';
import { escapeHTML, showToast } from './ui.js';

const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1, none: 0 };

export class TasksController {
  constructor({ onSwitchToTasks }) {
    this.onSwitchToTasks = onSwitchToTasks;
    this.statusFilter = 'all';
    this.categoryFilter = 'all';
    this.sortBy = 'newest';

    this.railListEl = document.getElementById('rail-task-list');
    this.railForm = document.getElementById('rail-quick-add-form');
    this.railInput = document.getElementById('rail-task-input');
    this.activePillText = document.getElementById('active-task-pill-text');
    this.activePillBtn = document.getElementById('active-task-pill');

    this.fullListEl = document.getElementById('tasks-full-list');
    this.summaryEl = document.getElementById('tasks-summary-count');
    this.formEl = document.getElementById('task-form');
    this.formHeading = document.getElementById('task-form-heading');
    this.editIdInput = document.getElementById('task-edit-id');
    this.titleInput = document.getElementById('task-title-input');
    this.catSelect = document.getElementById('task-category-input');
    this.customCatInput = document.getElementById('task-custom-cat-input');
    this.prioritySelect = document.getElementById('task-priority-input');
    this.targetInput = document.getElementById('task-target-input');
    this.notesInput = document.getElementById('task-notes-input');
    this.submitBtn = document.getElementById('task-submit-btn');
    this.cancelEditBtn = document.getElementById('task-cancel-edit-btn');

    this.filterPills = document.getElementById('task-filter-pills');
    this.catFilterSelect = document.getElementById('task-category-filter');
    this.sortSelect = document.getElementById('task-sort-select');

    this.bindEvents();
    this.render();

    store.subscribe((_, topic) => {
      if (['tasks', 'rewards', 'timer', 'import', 'reset', '*'].includes(topic)) {
        this.render();
      }
    });
  }

  bindEvents() {
    this.railForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = this.railInput.value.trim();
      if (!title) return;
      this.addTask({ title, category: 'Work', priority: 'none', targetSessions: 2, notes: '' });
      this.railInput.value = '';
    });

    this.activePillBtn?.addEventListener('click', () => {
      this.onSwitchToTasks?.();
    });

    document.getElementById('rail-open-all-tasks')?.addEventListener('click', () => {
      this.onSwitchToTasks?.();
    });

    this.formEl?.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = this.titleInput.value.trim();
      if (!title) return;

      let category = this.catSelect.value || 'Work';
      const customCat = this.customCatInput.value.trim();
      if (customCat) {
        category = customCat;
        store.update((s) => {
          if (!s.categories.includes(customCat)) s.categories.push(customCat);
        }, 'tasks');
      }

      const payload = {
        title,
        category,
        priority: this.prioritySelect.value || 'none',
        targetSessions: Math.min(20, Math.max(1, Number(this.targetInput.value) || 2)),
        notes: this.notesInput.value.trim(),
      };

      const editId = this.editIdInput.value;
      if (editId) {
        this.updateTask(editId, payload);
        this.resetForm();
      } else {
        this.addTask(payload);
        this.resetForm();
      }
    });

    this.cancelEditBtn?.addEventListener('click', () => this.resetForm());

    this.filterPills?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      this.statusFilter = btn.dataset.filter;
      this.filterPills.querySelectorAll('[data-filter]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      this.render();
    });

    this.catFilterSelect?.addEventListener('change', () => {
      this.categoryFilter = this.catFilterSelect.value;
      this.render();
    });

    this.sortSelect?.addEventListener('change', () => {
      this.sortBy = this.sortSelect.value;
      this.render();
    });

    const delegateClick = (e) => {
      const btn = e.target.closest('[data-task-action]');
      if (!btn) return;
      const action = btn.dataset.taskAction;
      const id = btn.dataset.id;
      if (action === 'toggle') this.toggleDone(id);
      if (action === 'focus') this.setActiveTask(id);
      if (action === 'edit') this.startEdit(id);
      if (action === 'delete') this.deleteTask(id);
    };

    this.railListEl?.addEventListener('click', delegateClick);
    this.fullListEl?.addEventListener('click', delegateClick);
  }

  addTask({ title, category, priority, targetSessions, notes }) {
    const newId = uid('task');
    store.update((s) => {
      s.tasks.unshift({
        id: newId,
        title,
        category,
        priority,
        targetSessions,
        completedSessions: 0,
        actualMinutes: 0,
        done: false,
        notes,
        createdAt: Date.now(),
      });
      if (!s.timer.activeTaskId) {
        s.timer.activeTaskId = newId;
      }
    }, 'tasks');
    showToast(`Added task: ${title}`);
  }

  updateTask(id, fields) {
    store.update((s) => {
      const task = s.tasks.find((t) => t.id === id);
      if (!task) return;
      Object.assign(task, fields);
    }, 'tasks');
    showToast('Task updated.');
  }

  toggleDone(id) {
    store.update((s) => {
      const task = s.tasks.find((t) => t.id === id);
      if (!task) return;
      task.done = !task.done;
      if (task.done) {
        task.completedAt = Date.now();
        // Attribute to a companion ONLY if the task is linked to a recorded session,
        // active focus timer, or active mission with that companion.
        const linkedSession = (s.sessions || []).find((sess) => sess.taskId === id && sess.companionId);
        const isActiveTaskDuringFocus =
          s.timer.activeTaskId === id &&
          (s.timer.status === 'running' || s.timer.status === 'paused' || s.mission?.status === 'active');

        if (linkedSession?.companionId) {
          task.completedWithCompanionId = linkedSession.companionId;
        } else if (task.lastCompanionId) {
          task.completedWithCompanionId = task.lastCompanionId;
        } else if (isActiveTaskDuringFocus) {
          task.completedWithCompanionId =
            s.mission?.status === 'active' && s.mission.companionId
              ? s.mission.companionId
              : s.companion.activeId;
        } else {
          task.completedWithCompanionId = null;
        }

        if (s.timer.activeTaskId === id) {
          const nextActive = s.tasks.find((t) => !t.done);
          s.timer.activeTaskId = nextActive ? nextActive.id : null;
        }
      } else {
        task.completedAt = null;
        task.completedWithCompanionId = null;
      }
    }, 'tasks');
  }

  setActiveTask(id) {
    store.update((s) => {
      s.timer.activeTaskId = s.timer.activeTaskId === id ? null : id;
    }, 'tasks');
    const task = store.get().tasks.find((t) => t.id === id);
    if (task && store.get().timer.activeTaskId === id) {
      showToast(`Focusing on: ${task.title}`);
    }
  }

  startEdit(id) {
    const task = store.get().tasks.find((t) => t.id === id);
    if (!task) return;
    this.editIdInput.value = task.id;
    this.titleInput.value = task.title;
    this.catSelect.value = task.category;
    this.prioritySelect.value = task.priority || 'none';
    this.targetInput.value = task.targetSessions || 2;
    this.notesInput.value = task.notes || '';
    this.formHeading.textContent = 'Edit Task';
    this.submitBtn.textContent = 'Save Changes';
    this.cancelEditBtn.classList.remove('hidden');
    this.titleInput.focus();
  }

  resetForm() {
    this.editIdInput.value = '';
    this.formEl?.reset();
    if (this.targetInput) this.targetInput.value = 2;
    if (this.formHeading) this.formHeading.textContent = 'New Task';
    if (this.submitBtn) this.submitBtn.textContent = 'Add Task';
    this.cancelEditBtn?.classList.add('hidden');
  }

  deleteTask(id) {
    store.update((s) => {
      s.tasks = s.tasks.filter((t) => t.id !== id);
      if (s.timer.activeTaskId === id) s.timer.activeTaskId = null;
    }, 'tasks');
    showToast('Task removed.');
  }

  getFilteredTasks() {
    const { tasks } = store.get();
    let list = [...tasks];
    if (this.statusFilter === 'active') list = list.filter((t) => !t.done);
    if (this.statusFilter === 'completed') list = list.filter((t) => t.done);
    if (this.categoryFilter !== 'all') list = list.filter((t) => t.category === this.categoryFilter);

    if (this.sortBy === 'priority') {
      list.sort((a, b) => (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0));
    } else if (this.sortBy === 'sessions') {
      list.sort((a, b) => (b.actualMinutes || 0) - (a.actualMinutes || 0));
    } else if (this.sortBy === 'alpha') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    return list;
  }

  renderCategoryOptions() {
    const { categories } = store.get();
    if (this.catSelect) {
      const prev = this.catSelect.value;
      this.catSelect.innerHTML = categories
        .map((c) => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`)
        .join('');
      if (categories.includes(prev)) this.catSelect.value = prev;
    }
    if (this.catFilterSelect) {
      const prev = this.categoryFilter;
      this.catFilterSelect.innerHTML =
        `<option value="all">All Categories</option>` +
        categories.map((c) => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join('');
      this.catFilterSelect.value = prev;
    }
  }

  renderTaskCard(task, activeTaskId, compact = false) {
    const isActive = task.id === activeTaskId;
    const priorityBadge =
      task.priority && task.priority !== 'none'
        ? `<span class="task-priority-${task.priority}">● ${task.priority}</span>`
        : '';
    const notesLine =
      !compact && task.notes
        ? `<div class="setting-desc" style="margin-top:4px;">${escapeHTML(task.notes)}</div>`
        : '';

    return `
      <div class="task-item ${task.done ? 'is-done' : ''} ${isActive ? 'is-active' : ''}">
        <button class="task-check" data-task-action="toggle" data-id="${task.id}"
          aria-label="${task.done ? 'Mark incomplete' : 'Mark complete'}">
          ${task.done ? '✓' : ''}
        </button>
        <div class="task-body">
          <div class="task-title">${escapeHTML(task.title)}</div>
          <div class="task-meta">
            <span class="task-tag">${escapeHTML(task.category)}</span>
            ${priorityBadge}
            <span class="tabular-nums">${task.completedSessions || 0}/${task.targetSessions || 1} sess</span>
            <span class="tabular-nums">${Math.round(task.actualMinutes || 0)}m</span>
          </div>
          ${notesLine}
        </div>
        <div class="task-actions">
          <button class="task-action-btn" data-task-action="focus" data-id="${task.id}"
            title="${isActive ? 'Unpin from timer' : 'Set as active timer task'}"
            aria-label="${isActive ? 'Unpin from timer' : 'Set as active timer task'}">
            ${isActive ? '★' : '☆'}
          </button>
          ${
            !compact
              ? `<button class="task-action-btn" data-task-action="edit" data-id="${task.id}" title="Edit task" aria-label="Edit task">✎</button>
                 <button class="task-action-btn" data-task-action="delete" data-id="${task.id}" title="Delete task" aria-label="Delete task">✕</button>`
              : ''
          }
        </div>
      </div>
    `;
  }

  render() {
    const state = store.get();
    const activeId = state.timer.activeTaskId;
    const activeTask = state.tasks.find((t) => t.id === activeId);

    this.renderCategoryOptions();

    if (this.activePillText) {
      this.activePillText.textContent = activeTask
        ? `${activeTask.title} (${activeTask.completedSessions || 0}/${activeTask.targetSessions})`
        : 'Select Task';
    }

    if (this.summaryEl) {
      const doneCount = state.tasks.filter((t) => t.done).length;
      this.summaryEl.textContent = `${doneCount} of ${state.tasks.length} completed`;
    }

    // Rail list (top 8 active + recent)
    if (this.railListEl) {
      const railTasks = [...state.tasks]
        .sort((a, b) => Number(a.done) - Number(b.done) || (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, 8);
      this.railListEl.innerHTML = railTasks.length
        ? railTasks.map((t) => this.renderTaskCard(t, activeId, true)).join('')
        : `<div class="empty-state">Add a task above to track your focus sessions here.</div>`;
    }

    // Full tasks list
    if (this.fullListEl) {
      const filtered = this.getFilteredTasks();
      this.fullListEl.innerHTML = filtered.length
        ? filtered.map((t) => this.renderTaskCard(t, activeId, false)).join('')
        : `<div class="empty-state">No tasks match this filter yet. Create one on the left to begin.</div>`;
    }
  }
}
