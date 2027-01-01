function resolveApiBase() {
  if (typeof window === "undefined") return "http://127.0.0.1:5000";
  const { hostname, port } = window.location;
  const isLocalHost = hostname === "127.0.0.1" || hostname === "localhost";
  if (port === "5000" && isLocalHost) {
    return "";
  }
  return "http://127.0.0.1:5000";
}

// Ensure browser is on a 127.0.0.1 origin so SameSite=Lax Flask cookies are always sent.
if (typeof window !== "undefined") {
  const { protocol, hostname, port, pathname, search, hash } = window.location;
  if (protocol === "file:" || (hostname === "localhost" && port !== "5000")) {
    const subMatch = pathname.replace(/\\/g, "/").match(/\/(admin|client|developer)\/([^/]+)$/);
    const fileName = pathname.split("/").pop() || "index.html";
    const relPath = subMatch ? `${subMatch[1]}/${subMatch[2]}` : fileName;
    window.location.replace(`http://127.0.0.1:5000/${relPath}${search}${hash}`);
  }
}

export const API_BASE = resolveApiBase();

const APP_SESSION_KEYS = [
  "arc3d_user",
  "arc3d_current_user",
  "arc3d_active_project_id",
  "arc3d_active_project_title",
  "arc3d_active_budget_paise",
  "arc3d_selected_dev_id",
  "arc3d_selected_dev_name",
];

const REMEMBER_EMAIL_KEY = "arc3d_remembered_email";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function clearArc3DSessionStorage() {
  APP_SESSION_KEYS.forEach((k) => sessionStorage.removeItem(k));
  for (let i = sessionStorage.length - 1; i >= 0; i--) {
    const key = sessionStorage.key(i);
    if (key && key.startsWith("arc3d_")) {
      sessionStorage.removeItem(key);
    }
  }
}

export function getSingleInitial(user) {
  if (!user) return "U";
  const source = String(user.full_name || user.name || user.email || "U").trim();
  const ch = source.charAt(0).toUpperCase();
  return ch || "U";
}

export function getStoredUser() {
  try {
    const raw = sessionStorage.getItem("arc3d_user") || sessionStorage.getItem("arc3d_current_user");
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function storeUser(user) {
  if (!user) return;
  const normalized = {
    id: user.id,
    full_name: user.full_name || user.name || "",
    name: user.full_name || user.name || "",
    email: user.email || "",
    role: user.role || "",
  };
  const serialized = JSON.stringify(normalized);
  sessionStorage.setItem("arc3d_user", serialized);
  sessionStorage.setItem("arc3d_current_user", serialized);
}

function getRootPrefix() {
  const path = window.location.pathname.replace(/\\/g, "/");
  if (/\/(admin|client|developer)\/[^/]*$/.test(path)) {
    return "../";
  }
  return "";
}

function inferRoleFromPath(relTarget) {
  const p = String(relTarget || "").toLowerCase();
  if (p.startsWith("developer/") || p.startsWith("project-requests") || p.startsWith("developer-") || p.startsWith("upload-project")) {
    return "developer";
  }
  if (p.startsWith("client/") || p.startsWith("find-developer") || p.startsWith("project-description") || p.startsWith("share-resources") || p.startsWith("payment") || p.startsWith("client-payment-history")) {
    return "client";
  }
  return "client";
}

function roleHomePath(role, prefix = getRootPrefix()) {
  if (role === "admin") return `${prefix}admin/clients.html`;
  if (role === "developer") return `${prefix}project-requests.html`;
  return `${prefix}find-developer.html`;
}

let activeModalState = null;

function ensureAuthModalDOM() {
  let backdrop = document.getElementById("arcSamePageAuthModal");
  if (backdrop) return backdrop;

  backdrop = document.createElement("div");
  backdrop.id = "arcSamePageAuthModal";
  backdrop.className = "arc-modal-backdrop";
  backdrop.innerHTML = `
    <div class="arc-modal-card" role="dialog" aria-modal="true" aria-labelledby="modalAuthHeading">
      <div class="arc-modal-head">
        <div>
          <span class="eyebrow" id="modalAuthEyebrow">Account access</span>
          <h2 class="mt-1" id="modalAuthHeading" style="font-size:24px">Sign in to Arc3D</h2>
          <p class="text-xs text-muted mt-1" id="modalAuthSubtext">Sign in on this page to continue.</p>
        </div>
        <button type="button" class="arc-modal-close" id="modalAuthCloseBtn" aria-label="Close">✕</button>
      </div>

      <div class="segmented mt-3" role="tablist" id="modalAuthTabs">
        <button type="button" class="active" data-modal-tab="client">Client</button>
        <button type="button" data-modal-tab="developer">Developer</button>
        <button type="button" data-modal-tab="create">Create Account</button>
      </div>

      <div id="modalAuthBanner" class="alert-banner" role="alert"></div>

      <form id="modalSignInForm" class="mt-2" novalidate>
        <div class="mb-3">
          <label class="field-label" for="mEmail">Email address</label>
          <input class="input" id="mEmail" type="email" placeholder="you@example.com" autocomplete="email" required />
          <div class="field-error" id="mEmailError"></div>
        </div>
        <div class="mb-3">
          <label class="field-label" for="mPassword">Password</label>
          <div class="pw-wrap">
            <input class="input" id="mPassword" type="password" placeholder="Enter your password" autocomplete="current-password" required />
            <button type="button" class="pw-toggle-btn" data-m-toggle="mPassword">Show</button>
          </div>
          <div class="field-error" id="mPasswordError"></div>
        </div>
        <div class="flex-between mb-3 text-xs text-muted">
          <label class="flex items-center gap-2" style="cursor:pointer">
            <input type="checkbox" id="mRemember" style="accent-color:var(--accent)" /> Remember me
          </label>
          <span id="mCapsWarn" style="display:none;color:#fbbf24">Caps Lock is on</span>
        </div>
        <button type="submit" class="btn btn-lavender btn-block" id="mSignInSubmit">Sign in as Client →</button>
      </form>

      <form id="modalRegisterForm" class="mt-2" style="display:none" novalidate>
        <div class="mb-2">
          <label class="field-label" for="mRegRole">I am joining Arc3D as a</label>
          <select class="input" id="mRegRole">
            <option value="client">Client (Hire 3D developers &amp; manage briefs)</option>
            <option value="developer">3D Developer (Take on 3D modelling &amp; render projects)</option>
          </select>
        </div>
        <div class="form-grid-2 mb-2">
          <div>
            <label class="field-label" for="mRegName">Full name *</label>
            <input class="input" id="mRegName" type="text" placeholder="e.g. Chinmay Yannawar" required />
            <div class="field-error" id="mRegNameError"></div>
          </div>
          <div>
            <label class="field-label" for="mRegPhone">Phone number *</label>
            <input class="input" id="mRegPhone" type="tel" placeholder="9876543210" required />
            <div class="field-error" id="mRegPhoneError"></div>
          </div>
        </div>
        <div class="mb-2">
          <label class="field-label" for="mRegEmail">Email address *</label>
          <input class="input" id="mRegEmail" type="email" placeholder="name@company.com" required />
          <div class="field-error" id="mRegEmailError"></div>
        </div>
        <div id="mDevExtra" style="display:none">
          <div class="form-grid-2 mb-2">
            <div>
              <label class="field-label" for="mRegSpec">Discipline *</label>
              <select class="input" id="mRegSpec">
                <option value="Architectural visualization">Architectural visualization</option>
                <option value="Interior 3D design">Interior 3D design</option>
                <option value="Product 3D modelling">Product 3D modelling</option>
                <option value="3D animation">3D animation</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="mRegTurnaround">Turnaround (hrs) *</label>
              <input class="input" id="mRegTurnaround" type="number" min="6" max="720" placeholder="48" />
              <div class="field-error" id="mRegTurnaroundError"></div>
            </div>
          </div>
          <div class="form-grid-2 mb-2">
            <div>
              <label class="field-label" for="mRegSkills">3D tools *</label>
              <input class="input" id="mRegSkills" type="text" placeholder="Blender · 3ds Max" />
              <div class="field-error" id="mRegSkillsError"></div>
            </div>
            <div>
              <label class="field-label" for="mRegPortfolio">Portfolio URL *</label>
              <input class="input" id="mRegPortfolio" type="url" placeholder="https://artstation.com/..." />
              <div class="field-error" id="mRegPortfolioError"></div>
            </div>
          </div>
        </div>
        <div class="form-grid-2 mb-2">
          <div>
            <label class="field-label" for="mRegPw">Password *</label>
            <div class="pw-wrap">
              <input class="input" id="mRegPw" type="password" placeholder="Min 8 chars, 1 num" required />
              <button type="button" class="pw-toggle-btn" data-m-toggle="mRegPw">Show</button>
            </div>
            <div class="field-error" id="mRegPwError"></div>
          </div>
          <div>
            <label class="field-label" for="mRegPw2">Confirm *</label>
            <input class="input" id="mRegPw2" type="password" placeholder="Re-enter" required />
            <div class="field-error" id="mRegPw2Error"></div>
          </div>
        </div>
        <div class="mb-3 text-xs text-muted">
          <label class="flex items-center gap-2" style="cursor:pointer">
            <input type="checkbox" id="mRegTerms" style="accent-color:var(--accent)" />
            I agree to Arc3D's Terms of Service.
          </label>
          <div class="field-error" id="mRegTermsError"></div>
        </div>
        <button type="submit" class="btn btn-lavender btn-block" id="mRegSubmit">Create Arc3D Account →</button>
      </form>
    </div>
  `;
  document.body.appendChild(backdrop);

  const tabs = backdrop.querySelectorAll("[data-modal-tab]");
  const signInForm = backdrop.querySelector("#modalSignInForm");
  const regForm = backdrop.querySelector("#modalRegisterForm");
  const banner = backdrop.querySelector("#modalAuthBanner");
  const regRole = backdrop.querySelector("#mRegRole");
  const devExtra = backdrop.querySelector("#mDevExtra");
  const capsWarn = backdrop.querySelector("#mCapsWarn");
  let modalMode = "client";

  function setErr(id, msg) {
    const inp = backdrop.querySelector(`#${id}`);
    const err = backdrop.querySelector(`#${id}Error`);
    if (inp) inp.classList.toggle("input-error", Boolean(msg));
    if (err) {
      err.textContent = msg || "";
      err.classList.toggle("visible", Boolean(msg));
    }
  }

  function clearErrs() {
    backdrop.querySelectorAll(".input-error").forEach((el) => el.classList.remove("input-error"));
    backdrop.querySelectorAll(".field-error").forEach((el) => {
      el.textContent = "";
      el.classList.remove("visible");
    });
    banner.className = "alert-banner";
    banner.textContent = "";
  }

  function showBanner(type, text) {
    banner.className = `alert-banner ${type}`;
    banner.textContent = text;
  }

  function setMode(mode) {
    modalMode = mode;
    clearErrs();
    tabs.forEach((b) => b.classList.toggle("active", b.dataset.modalTab === mode));
    if (mode === "create") {
      signInForm.style.display = "none";
      regForm.style.display = "block";
      backdrop.querySelector("#modalAuthEyebrow").textContent = "New workspace";
      backdrop.querySelector("#modalAuthHeading").textContent = "Create your Arc3D account";
      backdrop.querySelector("#modalAuthSubtext").textContent = "Create an account right here without leaving this page.";
    } else {
      regForm.style.display = "none";
      signInForm.style.display = "block";
      regRole.value = mode;
      devExtra.style.display = mode === "developer" ? "block" : "none";
      backdrop.querySelector("#modalAuthEyebrow").textContent = "Account access";
      backdrop.querySelector("#modalAuthHeading").textContent = "Sign in to Arc3D";
      backdrop.querySelector("#modalAuthSubtext").textContent =
        mode === "developer" ? "Sign in to continue in your Developer workspace." : "Sign in to continue on this page.";
      backdrop.querySelector("#mSignInSubmit").textContent =
        mode === "developer" ? "Sign in as Developer →" : "Sign in as Client →";
    }
  }

  backdrop._setMode = setMode;
  backdrop._showBanner = showBanner;

  tabs.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.modalTab)));
  regRole.addEventListener("change", () => {
    devExtra.style.display = regRole.value === "developer" ? "block" : "none";
  });

  backdrop.querySelectorAll("[data-m-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = backdrop.querySelector(`#${btn.dataset.mToggle}`);
      if (!target) return;
      const show = target.type === "password";
      target.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
    });
  });

  backdrop.querySelectorAll("input, select").forEach((el) => {
    const evt = el.type === "checkbox" || el.tagName === "SELECT" ? "change" : "input";
    el.addEventListener(evt, () => setErr(el.id, ""));
  });

  [backdrop.querySelector("#mPassword"), backdrop.querySelector("#mRegPw")].forEach((pw) => {
    if (!pw) return;
    const onKey = (ev) => {
      if (typeof ev.getModifierState === "function") {
        capsWarn.style.display = ev.getModifierState("CapsLock") ? "inline" : "none";
      }
    };
    pw.addEventListener("keyup", onKey);
    pw.addEventListener("keydown", onKey);
  });

  const savedEmail = localStorage.getItem(REMEMBER_EMAIL_KEY);
  if (savedEmail) {
    backdrop.querySelector("#mEmail").value = savedEmail;
    backdrop.querySelector("#mRemember").checked = true;
  }

  const closeModal = () => {
    if (activeModalState && activeModalState.allowClose === false) return;
    backdrop.classList.remove("open");
  };
  backdrop.querySelector("#modalAuthCloseBtn").addEventListener("click", closeModal);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && backdrop.classList.contains("open")) {
      closeModal();
    }
  });

  function isRoleAllowed(userRole, req) {
    if (!req) return true;
    if (userRole === "admin") return true;
    return Array.isArray(req) ? req.includes(userRole) : req === userRole;
  }

  function completeAuth(user) {
    storeUser(user);
    const st = activeModalState || {};
    if (typeof st.onSuccess === "function") {
      backdrop.classList.remove("open");
      st.onSuccess(user);
      return;
    }
    const allowed = isRoleAllowed(user.role, st.requiredRoles);
    if (st.redirectTo && allowed) {
      window.location.href = st.redirectTo;
      return;
    }
    if (st.stayOnPage && allowed) {
      backdrop.classList.remove("open");
      window.location.reload();
      return;
    }
    window.location.href = roleHomePath(user.role);
  }

  signInForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrs();
    const email = backdrop.querySelector("#mEmail").value.trim().toLowerCase();
    const password = backdrop.querySelector("#mPassword").value;
    let valid = true;
    if (!email || email.length > 120 || !EMAIL_REGEX.test(email)) {
      setErr("mEmail", "Please enter a valid email address.");
      valid = false;
    }
    if (!password || !password.trim()) {
      setErr("mPassword", "Password is required.");
      valid = false;
    }
    if (!valid) return;

    if (backdrop.querySelector("#mRemember").checked) {
      localStorage.setItem(REMEMBER_EMAIL_KEY, email);
    } else {
      localStorage.removeItem(REMEMBER_EMAIL_KEY);
    }

    const btn = backdrop.querySelector("#mSignInSubmit");
    btn.disabled = true;
    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.user) {
        showBanner("error", data.message || "Invalid email or password.");
        return;
      }
      if (data.user.role !== "admin" && data.user.role !== modalMode) {
        const correct = data.user.role === "developer" ? "Developer" : "Client";
        setMode(data.user.role);
        showBanner("error", `This account is registered as ${correct}. Switched tab — click Sign in again.`);
        return;
      }
      showBanner("success", `Signed in as ${data.user.full_name}!`);
      setTimeout(() => completeAuth(data.user), 300);
    } catch (_) {
      showBanner("error", "Cannot reach Flask backend at http://127.0.0.1:5000.");
    } finally {
      btn.disabled = false;
    }
  });

  regForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrs();
    const role = regRole.value;
    const full_name = backdrop.querySelector("#mRegName").value.trim();
    const phone = backdrop.querySelector("#mRegPhone").value.trim().replace(/[\s\-+()]/g, "");
    const email = backdrop.querySelector("#mRegEmail").value.trim().toLowerCase();
    const password = backdrop.querySelector("#mRegPw").value;
    const confirm = backdrop.querySelector("#mRegPw2").value;
    const terms = backdrop.querySelector("#mRegTerms").checked;

    let valid = true;
    if (full_name.length < 2 || full_name.length > 80 || !/[A-Za-z]/.test(full_name)) {
      setErr("mRegName", "Enter full name (2–80 chars, letters required).");
      valid = false;
    }
    if (!/^\d{10,13}$/.test(phone) || /^0+$/.test(phone)) {
      setErr("mRegPhone", "Enter a valid 10–13 digit phone number.");
      valid = false;
    }
    if (!email || email.length > 120 || !EMAIL_REGEX.test(email)) {
      setErr("mRegEmail", "Enter a valid email address.");
      valid = false;
    }
    if (password.length < 8 || password.length > 64 || !/[A-Za-z]/.test(password) || !/\d/.test(password) || /\s/.test(password)) {
      setErr("mRegPw", "Use 8–64 chars with 1 letter, 1 number, no spaces.");
      valid = false;
    }
    if (password !== confirm) {
      setErr("mRegPw2", "Passwords do not match.");
      valid = false;
    }
    if (!terms) {
      setErr("mRegTerms", "You must agree to the terms.");
      valid = false;
    }

    const payload = { full_name, email, password, role, phone };
    if (role === "developer") {
      const turnRaw = backdrop.querySelector("#mRegTurnaround").value.trim();
      const turn = Number(turnRaw);
      const skills = backdrop.querySelector("#mRegSkills").value.trim();
      const portfolio = backdrop.querySelector("#mRegPortfolio").value.trim();
      if (!turnRaw || !Number.isInteger(turn) || turn < 6 || turn > 720) {
        setErr("mRegTurnaround", "Enter 6–720 hours.");
        valid = false;
      }
      if (skills.length < 2) {
        setErr("mRegSkills", "List at least one 3D tool.");
        valid = false;
      }
      let okUrl = false;
      try {
        const u = new URL(portfolio);
        okUrl = u.protocol === "http:" || u.protocol === "https:";
      } catch (_) {}
      if (!okUrl) {
        setErr("mRegPortfolio", "Valid http(s) URL required.");
        valid = false;
      }
      payload.specialization = backdrop.querySelector("#mRegSpec").value;
      payload.skills = skills;
      payload.portfolio_url = portfolio;
      payload.turnaround_hours = turn;
    }
    if (!valid) return;

    const btn = backdrop.querySelector("#mRegSubmit");
    btn.disabled = true;
    try {
      const res = await fetch(`${API_BASE}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.user) {
        showBanner("error", data.message || "Could not create account.");
        return;
      }
      showBanner("success", `Account created for ${data.user.full_name}!`);
      setTimeout(() => completeAuth(data.user), 300);
    } catch (_) {
      showBanner("error", "Cannot reach Flask backend at http://127.0.0.1:5000.");
    } finally {
      btn.disabled = false;
    }
  });

  return backdrop;
}

export function openAuthModal({
  initialRole = "client",
  redirectTo = null,
  stayOnPage = false,
  requiredRoles = null,
  allowClose = true,
  bannerMessage = "",
  onSuccess = null,
} = {}) {
  activeModalState = { initialRole, redirectTo, stayOnPage, requiredRoles, allowClose, onSuccess };
  const backdrop = ensureAuthModalDOM();
  backdrop._setMode(initialRole === "developer" ? "developer" : "client");
  if (bannerMessage) {
    backdrop._showBanner("error", bannerMessage);
  }
  const closeBtn = backdrop.querySelector("#modalAuthCloseBtn");
  if (closeBtn) closeBtn.style.display = allowClose ? "grid" : "none";
  backdrop.classList.add("open");
}

export async function apiFetch(path, options = {}) {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { "Content-Type": "application/json", ...(options.headers || {}) };

  const timeoutMs = options.timeoutMs ?? (isFormData ? 0 : 8000);
  const controller = !options.signal && timeoutMs > 0 ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      credentials: "include",
      ...options,
      headers,
      signal: options.signal || controller?.signal,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));

  if (res.status === 401) {
    clearArc3DSessionStorage();
    const currentFile = window.location.pathname.split("/").pop() || "index.html";
    if (!currentFile.includes("signin.html") && currentFile !== "index.html") {
      const roleHint = inferRoleFromPath(window.location.pathname);
      openAuthModal({
        initialRole: roleHint,
        stayOnPage: true,
        requiredRoles: options.expectedRole || null,
        allowClose: false,
        bannerMessage: "Please sign in to access this page.",
      });
    }
  }

  return { ok: res.ok, status: res.status, data };
}

export async function loginUser(email, password) {
  const result = await apiFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  if (result.ok && result.data.user) {
    storeUser(result.data.user);
  }
  return result;
}

export async function logoutUser(rootPrefix = getRootPrefix()) {
  try {
    await fetch(`${API_BASE}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
  } catch (_) {
    // Still clear client-side UI state even if backend is unreachable
  }
  clearArc3DSessionStorage();
  const currentFile = window.location.pathname.split("/").pop() || "index.html";
  if (currentFile === "index.html" || currentFile === "") {
    window.location.reload();
  } else {
    window.location.href = `${rootPrefix}index.html`;
  }
}

let inflightMePromise = null;

function fetchCurrentUser() {
  if (!inflightMePromise) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    inflightMePromise = fetch(`${API_BASE}/api/auth/me`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (res) => ({ ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) }))
      .finally(() => {
        clearTimeout(timer);
        inflightMePromise = null;
      });
  }
  return inflightMePromise;
}

export async function hydrateWorkspaceHeader({ expectedRole = null, rootPrefix = getRootPrefix() } = {}) {
  const avatarEl = document.getElementById("userAvatar") || document.querySelector(".avatar-circle");
  const cached = getStoredUser();
  if (avatarEl && cached) {
    avatarEl.textContent = getSingleInitial(cached);
    avatarEl.title = cached.full_name || cached.email || "";
  }

  const logoutEls = document.querySelectorAll("#logoutBtn, [data-logout-btn]");
  logoutEls.forEach((btn) => {
    if (btn.dataset.logoutBound === "true") return;
    btn.dataset.logoutBound = "true";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      logoutUser(rootPrefix);
    });
  });

  try {
    const { ok, status, data } = await fetchCurrentUser();
    if (status === 401 || status === 403 || !ok || !data.user) {
      clearArc3DSessionStorage();
      const roleHint = Array.isArray(expectedRole)
        ? (expectedRole.includes("developer") ? "developer" : "client")
        : (expectedRole === "developer" ? "developer" : "client");
      openAuthModal({
        initialRole: roleHint,
        stayOnPage: true,
        requiredRoles: expectedRole,
        allowClose: false,
        bannerMessage: "Please sign in to continue on this page.",
      });
      return null;
    }

    const user = data.user;
    storeUser(user);

    if (avatarEl) {
      avatarEl.textContent = getSingleInitial(user);
      avatarEl.title = `${user.full_name || user.email} (${user.role})`;
    }

    if (expectedRole) {
      const allowed = Array.isArray(expectedRole) ? expectedRole : [expectedRole];
      if (!allowed.includes(user.role)) {
        window.location.href = roleHomePath(user.role, rootPrefix);
        return null;
      }
    }

    return user;
  } catch (_) {
    openAuthModal({
      initialRole: inferRoleFromPath(window.location.pathname),
      stayOnPage: true,
      requiredRoles: expectedRole,
      allowClose: false,
      bannerMessage: "Cannot reach Flask backend at http://127.0.0.1:5000.",
    });
    return null;
  }
}

export const initWorkspaceHeader = hydrateWorkspaceHeader;
