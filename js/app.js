/* Shared UI interactions for Arc3D static pages */
(function () {
  'use strict';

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
            card.style.display = (filterKey === 'all' || tags.includes(filterKey.toLowerCase())) ? '' : 'none';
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
        el.style.display = (!q || el.textContent.toLowerCase().includes(q)) ? '' : 'none';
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

  // Segmented role switch (Sign in page)
  const segBtns = document.querySelectorAll('[data-role-seg]');
  if (segBtns.length) {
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

  // Developer selection cards (Find a developer page)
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

  // Dropzone file list addition (Share resources & Upload project)
  const dz = document.getElementById('dropzoneBox');
  const fileInput = document.getElementById('fileInput');
  const fileList = document.getElementById('fileRowsList');
  if (dz && fileInput && fileList) {
    const selectedFiles = [];
    window.Arc3DSelectedFiles = selectedFiles;

    const escapeName = (str) => String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    const formatSize = (bytes) => {
      if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    };

    const addFile = (file) => {
      const id = 'f_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      selectedFiles.push({ id, file });

      const row = document.createElement('div');
      row.className = 'file-row';
      row.dataset.fileId = id;
      row.innerHTML = `<div class="flex items-center gap-2"><span class="text-sm">📄</span><strong class="text-sm">${escapeName(file.name)}</strong><span class="text-xs text-muted">${formatSize(file.size)}</span></div><button type="button" class="btn btn-outline btn-sm" style="padding:4px 10px" data-remove-file="${id}">Remove</button>`;
      const removeBtn = row.querySelector('[data-remove-file]');
      removeBtn.addEventListener('click', () => {
        const idx = selectedFiles.findIndex((item) => item.id === id);
        if (idx >= 0) selectedFiles.splice(idx, 1);
        row.remove();
        document.dispatchEvent(new CustomEvent('arc3d:files-changed', { detail: { files: selectedFiles.map((s) => s.file) } }));
      });
      fileList.appendChild(row);
    };

    const handleFiles = (files) => {
      Array.from(files || []).forEach(addFile);
      document.dispatchEvent(new CustomEvent('arc3d:files-changed', { detail: { files: selectedFiles.map((s) => s.file) } }));
    };

    dz.addEventListener('click', () => fileInput.click());
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
      handleFiles(e.dataTransfer.files);
    });
    fileInput.addEventListener('change', () => {
      handleFiles(fileInput.files);
      fileInput.value = '';
    });
  }
})();
