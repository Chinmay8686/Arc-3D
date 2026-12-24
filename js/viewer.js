/**
 * Arc3D Link-Driven Three.js 3D Project Viewer
 * Supports GLB, GLTF (with DRACO & KTX2), OBJ, and FBX with full GPU lifecycle cleanup.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const THREE_VERSION = '0.170.0';
const DRACO_DECODER_URL = `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/examples/jsm/libs/draco/gltf/`;
const BASIS_TRANSCODER_URL = `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/examples/jsm/libs/basis/`;

const SUPPORTED_EXTS = new Set(['.glb', '.gltf', '.obj', '.fbx']);
const TEXTURE_SLOTS = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'displacementMap',
  'emissiveMap',
  'envMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'lightMap',
  'metalnessMap',
  'normalMap',
  'roughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularColorMap',
  'specularIntensityMap',
  'specularMap',
  'transmissionMap',
  'thicknessMap',
];

function getExt(urlOrName) {
  if (!urlOrName || typeof urlOrName !== 'string') return '';
  let pathname = urlOrName.trim();
  try {
    pathname = new URL(pathname, window.location.origin).pathname;
  } catch (_) {
    pathname = pathname.split('?')[0].split('#')[0];
  }
  const dot = pathname.lastIndexOf('.');
  return dot >= 0 ? pathname.slice(dot).toLowerCase() : '';
}

function resolveModelUrl(rawUrl) {
  if (window.Arc3DApi && typeof window.Arc3DApi.resolveAssetUrl === 'function') {
    return window.Arc3DApi.resolveAssetUrl(rawUrl);
  }
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (/^(javascript|vbscript|data):/i.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch (_) {
    return '';
  }
}

function isProtectedBackendUrl(url) {
  if (!url) return false;
  try {
    const target = new URL(url, window.location.origin);
    const apiOrigin = window.Arc3DApi ? window.Arc3DApi.getApiOrigin() : window.location.origin;
    const sameOrigin = target.origin === apiOrigin || target.origin === window.location.origin;
    return sameOrigin && target.pathname.startsWith('/api/');
  } catch (_) {
    return false;
  }
}

function getBasePath(url) {
  try {
    const parsed = new URL(url, window.location.origin);
    const idx = parsed.pathname.lastIndexOf('/');
    parsed.pathname = idx >= 0 ? parsed.pathname.slice(0, idx + 1) : '/';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch (_) {
    return '';
  }
}

function formatMB(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function disposeMaterial(material) {
  if (!material) return;
  for (const key of TEXTURE_SLOTS) {
    const value = material[key];
    if (value && typeof value.dispose === 'function') {
      value.dispose();
    }
  }
  if (material.uniforms) {
    Object.values(material.uniforms).forEach((u) => {
      if (u && u.value && u.value.isTexture && typeof u.value.dispose === 'function') {
        u.value.dispose();
      }
    });
  }
  if (typeof material.dispose === 'function') {
    material.dispose();
  }
}

function disposeObject3D(root) {
  if (!root) return;
  const disposedGeometries = new Set();
  const disposedMaterials = new Set();

  root.traverse((obj) => {
    if (obj.geometry && !disposedGeometries.has(obj.geometry)) {
      disposedGeometries.add(obj.geometry);
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat && !disposedMaterials.has(mat)) {
          disposedMaterials.add(mat);
          disposeMaterial(mat);
        }
      }
    }
  });
}

export class Arc3DViewer {
  constructor(container, options = {}) {
    if (!container) throw new Error('Arc3DViewer requires a valid container element.');
    this.container = container;
    this.options = Object.assign(
      {
        compact: false,
        showGrid: true,
        autoRotate: false,
        onStateChange: null,
        onProgress: null,
        onModelLoaded: null,
        onError: null,
      },
      options
    );

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.pmremGenerator = null;
    this.envRenderTarget = null;
    this.gridHelper = null;
    this.shadowPlane = null;
    this.keyLight = null;
    this.currentModel = null;
    this.currentMeta = null;
    this.lastLoadRequest = null;

    this.dracoLoader = null;
    this.ktx2Loader = null;
    this.gltfLoader = null;
    this.objLoader = null;
    this.fbxLoader = null;

    this.initialCameraPos = new THREE.Vector3(4, 3, 5);
    this.initialTarget = new THREE.Vector3(0, 0.75, 0);

    this.rafId = null;
    this.isPaused = false;
    this.isHidden = false;
    this.isDisposed = false;
    this.contextLost = false;
    this.wireframe = false;
    this.autoRotate = Boolean(this.options.autoRotate);

    this.loadGeneration = 0;
    this.activeAbort = null;
    this.resizeObserver = null;

    this._onWindowResize = this.resize.bind(this);
    this._onVisibilityChange = this._handleVisibilityChange.bind(this);
    this._onContextLost = this._handleContextLost.bind(this);
    this._onContextRestored = this._handleContextRestored.bind(this);

    this._initOverlay();
    this._initScene();
    this._bindEvents();
    this._startLoop();
  }

  _initOverlay() {
    this.container.classList.add('viewer-stage');
    if (this.options.compact) {
      this.container.classList.add('viewer-stage-compact');
    }

    const overlay = document.createElement('div');
    overlay.className = 'viewer-overlay';
    this.container.appendChild(overlay);
    this.overlay = overlay;
    this.showEmpty('No 3D model loaded yet', 'Select a project or upload a GLB, GLTF, OBJ, or FBX deliverable.');
  }

  _initScene() {
    const width = Math.max(this.container.clientWidth || 0, 260);
    const height = Math.max(this.container.clientHeight || 0, this.options.compact ? 220 : 420);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 1000);
    this.camera.position.copy(this.initialCameraPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.insertBefore(this.renderer.domElement, this.overlay);

    // Balanced studio environment (IBL)
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();

    // Lighting rig
    const hemiLight = new THREE.HemisphereLight(0xf3ebff, 0x16263d, 0.9);
    hemiLight.position.set(0, 20, 0);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff8f0, 2.2);
    keyLight.position.set(8, 14, 10);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);
    this.keyLight = keyLight;

    const rimLight = new THREE.DirectionalLight(0xc396ff, 0.85);
    rimLight.position.set(-10, 6, -8);
    this.scene.add(rimLight);

    // Subtle ground grid + shadow catcher
    this.gridHelper = new THREE.GridHelper(16, 24, 0x4e3c6b, 0x22344d);
    this.gridHelper.material.transparent = true;
    this.gridHelper.material.opacity = 0.55;
    this.gridHelper.visible = Boolean(this.options.showGrid);
    this.scene.add(this.gridHelper);

    const shadowGeo = new THREE.PlaneGeometry(60, 60);
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.28 });
    this.shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowPlane.rotation.x = -Math.PI / 2;
    this.shadowPlane.position.y = -0.002;
    this.shadowPlane.receiveShadow = true;
    this.scene.add(this.shadowPlane);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.autoRotate = this.autoRotate;
    this.controls.autoRotateSpeed = 1.4;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.copy(this.initialTarget);
    this.controls.update();

    // Loaders (with DRACO + KTX2 + crossOrigin)
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => url);

    this.dracoLoader = new DRACOLoader(manager);
    this.dracoLoader.setDecoderPath(DRACO_DECODER_URL);
    this.dracoLoader.setCrossOrigin('anonymous');

    this.ktx2Loader = new KTX2Loader(manager);
    this.ktx2Loader.setTranscoderPath(BASIS_TRANSCODER_URL);
    try {
      this.ktx2Loader.detectSupport(this.renderer);
    } catch (_) {
      // KTX2 optional if WebGL extensions unavailable
    }

    this.gltfLoader = new GLTFLoader(manager);
    this.gltfLoader.setCrossOrigin('anonymous');
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);

    this.objLoader = new OBJLoader(manager);
    this.objLoader.setCrossOrigin('anonymous');

    this.fbxLoader = new FBXLoader(manager);
    this.fbxLoader.setCrossOrigin('anonymous');
  }

  _bindEvents() {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this._onWindowResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this._onContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this._onContextRestored, false);
  }

  _handleVisibilityChange() {
    this.isHidden = document.hidden;
    if (this.isHidden) {
      this._stopLoop();
    } else if (!this.isPaused && !this.isDisposed && !this.contextLost) {
      this._startLoop();
    }
  }

  _handleContextLost(event) {
    event.preventDefault();
    this.contextLost = true;
    this._stopLoop();
    this._emitState('context-lost', { message: 'WebGL graphics context was lost.' });
    this._setOverlayHtml(`
      <div style="font-size:26px">⚠️</div>
      <h4 style="color:var(--text)">WebGL context lost</h4>
      <p class="text-xs text-muted" style="max-width:300px">Your GPU or browser temporarily reset the 3D canvas. Reloading will restore the model.</p>
      <button type="button" class="btn btn-lavender btn-sm mt-2" data-viewer-action="retry">Restore viewer</button>
    `);
    this._bindOverlayRetry();
  }

  _handleContextRestored() {
    this.contextLost = false;
    if (!this.isPaused && !this.isDisposed) {
      this._startLoop();
    }
    if (this.lastLoadRequest) {
      this.loadModel(this.lastLoadRequest.url, this.lastLoadRequest.meta);
    } else {
      this.hideOverlay();
    }
  }

  _startLoop() {
    if (this.rafId !== null || this.isDisposed || this.isPaused || this.isHidden || this.contextLost) return;
    const tick = () => {
      if (this.isDisposed || this.isPaused || this.isHidden || this.contextLost) {
        this.rafId = null;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
      if (this.controls) this.controls.update();
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resize() {
    if (this.isDisposed || !this.renderer || !this.camera) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.isPaused && this.scene) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  pause() {
    this.isPaused = true;
    this._stopLoop();
    this._emitState('paused');
  }

  resume() {
    this.isPaused = false;
    this._startLoop();
    this._emitState('playing');
  }

  isLoopPaused() {
    return this.isPaused;
  }

  setGridVisible(visible) {
    if (this.gridHelper) this.gridHelper.visible = Boolean(visible);
    if (this.isPaused && this.renderer) this.renderer.render(this.scene, this.camera);
  }

  setAutoRotate(enabled) {
    this.autoRotate = Boolean(enabled);
    if (this.controls) this.controls.autoRotate = this.autoRotate;
  }

  setWireframe(enabled) {
    this.wireframe = Boolean(enabled);
    if (!this.currentModel) return;
    this.currentModel.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if ('wireframe' in m) {
            m.wireframe = this.wireframe;
            m.needsUpdate = true;
          }
        });
      }
    });
    if (this.isPaused && this.renderer) this.renderer.render(this.scene, this.camera);
  }

  resetView() {
    if (!this.camera || !this.controls) return;
    this.camera.position.copy(this.initialCameraPos);
    this.controls.target.copy(this.initialTarget);
    this.controls.update();
    if (this.isPaused && this.renderer) this.renderer.render(this.scene, this.camera);
  }

  // ---- Overlay / UI states ----
  _setOverlayHtml(html) {
    if (!this.overlay) return;
    this.overlay.innerHTML = html;
    this.overlay.classList.remove('hidden');
  }

  hideOverlay() {
    if (!this.overlay) return;
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
  }

  showEmpty(title, subtitle) {
    this.clearModel();
    this._emitState('empty', { title, subtitle });
    this._setOverlayHtml(`
      <div style="font-size:${this.options.compact ? '20px' : '28px'};opacity:0.8">🧊</div>
      <h4 style="color:var(--text);font-size:${this.options.compact ? '13.5px' : '16px'}">${escapeHtml(title)}</h4>
      ${subtitle ? `<p class="text-xs text-muted" style="max-width:320px">${escapeHtml(subtitle)}</p>` : ''}
    `);
  }

  showLoading(message, percent = 0, detail = '') {
    const safePct = Math.max(0, Math.min(100, Math.round(percent || 0)));
    this._setOverlayHtml(`
      <div class="viewer-spinner"></div>
      <h4 style="color:var(--text);font-size:${this.options.compact ? '13px' : '15px'}">${escapeHtml(message || 'Loading 3D model...')}</h4>
      <div class="viewer-progress-track">
        <div class="viewer-progress-fill" style="width:${safePct}%"></div>
      </div>
      <div class="text-xs text-muted" data-viewer-progress-text>${escapeHtml(detail || (safePct > 0 ? safePct + '%' : 'Connecting...'))}</div>
    `);
  }

  _updateProgressUi(percent, detail) {
    if (!this.overlay) return;
    const fill = this.overlay.querySelector('.viewer-progress-fill');
    const text = this.overlay.querySelector('[data-viewer-progress-text]');
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, Math.round(percent || 0)))}%`;
    if (text && detail) text.textContent = detail;
  }

  showFallback(title, message, options = {}) {
    const safeDownload = options.downloadUrl ? resolveModelUrl(options.downloadUrl) : '';
    const canRetry = options.retry !== false && Boolean(this.lastLoadRequest);
    const actions = [];
    if (canRetry) {
      actions.push(`<button type="button" class="btn btn-surface btn-sm" data-viewer-action="retry">Retry</button>`);
    }
    if (safeDownload) {
      actions.push(`<a href="${escapeHtml(safeDownload)}" target="_blank" rel="noopener" download class="btn btn-lavender btn-sm">Download file ↓</a>`);
    }

    this._setOverlayHtml(`
      <div style="font-size:${this.options.compact ? '20px' : '26px'}">${escapeHtml(options.icon || '⚠️')}</div>
      <h4 style="color:var(--text);font-size:${this.options.compact ? '13px' : '15px'}">${escapeHtml(title)}</h4>
      <p class="text-xs text-muted" style="max-width:340px">${escapeHtml(message)}</p>
      ${actions.length ? `<div class="flex gap-2 mt-2 flex-wrap" style="justify-content:center">${actions.join('')}</div>` : ''}
    `);
    this._bindOverlayRetry();
  }

  _bindOverlayRetry() {
    if (!this.overlay) return;
    const btn = this.overlay.querySelector('[data-viewer-action="retry"]');
    if (btn) {
      btn.addEventListener('click', () => {
        if (this.lastLoadRequest) {
          this.loadModel(this.lastLoadRequest.url, this.lastLoadRequest.meta);
        }
      });
    }
  }

  _emitState(state, payload = {}) {
    if (typeof this.options.onStateChange === 'function') {
      this.options.onStateChange(state, payload);
    }
  }

  // ---- Model loading & lifecycle ----
  clearModel() {
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
    if (this.currentModel) {
      this.scene.remove(this.currentModel);
      disposeObject3D(this.currentModel);
      this.currentModel = null;
      this.currentMeta = null;
    }
  }

  async loadProjectById(projectId) {
    if (!window.Arc3DApi) {
      this.showFallback('API client missing', 'Could not load project metadata because js/api.js is not loaded.', { retry: false });
      return null;
    }
    const gen = ++this.loadGeneration;
    this.showLoading(`Fetching project #${projectId}...`, 5, 'Requesting metadata from Arc3D API');
    try {
      const data = await window.Arc3DApi.projects.list();
      if (gen !== this.loadGeneration || this.isDisposed) return null;
      const projects = (data && data.projects) || [];
      const project = projects.find((p) => String(p.pro_id) === String(projectId));
      if (!project) {
        this.showFallback('Project not found', `Project #${projectId} was not found or you do not have access to it.`, { retry: false });
        return null;
      }
      const link = window.Arc3DApi.getProjectModelLink(project);
      if (!link || !link.url) {
        this.showEmpty(
          window.Arc3DApi.getProjectTitle(project),
          'No 3D model link is attached to this project yet. Upload a GLB, GLTF, OBJ, or FBX deliverable to preview it here.'
        );
        return { project, link: null };
      }
      await this.loadModel(link.url, {
        title: window.Arc3DApi.getProjectTitle(project),
        originalName: link.originalName,
        size: link.size,
        provider: link.provider,
        project,
      });
      return { project, link };
    } catch (err) {
      if (gen !== this.loadGeneration || this.isDisposed) return null;
      this.showFallback('Could not load project', err.message || 'Failed to fetch project metadata from API.', { retry: false });
      if (typeof this.options.onError === 'function') this.options.onError(err);
      return null;
    }
  }

  async loadModel(rawUrl, meta = {}) {
    if (this.isDisposed) return;

    this.clearModel();
    const gen = ++this.loadGeneration;

    const resolvedUrl = resolveModelUrl(rawUrl);
    if (!resolvedUrl) {
      this.lastLoadRequest = null;
      this.showFallback(
        'Invalid model URL',
        'Only valid HTTP(S) or relative /uploads and /api model links can be loaded.',
        { retry: false }
      );
      return;
    }

    const ext = getExt(meta.format || meta.originalName || resolvedUrl);
    this.lastLoadRequest = { url: resolvedUrl, meta: Object.assign({}, meta, { format: ext }) };

    if (!SUPPORTED_EXTS.has(ext)) {
      const label = ext ? ext.toUpperCase().replace('.', '') : 'Unknown';
      this.showFallback(
        `${label} preview not supported`,
        'Browser 3D preview supports GLB, GLTF, OBJ, and FBX files. You can download this asset directly.',
        { icon: '📦', downloadUrl: resolvedUrl, retry: false }
      );
      this._emitState('unsupported', { url: resolvedUrl, ext });
      return;
    }

    this._emitState('loading', { url: resolvedUrl, ext });
    this.showLoading(`Loading ${ext.toUpperCase().replace('.', '')} model...`, 5, 'Downloading asset...');

    const abortController = new AbortController();
    this.activeAbort = abortController;

    try {
      const arrayBuffer = await this._fetchBinary(resolvedUrl, abortController.signal, (pct, loaded, total) => {
        if (gen !== this.loadGeneration || this.isDisposed) return;
        const detail = total > 0
          ? `${formatMB(loaded)} / ${formatMB(total)} (${pct}%)`
          : `${formatMB(loaded)} downloaded`;
        this._updateProgressUi(pct, detail);
        if (typeof this.options.onProgress === 'function') {
          this.options.onProgress({ percent: pct, loaded, total });
        }
      });

      if (gen !== this.loadGeneration || this.isDisposed) return;

      this._updateProgressUi(95, 'Parsing 3D geometry...');
      const root = await this._parseBuffer(arrayBuffer, ext, resolvedUrl);

      if (gen !== this.loadGeneration || this.isDisposed) {
        disposeObject3D(root);
        return;
      }

      this._attachAndFrame(root);
      this.currentMeta = Object.assign({}, meta, { url: resolvedUrl, ext });
      this.hideOverlay();

      const stats = this._measureModel(root);
      this._emitState('loaded', { url: resolvedUrl, ext, stats, meta: this.currentMeta });
      if (typeof this.options.onModelLoaded === 'function') {
        this.options.onModelLoaded({ url: resolvedUrl, ext, stats, meta: this.currentMeta });
      }
    } catch (err) {
      if (gen !== this.loadGeneration || this.isDisposed) return;
      if (err && err.name === 'AbortError') return;

      const classified = this._classifyError(err, resolvedUrl);
      this.showFallback(classified.title, classified.message, {
        icon: classified.icon,
        downloadUrl: classified.allowDownload ? resolvedUrl : '',
        retry: true,
      });
      this._emitState('error', classified);
      if (typeof this.options.onError === 'function') {
        this.options.onError(err);
      }
    } finally {
      if (this.activeAbort === abortController) {
        this.activeAbort = null;
      }
    }
  }

  async _fetchBinary(url, signal, onProgress) {
    const headers = {};
    if (isProtectedBackendUrl(url) && window.Arc3DApi) {
      const token = window.Arc3DApi.getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: isProtectedBackendUrl(url) ? 'same-origin' : 'omit',
      headers,
      signal,
    });

    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      if (res.status === 401) err.kind = 'AUTH';
      else if (res.status === 403) err.kind = 'FORBIDDEN';
      else if (res.status === 404) err.kind = 'NOT_FOUND';
      else err.kind = 'HTTP';
      throw err;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      const err = new Error('Server returned an HTML page instead of a 3D model file.');
      err.kind = 'BAD_CONTENT_TYPE';
      throw err;
    }

    const total = Number(res.headers.get('content-length') || 0);
    if (!res.body || typeof res.body.getReader !== 'function') {
      const buf = await res.arrayBuffer();
      if (onProgress) onProgress(90, buf.byteLength, buf.byteLength);
      return buf;
    }

    const reader = res.body.getReader();
    const chunks = [];
    let loaded = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      if (onProgress) {
        const pct = total > 0 ? Math.min(92, (loaded / total) * 92) : Math.min(85, 10 + Math.log10(loaded + 1) * 12);
        onProgress(pct, loaded, total);
      }
    }

    const merged = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged.buffer;
  }

  _parseBuffer(arrayBuffer, ext, url) {
    const basePath = getBasePath(url);
    return new Promise((resolve, reject) => {
      try {
        if (ext === '.glb' || ext === '.gltf') {
          this.gltfLoader.parse(
            arrayBuffer,
            basePath,
            (gltf) => resolve(gltf.scene || (gltf.scenes && gltf.scenes[0])),
            (err) => {
              const parseErr = new Error(err?.message || 'Failed to parse GLTF/GLB model.');
              parseErr.kind = 'PARSE';
              reject(parseErr);
            }
          );
          return;
        }
        if (ext === '.obj') {
          const text = new TextDecoder('utf-8').decode(arrayBuffer);
          const group = this.objLoader.parse(text);
          // Give bare OBJ meshes a clean studio material if none exist
          group.traverse((obj) => {
            if (obj.isMesh && !obj.material) {
              obj.material = new THREE.MeshStandardMaterial({
                color: 0xd9d2e9,
                roughness: 0.55,
                metalness: 0.1,
              });
            }
          });
          resolve(group);
          return;
        }
        if (ext === '.fbx') {
          const group = this.fbxLoader.parse(arrayBuffer, basePath);
          resolve(group);
          return;
        }
        reject(new Error(`Unsupported format: ${ext}`));
      } catch (err) {
        const parseErr = new Error(err?.message || 'Model parsing failed.');
        parseErr.kind = 'PARSE';
        reject(parseErr);
      }
    });
  }

  _attachAndFrame(root) {
    if (!root) {
      const err = new Error('The loaded 3D file contains no renderable scene.');
      err.kind = 'PARSE';
      throw err;
    }

    root.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (this.wireframe && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => { if ('wireframe' in m) m.wireframe = true; });
        }
      }
    });

    this.scene.add(root);
    this.currentModel = root;

    // Compute bounds safely
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty() || !Number.isFinite(box.min.x) || !Number.isFinite(box.max.x)) {
      this.initialCameraPos.set(4, 3, 5);
      this.initialTarget.set(0, 0, 0);
      this.resetView();
      return;
    }

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    // Center X/Z at origin and rest bottom on Y = 0
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= box.min.y;
    root.updateMatrixWorld(true);

    // Normalize huge or tiny models gently for predictable orbit/shadows
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetSpan = 4.0;
    const scale = maxDim > 80 || maxDim < 0.05 ? targetSpan / maxDim : 1;
    if (scale !== 1) {
      root.scale.multiplyScalar(scale);
      root.updateMatrixWorld(true);
    }

    const finalBox = new THREE.Box3().setFromObject(root);
    const finalSize = new THREE.Vector3();
    const finalCenter = new THREE.Vector3();
    finalBox.getSize(finalSize);
    finalBox.getCenter(finalCenter);

    const radius = Math.max(finalSize.length() * 0.5, 0.25);
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const aspect = Math.max(this.camera.aspect || 1, 0.4);
    const horizontalFov = 2 * Math.atan(Math.tan(fovRad / 2) * aspect);
    const minFov = Math.min(fovRad, horizontalFov);
    const distance = (radius / Math.sin(minFov / 2)) * 1.15;

    this.camera.near = Math.max(radius / 200, 0.01);
    this.camera.far = Math.max(radius * 60, 250);
    this.camera.updateProjectionMatrix();

    const dir = new THREE.Vector3(0.75, 0.52, 0.9).normalize();
    this.initialTarget.copy(finalCenter);
    this.initialCameraPos.copy(finalCenter).addScaledVector(dir, distance);

    this.controls.minDistance = radius * 0.3;
    this.controls.maxDistance = radius * 12;

    if (this.keyLight) {
      const span = Math.max(radius * 2.5, 4);
      this.keyLight.position.set(span * 0.9, span * 1.6, span * 1.1);
      this.keyLight.shadow.camera.left = -span;
      this.keyLight.shadow.camera.right = span;
      this.keyLight.shadow.camera.top = span;
      this.keyLight.shadow.camera.bottom = -span;
      this.keyLight.shadow.camera.near = 0.1;
      this.keyLight.shadow.camera.far = span * 6;
      this.keyLight.shadow.camera.updateProjectionMatrix();
    }

    if (this.gridHelper) {
      const gridScale = Math.max(Math.ceil((radius * 3) / 8), 0.5);
      this.gridHelper.scale.setScalar(gridScale);
    }

    this.resetView();
  }

  _measureModel(root) {
    let meshes = 0;
    let triangles = 0;
    root.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        meshes += 1;
        const idx = obj.geometry.index;
        const pos = obj.geometry.attributes && obj.geometry.attributes.position;
        if (idx) triangles += Math.floor(idx.count / 3);
        else if (pos) triangles += Math.floor(pos.count / 3);
      }
    });
    return { meshes, triangles };
  }

  _classifyError(err, url) {
    if (err.kind === 'NOT_FOUND' || err.status === 404) {
      return {
        icon: '🔍',
        title: 'Model file not found (404)',
        message: 'The link returned 404. If this is a local upload, confirm the file exists in backend/uploads.',
        allowDownload: false,
      };
    }
    if (err.kind === 'AUTH' || err.status === 401) {
      return {
        icon: '🔒',
        title: 'Authentication required (401)',
        message: 'Your session cannot access this protected model URL. Sign in again and retry.',
        allowDownload: false,
      };
    }
    if (err.kind === 'FORBIDDEN' || err.status === 403) {
      return {
        icon: '⛔',
        title: 'Access denied (403)',
        message: 'This model URL denied access (for example, an expired presigned URL or private bucket).',
        allowDownload: true,
      };
    }
    if (err.kind === 'BAD_CONTENT_TYPE') {
      return {
        icon: '📄',
        title: 'Invalid file response',
        message: 'The server returned HTML instead of a 3D model binary. Check the model link or server route.',
        allowDownload: true,
      };
    }
    if (err.kind === 'PARSE') {
      return {
        icon: '🧩',
        title: 'Could not parse 3D model',
        message: err.message || 'The file appears corrupted or uses an unsupported variant.',
        allowDownload: true,
      };
    }
    if (err instanceof TypeError) {
      let host = 'the file host';
      try { host = new URL(url).host; } catch (_) { /* ignore */ }
      return {
        icon: '🌐',
        title: 'Blocked by CORS or network error',
        message: `Could not fetch the model from ${host}. Ensure CORS allows GET requests from this origin and that the URL is reachable.`,
        allowDownload: true,
      };
    }
    return {
      icon: '⚠️',
      title: 'Failed to load 3D model',
      message: err?.message || 'An unexpected error occurred while loading this model.',
      allowDownload: true,
    };
  }

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this._stopLoop();

    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('resize', this._onWindowResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);

    this.clearModel();

    if (this.gridHelper) {
      this.gridHelper.geometry?.dispose();
      this.gridHelper.material?.dispose();
    }
    if (this.shadowPlane) {
      this.shadowPlane.geometry?.dispose();
      this.shadowPlane.material?.dispose();
    }
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    if (this.pmremGenerator) {
      this.pmremGenerator.dispose();
      this.pmremGenerator = null;
    }
    if (this.dracoLoader) {
      this.dracoLoader.dispose();
      this.dracoLoader = null;
    }
    if (this.ktx2Loader) {
      this.ktx2Loader.dispose();
      this.ktx2Loader = null;
    }
    if (this.controls) {
      this.controls.dispose();
      this.controls = null;
    }
    if (this.renderer) {
      const dom = this.renderer.domElement;
      dom.removeEventListener('webglcontextlost', this._onContextLost, false);
      dom.removeEventListener('webglcontextrestored', this._onContextRestored, false);
      this.renderer.dispose();
      try {
        this.renderer.forceContextLoss();
      } catch (_) { /* ignore */ }
      if (dom.parentNode) dom.parentNode.removeChild(dom);
      this.renderer = null;
    }
    if (this.overlay && this.overlay.parentNode) {
      this.overlay.parentNode.removeChild(this.overlay);
      this.overlay = null;
    }
    this.scene = null;
    this.camera = null;
  }
}
