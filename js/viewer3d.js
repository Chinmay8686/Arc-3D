import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";

/**
 * Creates a Three.js 3D viewer bound to the given DOM stage elements.
 */
export function createArc3DViewer({ container, overlayEl, overlayTitleEl, overlayMsgEl, metaEl }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 2000);
  camera.position.set(3.2, 2.2, 3.8);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;

  // Studio 3-point + hemisphere lighting
  scene.add(new THREE.HemisphereLight(0xf6f0ff, 0x152641, 1.35));

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
  keyLight.position.set(6, 10, 7);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xc396ff, 0.85);
  fillLight.position.set(-6, 4, -5);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xe5cef1, 0.55);
  rimLight.position.set(0, -4, -6);
  scene.add(rimLight);

  const grid = new THREE.GridHelper(12, 24, 0x554163, 0x293a51);
  grid.position.y = 0;
  scene.add(grid);

  let currentRoot = null;
  let wireframeEnabled = false;
  let rafId = null;

  function setOverlay(visible, title = "", msg = "") {
    if (!overlayEl) return;
    if (overlayTitleEl && title) overlayTitleEl.textContent = title;
    if (overlayMsgEl && msg) overlayMsgEl.textContent = msg;
    overlayEl.classList.toggle("hidden", !visible);
  }

  function showLoading(title, msg) {
    setOverlay(true, title || "Loading 3D model...", msg || "Downloading and preparing geometry.");
  }

  function showEmpty(title, msg) {
    clearModel();
    if (metaEl) metaEl.textContent = title || "No model loaded";
    setOverlay(true, title || "No 3D model yet", msg || "");
  }

  function showError(title, msg) {
    clearModel();
    if (metaEl) metaEl.textContent = title || "Preview unavailable";
    setOverlay(true, title || "Could not load 3D model", msg || "An unexpected error occurred.");
  }

  function clearModel() {
    if (!currentRoot) return;
    scene.remove(currentRoot);
    currentRoot.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m?.dispose());
      }
    });
    currentRoot = null;
  }

  function applyWireframe(enabled) {
    wireframeEnabled = Boolean(enabled);
    if (!currentRoot) return;
    currentRoot.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          m.wireframe = wireframeEnabled;
        });
      }
    });
  }

  function fitCamera() {
    if (!currentRoot) {
      camera.position.set(3.2, 2.2, 3.8);
      controls.target.set(0, 0, 0);
      controls.update();
      return;
    }

    const box = new THREE.Box3().setFromObject(currentRoot);
    if (box.isEmpty()) return;

    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    // Center X/Z at origin and rest bottom on grid y=0
    currentRoot.position.x -= center.x;
    currentRoot.position.z -= center.z;
    currentRoot.position.y -= box.min.y;

    const fittedBox = new THREE.Box3().setFromObject(currentRoot);
    const fittedCenter = fittedBox.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.25);

    const fov = THREE.MathUtils.degToRad(camera.fov);
    const dist = (maxDim / (2 * Math.tan(fov / 2))) * 1.65;

    camera.near = Math.max(0.01, dist / 200);
    camera.far = Math.max(1000, dist * 50);
    camera.position.set(
      fittedCenter.x + dist * 0.8,
      fittedCenter.y + dist * 0.55,
      fittedCenter.z + dist * 0.9
    );
    camera.updateProjectionMatrix();

    controls.target.copy(fittedCenter);
    controls.update();
  }

  async function parseBufferOrText(buffer, ext, filename) {
    let root;
    if (ext === "obj") {
      const text = new TextDecoder().decode(buffer);
      const loader = new OBJLoader();
      root = loader.parse(text);
      root.traverse((obj) => {
        if (obj.isMesh && !obj.material) {
          obj.material = new THREE.MeshStandardMaterial({
            color: 0xe5cef1,
            roughness: 0.45,
            metalness: 0.15,
          });
        }
      });
    } else if (ext === "glb" || ext === "gltf") {
      const loader = new GLTFLoader();
      root = await new Promise((resolve, reject) => {
        loader.parse(
          buffer,
          "",
          (gltf) => resolve(gltf.scene || gltf.scenes?.[0]),
          (err) => reject(err || new Error("Invalid GLB/GLTF model."))
        );
      });
    } else {
      throw new Error(`Unsupported 3D format .${ext || "unknown"}. Use .glb, .gltf, or .obj.`);
    }

    if (!root) {
      throw new Error("No renderable 3D scene found in this file.");
    }

    clearModel();
    currentRoot = root;
    scene.add(root);
    applyWireframe(wireframeEnabled);
    fitCamera();

    let meshCount = 0;
    root.traverse((obj) => {
      if (obj.isMesh) meshCount += 1;
    });
    if (metaEl) {
      metaEl.textContent = `${filename || "Model"} · ${meshCount} ${meshCount === 1 ? "mesh" : "meshes"} · .${ext.toUpperCase()}`;
    }
    setOverlay(false);
  }

  async function loadFromUrl(url, format, filename = "3D Model") {
    const ext = String(format || "").toLowerCase();
    showLoading("Loading 3D model...", `Fetching ${filename}`);
    try {
      let res = await fetch(url, { credentials: "include" });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || `Server returned ${res.status}`);
      }

      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      if (contentType.includes("application/json")) {
        const payload = await res.json();
        if (!payload.view_url) throw new Error("Missing model view URL.");
        res = await fetch(payload.view_url);
        if (!res.ok) throw new Error("Could not fetch remote 3D model.");
      }

      const buffer = await res.arrayBuffer();
      await parseBufferOrText(buffer, ext, filename);
      return true;
    } catch (err) {
      showError("Could not load 3D model", err?.message || "Failed to render 3D model.");
      return false;
    }
  }

  async function loadFromFile(file) {
    if (!file) return false;
    const ext = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "";
    showLoading("Preparing preview...", `Reading ${file.name}`);
    try {
      const buffer = await file.arrayBuffer();
      await parseBufferOrText(buffer, ext, file.name);
      return true;
    } catch (err) {
      showError("Could not preview file", err?.message || "Failed to parse local 3D file.");
      return false;
    }
  }

  function resize() {
    if (!container) return;
    const width = Math.max(200, container.clientWidth);
    const height = Math.max(200, container.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  }

  window.addEventListener("resize", resize);
  const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  if (resizeObserver && container) resizeObserver.observe(container);
  resize();

  function animate() {
    rafId = requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  return {
    resetCamera: fitCamera,
    setWireframe: applyWireframe,
    setAutoRotate: (enabled) => {
      controls.autoRotate = Boolean(enabled);
      controls.autoRotateSpeed = 1.6;
    },
    setGridVisible: (visible) => {
      grid.visible = Boolean(visible);
    },
    showEmpty,
    showError,
    showLoading,
    loadFromUrl,
    loadFromFile,
    destroy: () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      if (resizeObserver) resizeObserver.disconnect();
      clearModel();
      controls.dispose();
      renderer.dispose();
    },
  };
}
