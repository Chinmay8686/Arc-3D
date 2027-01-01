/* Shared UI interactions for Arc3D static pages */
(function () {
  'use strict';

  function syncCardVisibility(el) {
    const pillOk = el.dataset.pillMatch !== '0';
    const searchOk = el.dataset.searchMatch !== '0';
    el.style.display = (pillOk && searchOk) ? '' : 'none';
  }

  // Pill filter groups (visual toggle + optional target card filtering)
  document.querySelectorAll('[data-pill-group]').forEach(group => {
    const pills = group.querySelectorAll('.filter-pill');
    pills.forEach(pill => {
      pill.addEventListener('click', () => {
        pills.forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        const filterKey = pill.getAttribute('data-filter');
        const targetSelector = group.getAttribute('data-target');
        if (targetSelector && filterKey) {
          document.querySelectorAll(targetSelector).forEach(card => {
            const tags = (card.getAttribute('data-tags') || '').toLowerCase();
            card.dataset.pillMatch = (filterKey === 'all' || tags.includes(filterKey.toLowerCase())) ? '1' : '0';
            syncCardVisibility(card);
          });
        }
      });
    });
  });

  // Search box live filter
  document.querySelectorAll('[data-search-target]').forEach(input => {
    const sel = input.getAttribute('data-search-target');
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      document.querySelectorAll(sel).forEach(el => {
        el.dataset.searchMatch = (!q || el.textContent.toLowerCase().includes(q)) ? '1' : '0';
        syncCardVisibility(el);
      });
    });
  });

  // Toggleable format chips (Share resources page)
  document.querySelectorAll('[data-toggle-chip]').forEach(chip => {
    chip.addEventListener('click', () => {
      chip.classList.toggle('active');
      const label = chip.getAttribute('data-label') || chip.textContent.replace('✓ ', '');
      chip.textContent = chip.classList.contains('active') ? '✓ ' + label : label;
    });
  });

  // Segmented role switch (only for standalone static pages without module auth)
  const segBtns = document.querySelectorAll('[data-role-seg]');
  if (segBtns.length && !document.getElementById('authTabs')) {
    let selectedRole = 'client';
    segBtns.forEach(b => {
      b.addEventListener('click', () => {
        segBtns.forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        selectedRole = b.getAttribute('data-role-seg');
      });
    });
    const form = document.getElementById('signInForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        window.location.href = selectedRole === 'developer' ? 'project-requests.html' : 'find-developer.html';
      });
    }
  }

  // Static fallback only if no dynamic module controls #developersGrid
  if (!document.getElementById('developersGrid')) {
    document.querySelectorAll('[data-select-dev]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cards = document.querySelectorAll('.dev-select-card');
        cards.forEach(c => {
          c.classList.remove('card-lavender');
          c.classList.add('card');
          const b = c.querySelector('.dev-status-badge');
          if (b) { b.className = 'badge badge-success dev-status-badge'; b.textContent = 'Available'; }
          const selBtn = c.querySelector('[data-select-dev]');
          if (selBtn) selBtn.style.display = 'inline-flex';
          const profBtn = c.querySelector('.dev-prof-btn');
          if (profBtn) { profBtn.className = 'btn btn-outline btn-sm dev-prof-btn'; }
        });
        const card = btn.closest('.dev-select-card');
        if (card) {
          card.classList.remove('card');
          card.classList.add('card-lavender');
          const b = card.querySelector('.dev-status-badge');
          if (b) { b.className = 'badge badge-lavender-dark dev-status-badge'; b.textContent = '✓ Selected'; }
          btn.style.display = 'none';
          const profBtn = card.querySelector('.dev-prof-btn');
          if (profBtn) { profBtn.className = 'btn btn-plum btn-sm dev-prof-btn'; }
        }
      });
    });
  }

  // Static dropzone fallback only if no ES module page handles #dropzoneBox
  const dz = document.getElementById('dropzoneBox');
  const fileInput = document.getElementById('fileInput');
  const fileList = document.getElementById('fileRowsList');
  const isModuleManagedDropzone = document.getElementById('uploadStatus') !== null;
  if (dz && fileInput && fileList && !isModuleManagedDropzone) {
    const addRow = (name, size) => {
      const row = document.createElement('div');
      row.className = 'file-row';
      row.innerHTML = `<div class="flex items-center gap-2"><span class="text-sm">📄</span><strong class="text-sm">${name}</strong><span class="text-xs text-muted">${size}</span></div><button type="button" class="btn btn-outline btn-sm" style="padding:4px 10px" onclick="this.closest('.file-row').remove()">Remove</button>`;
      fileList.appendChild(row);
    };
    dz.addEventListener('click', () => fileInput.click());
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault(); dz.classList.remove('dragover');
      Array.from(e.dataTransfer.files).forEach(f => addRow(f.name, (f.size / (1024 * 1024)).toFixed(1) + ' MB'));
    });
    fileInput.addEventListener('change', () => {
      Array.from(fileInput.files).forEach(f => addRow(f.name, (f.size / (1024 * 1024)).toFixed(1) + ' MB'));
    });
  }
})();
