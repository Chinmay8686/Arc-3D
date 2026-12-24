/* Centralized API client & shared helpers for Arc3D (same-origin /api when served by Express, localhost:5000/api on static dev servers) */
(function (global) {
  'use strict';

  const TOKEN_KEY = 'arc3d_token';
  const USER_KEY = 'arc3d_current_user';
  const DRAFT_KEY = 'arc3d_draft_project';
  const DELIVERABLES_KEY = 'arc3d_deliverables_cache';

  const DEFAULT_TIMEOUT_MS = 30000;
  const UPLOAD_TIMEOUT_MS = 120000;

  const SUPPORTED_VIEWER_EXTS = ['.glb', '.gltf', '.obj', '.fbx'];
  const ALLOWED_UPLOAD_EXTS = [
    '.glb', '.gltf', '.obj', '.fbx', '.blend', '.stl',
    '.zip', '.png', '.jpg', '.jpeg', '.webp',
  ];

  function isAdminPage() {
    return /\/admin(\/|$)/i.test(window.location.pathname.replace(/\\/g, '/'));
  }

  function pageHref(relativeFromRoot) {
    const clean = String(relativeFromRoot || '').replace(/^\/+/, '');
    return isAdminPage() ? '../' + clean : clean;
  }

  function normalizeBaseUrl(raw) {
    const value = (raw || '/api').trim();
    if (/^https?:\/\//i.test(value)) {
      return value.replace(/\/+$/, '');
    }
    const prefixed = value.startsWith('/') ? value : '/' + value;
    return prefixed.replace(/\/+$/, '') || '/api';
  }

  function resolveDefaultApiBase() {
    if (global.ARC3D_API_URL) {
      return global.ARC3D_API_URL;
    }
    try {
      const { protocol, hostname, port } = window.location;
      const isLocalHost =
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '[::1]';

      // When opened via file:// or a local static server (e.g. VS Code Live Server on :5500),
      // relative /api POST requests hit the static server and fail with 405 Method Not Allowed.
      if (protocol === 'file:') {
        return 'http://localhost:5000/api';
      }
      if (isLocalHost && port && port !== '80' && port !== '443' && port !== '5000') {
        return `http://${hostname}:5000/api`;
      }
    } catch (_) {
      // Fall through to same-origin /api
    }
    return '/api';
  }

  const API_BASE = normalizeBaseUrl(resolveDefaultApiBase());

  function getApiOrigin() {
    try {
      return new URL(API_BASE, window.location.origin).origin;
    } catch (_) {
      return window.location.origin;
    }
  }

  function buildUrl(path) {
    if (/^https?:\/\//i.test(path)) return path;
    const cleanPath = String(path || '').startsWith('/') ? path : '/' + path;
    return API_BASE + cleanPath;
  }

  function resolveAssetUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    const trimmed = rawUrl.trim();
    if (!trimmed) return '';
    if (/^(javascript|vbscript|data):/i.test(trimmed)) return '';

    try {
      const origin = trimmed.startsWith('/api') ? getApiOrigin() : getApiOrigin();
      const parsed = new URL(trimmed, origin);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.toString();
    } catch (_) {
      return '';
    }
  }

  function isSameApiOrigin(rawUrl) {
    try {
      const target = new URL(resolveAssetUrl(rawUrl), window.location.origin);
      return target.origin === getApiOrigin() || target.origin === window.location.origin;
    } catch (_) {
      return false;
    }
  }

  function getFileExtension(urlOrName) {
    if (!urlOrName || typeof urlOrName !== 'string') return '';
    let pathname = urlOrName.trim();
    try {
      pathname = new URL(pathname, window.location.origin).pathname;
    } catch (_) {
      pathname = pathname.split('?')[0].split('#')[0];
    }
    const idx = pathname.lastIndexOf('.');
    return idx >= 0 ? pathname.slice(idx).toLowerCase() : '';
  }

  function isViewable3D(urlOrName) {
    return SUPPORTED_VIEWER_EXTS.includes(getFileExtension(urlOrName));
  }

  class ApiError extends Error {
    constructor(message, status, data, code) {
      super(message || 'Request failed');
      this.name = 'ApiError';
      this.status = status || 0;
      this.data = data || null;
      this.code = code || null;
    }
  }

  // ---- Storage / Session helpers ----
  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function setSession(token, user) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch (_) { /* storage unavailable */ }
  }

  function clearSession() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch (_) { /* storage unavailable */ }
  }

  function getCurrentUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function getDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveDraft(patch) {
    const next = Object.assign({}, getDraft(), patch || {});
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
    } catch (_) { /* ignore */ }
    return next;
  }

  function clearDraft() {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch (_) { /* ignore */ }
  }

  function getDeliverableCache() {
    try {
      const raw = localStorage.getItem(DELIVERABLES_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function cacheDeliverable(projectId, deliverable) {
    if (!projectId || !deliverable || !deliverable.url) return;
    const map = getDeliverableCache();
    map[String(projectId)] = Object.assign({}, deliverable, {
      cachedAt: new Date().toISOString(),
    });
    try {
      localStorage.setItem(DELIVERABLES_KEY, JSON.stringify(map));
    } catch (_) { /* ignore */ }
  }

  function getCachedDeliverable(projectId) {
    if (!projectId) return null;
    const map = getDeliverableCache();
    return map[String(projectId)] || null;
  }

  // ---- Project metadata & link extraction ----
  function parseProjectInfo(proInfo) {
    if (!proInfo) {
      return { description: '', referenceFile: null, raw: '', title: '' };
    }
    if (typeof proInfo === 'object') {
      const desc = proInfo.description || proInfo.pro_info || '';
      return {
        description: desc,
        title: proInfo.name || proInfo.title || '',
        referenceFile: proInfo.referenceFile || null,
        deliverable: proInfo.deliverable || null,
        raw: JSON.stringify(proInfo),
      };
    }
    const str = String(proInfo).trim();
    if (str.startsWith('{') && str.endsWith('}')) {
      try {
        const parsed = JSON.parse(str);
        return {
          description: parsed.description || '',
          title: parsed.name || parsed.title || '',
          referenceFile: parsed.referenceFile || null,
          deliverable: parsed.deliverable || null,
          meta: parsed,
          raw: str,
        };
      } catch (_) {
        // Fall through to plain text
      }
    }
    return { description: str, title: '', referenceFile: null, deliverable: null, raw: str };
  }

  function getProjectTitle(project) {
    if (!project) return 'Untitled project';
    const info = parseProjectInfo(project.pro_info);
    if (info.title) return info.title;
    if (info.description) {
      const firstLine = info.description.split(/\r?\n/)[0].trim();
      return firstLine.length > 64 ? firstLine.slice(0, 61) + '...' : firstLine;
    }
    return `Project #${project.pro_id}`;
  }

  function getProjectModelLink(project) {
    if (!project) return null;

    // 1. Forward-compatible direct backend fields if present
    const directUrl =
      project.model_url ||
      project.deliverable_url ||
      (project.deliverable && project.deliverable.url) ||
      '';
    if (directUrl) {
      return {
        url: resolveAssetUrl(directUrl),
        rawUrl: directUrl,
        originalName: (project.deliverable && project.deliverable.originalName) || filenameFromUrl(directUrl),
        size: (project.deliverable && project.deliverable.size) || null,
        provider: (project.deliverable && project.deliverable.provider) || 'backend',
        source: 'deliverable',
      };
    }

    // 2. Cached deliverable returned by POST /api/projects/:id/deliverables
    const cached = getCachedDeliverable(project.pro_id);
    if (cached && cached.url) {
      return {
        url: resolveAssetUrl(cached.url),
        rawUrl: cached.url,
        originalName: cached.originalName || filenameFromUrl(cached.url),
        size: cached.size || null,
        provider: cached.provider || 'local-disk',
        source: 'deliverable-cache',
      };
    }

    // 3. Parsed referenceFile / deliverable inside pro_info JSON
    const info = parseProjectInfo(project.pro_info);
    const ref = info.deliverable || info.referenceFile;
    if (ref && ref.url) {
      return {
        url: resolveAssetUrl(ref.url),
        rawUrl: ref.url,
        originalName: ref.originalName || filenameFromUrl(ref.url),
        size: ref.size || null,
        provider: ref.provider || 'backend',
        source: info.deliverable ? 'deliverable' : 'reference',
      };
    }

    return null;
  }

  function filenameFromUrl(url) {
    try {
      const path = new URL(url, window.location.origin).pathname;
      const name = path.split('/').filter(Boolean).pop();
      return name ? decodeURIComponent(name) : 'model';
    } catch (_) {
      return 'model';
    }
  }

  // ---- Core HTTP request ----
  function handleUnauthorized(options) {
    clearSession();
    if (options && options.skipAuthRedirect) return;
    const path = window.location.pathname.replace(/\\/g, '/');
    if (/signin\.html$/i.test(path)) return;
    const returnTo = encodeURIComponent(window.location.pathname.split('/').pop() + window.location.search);
    window.location.href = pageHref(`signin.html?reason=session_expired&next=${returnTo}`);
  }

  async function request(path, options) {
    const opts = Object.assign({ method: 'GET', auth: true, responseType: 'json' }, options);
    const isFormData = typeof FormData !== 'undefined' && opts.body instanceof FormData;
    const timeoutMs = opts.timeout || (isFormData ? UPLOAD_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);

    const headers = Object.assign({}, opts.headers || {});
    if (opts.auth !== false) {
      const token = getToken();
      if (token && !headers.Authorization) {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    let body = opts.body;
    if (body !== undefined && body !== null && !isFormData && typeof body === 'object' && !(body instanceof Blob) && !(body instanceof ArrayBuffer)) {
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
      body = JSON.stringify(body);
    }

    if (!headers.Accept && opts.responseType === 'json') {
      headers.Accept = 'application/json';
    }

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (opts.signal) {
      if (opts.signal.aborted) controller.abort();
      else opts.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort('timeout'), timeoutMs);

    try {
      const res = await fetch(buildUrl(path), {
        method: opts.method,
        headers,
        body,
        credentials: 'same-origin',
        signal: controller.signal,
      });

      if (opts.responseType === 'raw') {
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          let msg = `Request failed (${res.status})`;
          try {
            const parsed = JSON.parse(errText);
            if (parsed && parsed.message) msg = parsed.message;
          } catch (_) {
            if (errText && errText.length < 200) msg = errText;
          }
          if (res.status === 401 && opts.auth !== false) handleUnauthorized(opts);
          throw new ApiError(msg, res.status, null);
        }
        return res;
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      let payload = null;
      if (opts.responseType === 'blob') {
        if (res.ok) {
          return await res.blob();
        }
        const errText = await res.text().catch(() => '');
        try { payload = JSON.parse(errText); } catch (_) { payload = null; }
      } else if (opts.responseType === 'text') {
        const text = await res.text();
        if (res.ok) return text;
        try { payload = JSON.parse(text); } catch (_) { payload = { message: text }; }
      } else if (contentType.includes('application/json')) {
        payload = await res.json().catch(() => null);
      } else {
        const text = await res.text().catch(() => '');
        payload = text ? { message: text.slice(0, 200) } : null;
      }

      if (!res.ok) {
        const msg = (payload && payload.message) || defaultStatusMessage(res.status);
        if (res.status === 401 && opts.auth !== false) {
          handleUnauthorized(opts);
        }
        throw new ApiError(msg, res.status, payload);
      }

      return payload;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (err && err.name === 'AbortError') {
        const timedOut = controller.signal.reason === 'timeout';
        throw new ApiError(
          timedOut ? `Request timed out after ${Math.round(timeoutMs / 1000)}s.` : 'Request was cancelled.',
          0,
          null,
          timedOut ? 'TIMEOUT' : 'ABORTED'
        );
      }
      throw new ApiError(
        'Cannot reach the Arc3D server. Make sure the backend is running on port 5000.',
        0,
        null,
        'NETWORK'
      );
    } finally {
      clearTimeout(timer);
      if (opts.signal) opts.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  function defaultStatusMessage(status) {
    if (status === 400) return 'Please check your input and try again.';
    if (status === 401) return 'Please sign in to continue.';
    if (status === 403) return 'You do not have permission to perform this action.';
    if (status === 404) return 'The requested resource was not found.';
    if (status === 405) return 'Method not allowed (405). Open Arc3D from http://localhost:5000 or make sure the backend server is running on port 5000.';
    if (status === 409) return 'A conflicting record already exists.';
    if (status === 413) return 'The uploaded file exceeds the maximum allowed size.';
    if (status >= 500) return 'Server error. Please try again in a moment.';
    return `Request failed (${status}).`;
  }

  // Upload FormData with XMLHttpRequest for live progress callbacks
  function uploadWithProgress(path, formData, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', buildUrl(path), true);
      xhr.timeout = UPLOAD_TIMEOUT_MS;
      const token = getToken();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Accept', 'application/json');

      if (xhr.upload && typeof onProgress === 'function') {
        xhr.upload.addEventListener('progress', (e) => {
          if (e.lengthComputable && e.total > 0) {
            onProgress(Math.round((e.loaded / e.total) * 100), e.loaded, e.total);
          }
        });
      }

      xhr.addEventListener('load', () => {
        let data = null;
        try {
          data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch (_) {
          data = null;
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          const msg = (data && data.message) || defaultStatusMessage(xhr.status);
          if (xhr.status === 401) handleUnauthorized({});
          reject(new ApiError(msg, xhr.status, data));
        }
      });

      xhr.addEventListener('error', () => {
        reject(new ApiError('Upload failed due to a network error.', 0, null, 'NETWORK'));
      });

      xhr.addEventListener('timeout', () => {
        reject(new ApiError('Upload timed out. Please try again.', 0, null, 'TIMEOUT'));
      });

      xhr.send(formData);
    });
  }

  // ---- Typed endpoint wrappers matching backend/src/routes/index.js ----
  const auth = {
    async login(email, password) {
      const res = await request('/auth/login', {
        method: 'POST',
        auth: false,
        body: { email, password },
        skipAuthRedirect: true,
      });
      if (res && res.token) {
        setSession(res.token, res.user);
      }
      return res;
    },
    async register(payload) {
      return request('/auth/register', {
        method: 'POST',
        auth: false,
        body: payload,
        skipAuthRedirect: true,
      });
    },
    async me() {
      const res = await request('/auth/me', { method: 'GET' });
      if (res && res.user) {
        setSession(getToken(), res.user);
      }
      return res;
    },
    logout(redirect) {
      clearSession();
      clearDraft();
      if (redirect !== false) {
        window.location.href = pageHref('signin.html');
      }
    },
  };

  const developers = {
    list: () => request('/developers'),
  };

  const packages = {
    list: () => request('/packages'),
    create: (payload) => request('/packages', { method: 'POST', body: payload }),
  };

  const projects = {
    list: () => request('/projects'),
    async create(formData, onProgress) {
      if (typeof onProgress === 'function') {
        return uploadWithProgress('/projects', formData, onProgress);
      }
      return request('/projects', { method: 'POST', body: formData });
    },
    async uploadDeliverable(projectId, formData, onProgress) {
      const data = typeof onProgress === 'function'
        ? await uploadWithProgress(`/projects/${encodeURIComponent(projectId)}/deliverables`, formData, onProgress)
        : await request(`/projects/${encodeURIComponent(projectId)}/deliverables`, { method: 'POST', body: formData });
      if (data && data.deliverable) {
        cacheDeliverable(data.pro_id || projectId, data.deliverable);
      }
      return data;
    },
  };

  const revisions = {
    list: (projectId) => request(`/projects/${encodeURIComponent(projectId)}/revisions`),
    create: (projectId, prorev_description) =>
      request(`/projects/${encodeURIComponent(projectId)}/revisions`, {
        method: 'POST',
        body: { prorev_description },
      }),
  };

  const payments = {
    list: () => request('/payments'),
    create: (payload) => request('/payments', { method: 'POST', body: payload }),
  };

  const admin = {
    users: () => request('/admin/users'),
    reports: () => request('/admin/reports'),
  };

  // ---- UI helpers ----
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatCurrencyINR(amount) {
    const num = Number(amount || 0);
    return '₹' + num.toLocaleString('en-IN', {
      minimumFractionDigits: num % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });
  }

  function formatDate(isoOrDate) {
    if (!isoOrDate) return '—';
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return String(isoOrDate);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function formatBytes(bytes) {
    const n = Number(bytes || 0);
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function getInitials(name) {
    if (!name) return 'U';
    return String(name)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('');
  }

  function showNotice(targetEl, type, message) {
    if (!targetEl) return;
    if (!message) {
      targetEl.style.display = 'none';
      targetEl.textContent = '';
      return;
    }
    const palette = {
      error: { bg: 'rgba(225, 29, 72, 0.12)', border: 'rgba(225, 29, 72, 0.35)', color: '#FDA4AF' },
      warning: { bg: 'var(--warning-bg)', border: 'rgba(248, 209, 158, 0.35)', color: 'var(--warning-fg)' },
      success: { bg: 'var(--success-bg)', border: 'rgba(180, 232, 209, 0.35)', color: 'var(--success-fg)' },
      info: { bg: 'var(--info-bg)', border: 'rgba(147, 197, 253, 0.35)', color: 'var(--info-fg)' },
    }[type] || { bg: 'var(--surface-inner)', border: 'var(--border)', color: 'var(--text-muted)' };

    targetEl.style.display = 'block';
    targetEl.style.padding = '12px 16px';
    targetEl.style.borderRadius = '10px';
    targetEl.style.fontSize = '13px';
    targetEl.style.fontWeight = '500';
    targetEl.style.background = palette.bg;
    targetEl.style.border = `1px solid ${palette.border}`;
    targetEl.style.color = palette.color;
    targetEl.textContent = message;
  }

  function updateHeaderUser() {
    const user = getCurrentUser();
    const avatars = document.querySelectorAll('.avatar-circle');
    const pills = document.querySelectorAll('.workspace-pill');

    if (user) {
      const name = user.full_name || user.name || user.email || 'User';
      avatars.forEach((el) => {
        el.textContent = getInitials(name);
        el.title = `${name} (${user.role}) — Click to sign out`;
        el.style.cursor = 'pointer';
        if (!el.dataset.logoutBound) {
          el.dataset.logoutBound = '1';
          el.addEventListener('click', () => {
            if (window.confirm(`Sign out of ${name}?`)) {
              auth.logout(true);
            }
          });
        }
      });
      pills.forEach((el) => {
        const label = user.role === 'developer' ? 'Developer workspace' : user.role === 'admin' ? 'Admin workspace' : 'Client workspace';
        el.textContent = `${label} · ${name.split(' ')[0]}`;
      });
    }
  }

  function requireAuth(allowedRoles) {
    const token = getToken();
    const user = getCurrentUser();
    if (!token || !user) {
      handleUnauthorized({});
      return null;
    }
    if (Array.isArray(allowedRoles) && allowedRoles.length && !allowedRoles.includes(user.role)) {
      return { user, forbidden: true };
    }
    return { user, forbidden: false };
  }

  function exportRowsToCsv(filename, headers, rows) {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.map(esc).join(',')];
    rows.forEach((row) => lines.push(row.map(esc).join(',')));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Auto-update header on DOMContentLoaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateHeaderUser);
  } else {
    updateHeaderUser();
  }

  global.Arc3DApi = {
    API_BASE,
    ApiError,
    SUPPORTED_VIEWER_EXTS,
    ALLOWED_UPLOAD_EXTS,
    getApiOrigin,
    resolveAssetUrl,
    isSameApiOrigin,
    getFileExtension,
    isViewable3D,
    getToken,
    getCurrentUser,
    setSession,
    clearSession,
    getDraft,
    saveDraft,
    clearDraft,
    cacheDeliverable,
    getCachedDeliverable,
    parseProjectInfo,
    getProjectTitle,
    getProjectModelLink,
    filenameFromUrl,
    request,
    auth,
    developers,
    packages,
    projects,
    revisions,
    payments,
    admin,
    escapeHtml,
    formatCurrencyINR,
    formatDate,
    formatBytes,
    showNotice,
    updateHeaderUser,
    requireAuth,
    exportRowsToCsv,
    pageHref,
  };
})(window);
