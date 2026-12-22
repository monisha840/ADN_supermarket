import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const FALLBACK_IMAGE = '/src/assets/images/hero_grocery_basket_1797961432276.jpg';

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function makeBrandPlaqueTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#171717';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.fillStyle = '#171717';
  ctx.font = '800 68px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('YelloMart', canvas.width / 2, 74);

  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('FRESH MARKET · DAILY ESSENTIALS', canvas.width / 2, 122);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeMilkLabelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 180;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#171717';
  ctx.fillRect(0, 0, 512, 180);
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(0, 0, 512, 26);
  ctx.fillRect(0, 154, 512, 26);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 48px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FRESH MILK', 256, 86);
  ctx.fillStyle = '#FACC15';
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('WHOLE · 1L CHILLED', 256, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 120);
  grad.addColorStop(0, 'rgba(23, 23, 23, 0.32)');
  grad.addColorStop(0.55, 'rgba(23, 23, 23, 0.12)');
  grad.addColorStop(1, 'rgba(23, 23, 23, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeGroup(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        m.dispose();
      }
    }
  });
}

export function GroceryHero3D() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const testCanvas = document.createElement('canvas');
      if (!testCanvas.getContext('webgl2') && !testCanvas.getContext('webgl')) {
        setFallback(true);
        return;
      }
      const isSoftwareGl = detectSoftwareGl();
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const initW = Math.max(260, container.clientWidth);
      const initH = Math.max(280, container.clientHeight);
      renderer.setSize(initW, initH);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const scene = new THREE.Scene();

      // Studio environment reflections
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(36, initW / initH, 0.1, 40);
      camera.position.set(3.5, 2.5, 5.1);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 0.55, 0);
      controls.enableZoom = false;
      controls.enablePan = false;
      controls.minPolarAngle = Math.PI * 0.24;
      controls.maxPolarAngle = Math.PI * 0.48;
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.update();

      // Balanced 3-point warm/cool studio lighting rig
      const hemi = new THREE.HemisphereLight(0xf8fafc, 0xd6d3d1, 1.05);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff4d6, 2.1);
      keyLight.position.set(5, 7, 5);
      keyLight.castShadow = !isSoftwareGl;
      if (keyLight.castShadow) {
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.left = -3.5;
        keyLight.shadow.camera.right = 3.5;
        keyLight.shadow.camera.top = 3.5;
        keyLight.shadow.camera.bottom = -3.5;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.02;
      }
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xffe57f, 0.85);
      rimLight.position.set(-4.5, 3.8, -3.5);
      scene.add(rimLight);

      // Soft studio pedestal contact shadow (grounded!)
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6, 4.6),
        new THREE.MeshBasicMaterial({
          map: makeContactShadowTexture(),
          transparent: true,
          depthWrite: false,
        }),
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = 0.01;
      scene.add(shadowPlane);

      // Subtle warm cream disc base
      const discBase = new THREE.Mesh(
        new THREE.CylinderGeometry(2.05, 2.12, 0.08, 48),
        new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.78, metalness: 0.02 }),
      );
      discBase.position.y = -0.04;
      discBase.receiveShadow = true;
      scene.add(discBase);

      // ================= Composite Grocery Basket Assembly =================
      const heroGroup = new THREE.Group();
      scene.add(heroGroup);

      const yellowPlastic = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.36, metalness: 0.04 });
      const blackFrame = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.62, metalness: 0.12 });
      const darkTrim = new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.45, metalness: 0.25 });

      // Basket bottom tray
      const floorTray = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.1, 1.56), blackFrame);
      floorTray.position.y = 0.05;
      floorTray.castShadow = true;
      floorTray.receiveShadow = true;
      heroGroup.add(floorTray);

      // Corner vertical posts
      const postGeo = new THREE.BoxGeometry(0.14, 0.96, 0.14);
      for (const sx of [-1.06, 1.06]) {
        for (const sz of [-0.71, 0.71]) {
          const post = new THREE.Mesh(postGeo, blackFrame);
          post.position.set(sx, 0.53, sz);
          post.castShadow = true;
          post.receiveShadow = true;
          heroGroup.add(post);
        }
      }

      // Top black rim
      const rimFront = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.12, 0.14), darkTrim);
      rimFront.position.set(0, 1.0, 0.71);
      rimFront.castShadow = true;
      const rimBack = rimFront.clone();
      rimBack.position.z = -0.71;
      const rimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 1.56), darkTrim);
      rimLeft.position.set(-1.1, 1.0, 0);
      rimLeft.castShadow = true;
      const rimRight = rimLeft.clone();
      rimRight.position.x = 1.1;
      heroGroup.add(rimFront, rimBack, rimLeft, rimRight);

      // Yellow horizontal slatted basket walls (distinct silhouette & high-contrast identity)
      const slatHeights = [0.24, 0.48, 0.72];
      for (const y of slatHeights) {
        const frontSlat = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.13, 0.06), yellowPlastic);
        frontSlat.position.set(0, y, 0.72);
        frontSlat.castShadow = true;
        frontSlat.receiveShadow = true;
        const backSlat = frontSlat.clone();
        backSlat.position.z = -0.72;

        const leftSlat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 1.34), yellowPlastic);
        leftSlat.position.set(-1.07, y, 0);
        leftSlat.castShadow = true;
        const rightSlat = leftSlat.clone();
        rightSlat.position.x = 1.07;

        heroGroup.add(frontSlat, backSlat, leftSlat, rightSlat);
      }

      // Front branded plaque
      const plaqueMat = new THREE.MeshStandardMaterial({
        map: makeBrandPlaqueTexture(maxAniso),
        roughness: 0.35,
        metalness: 0.05,
      });
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.37), plaqueMat);
      plaque.position.set(0, 0.48, 0.76);
      plaque.material.polygonOffset = true;
      plaque.material.polygonOffsetFactor = -1;
      heroGroup.add(plaque);

      // Arched carry handle (TubeGeometry) with yellow padded grip
      const handleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.08, 1.0, 0),
        new THREE.Vector3(-0.98, 1.72, 0),
        new THREE.Vector3(0, 1.98, 0),
        new THREE.Vector3(0.98, 1.72, 0),
        new THREE.Vector3(1.08, 1.0, 0),
      ]);
      const handleTube = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 32, 0.045, 12, false), blackFrame);
      handleTube.castShadow = true;
      heroGroup.add(handleTube);

      const handleGrip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.072, 0.62, 16),
        yellowPlastic,
      );
      handleGrip.rotation.z = Math.PI / 2;
      handleGrip.position.set(0, 1.97, 0);
      handleGrip.castShadow = true;
      heroGroup.add(handleGrip);

      // Interior groceries group
      const itemsGroup = new THREE.Group();
      heroGroup.add(itemsGroup);

      // 1. Milk Bottle (LatheGeometry + dark cap + label band)
      const bottlePoints = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.24, 0),
        new THREE.Vector2(0.24, 0.85),
        new THREE.Vector2(0.18, 1.08),
        new THREE.Vector2(0.11, 1.24),
        new THREE.Vector2(0.11, 1.38),
        new THREE.Vector2(0, 1.38),
      ];
      const milkGroup = new THREE.Group();
      const bottleBody = new THREE.Mesh(
        new THREE.LatheGeometry(bottlePoints, 28),
        new THREE.MeshPhysicalMaterial({ color: 0xfffdf5, roughness: 0.14, metalness: 0.0, clearcoat: 0.9 }),
      );
      bottleBody.castShadow = true;
      const bottleCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.125, 0.125, 0.12, 20),
        new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.4, metalness: 0.2 }),
      );
      bottleCap.position.y = 1.4;
      const bottleLabel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.246, 0.246, 0.34, 28, 1, true),
        new THREE.MeshStandardMaterial({ map: makeMilkLabelTexture(maxAniso), roughness: 0.55 }),
      );
      bottleLabel.position.y = 0.48;
      milkGroup.add(bottleBody, bottleCap, bottleLabel);
      milkGroup.position.set(-0.56, 0.1, -0.2);
      milkGroup.rotation.z = 0.08;
      itemsGroup.add(milkGroup);

      // 2. Artisan Bread Loaf (capsule angled inside right rear)
      const breadGroup = new THREE.Group();
      const breadMesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.21, 0.92, 10, 20),
        new THREE.MeshStandardMaterial({ color: 0xc27a34, roughness: 0.88, metalness: 0.0 }),
      );
      breadMesh.castShadow = true;
      breadGroup.add(breadMesh);
      breadGroup.position.set(0.55, 0.72, -0.24);
      breadGroup.rotation.set(0.24, 0.2, -0.45);
      itemsGroup.add(breadGroup);

      // 3. Glossy Red Apples (stem + green leaf)
      const createApple = (scale: number, color: number) => {
        const g = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 24, 20),
          new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 0.55 }),
        );
        body.scale.set(1, 0.92, 1);
        body.castShadow = true;
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.015, 0.02, 0.14, 8),
          new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 }),
        );
        stem.position.y = 0.24;
        stem.rotation.z = 0.18;
        const leaf = new THREE.Mesh(
          new THREE.SphereGeometry(0.075, 10, 8),
          new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65 }),
        );
        leaf.scale.set(1.5, 0.25, 0.75);
        leaf.position.set(0.07, 0.26, 0.01);
        leaf.rotation.z = 0.35;
        g.add(body, stem, leaf);
        g.scale.setScalar(scale);
        return g;
      };
      const apple1 = createApple(1.05, 0xdc2626);
      apple1.position.set(0.06, 0.98, 0.26);
      const apple2 = createApple(0.95, 0xb91c1c);
      apple2.position.set(-0.42, 0.92, 0.34);
      itemsGroup.add(apple1, apple2);

      // 4. Ripe Golden Mango
      const mango = new THREE.Mesh(
        new THREE.SphereGeometry(0.25, 22, 18),
        new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, roughness: 0.34, clearcoat: 0.35 }),
      );
      mango.scale.set(1.38, 0.88, 0.96);
      mango.rotation.set(0.2, -0.5, 0.38);
      mango.position.set(0.56, 0.94, 0.28);
      mango.castShadow = true;
      itemsGroup.add(mango);

      // 5. Fresh Broccoli Crown (stem + clustered green florets)
      const broc = new THREE.Group();
      const brocStem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.15, 0.38, 12),
        new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.78 }),
      );
      brocStem.position.y = 0.12;
      broc.add(brocStem);
      const floretMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.86 });
      const floretPositions: Array<[number, number, number, number]> = [
        [0, 0.38, 0, 0.19],
        [0.14, 0.32, 0.1, 0.14],
        [-0.14, 0.32, 0.08, 0.15],
        [0.1, 0.32, -0.14, 0.14],
        [-0.11, 0.31, -0.12, 0.14],
      ];
      for (const [fx, fy, fz, fr] of floretPositions) {
        const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(fr, 1), floretMat);
        fl.position.set(fx, fy, fz);
        fl.castShadow = true;
        broc.add(fl);
      }
      broc.position.set(-0.08, 0.76, -0.26);
      broc.rotation.z = -0.15;
      itemsGroup.add(broc);

      // 6. Floating Accent Produce (subtle depth orbs orbiting gently)
      const floatingItems: Array<{ mesh: THREE.Object3D; baseY: number; phase: number; amp: number }> = [];
      const orange = new THREE.Mesh(
        new THREE.SphereGeometry(0.21, 20, 18),
        new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.52 }),
      );
      orange.position.set(-1.42, 1.38, 0.35);
      orange.castShadow = true;
      scene.add(orange);
      floatingItems.push({ mesh: orange, baseY: 1.38, phase: 0.2, amp: 0.09 });

      const lime = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 18, 16),
        new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.42 }),
      );
      lime.position.set(1.42, 1.56, -0.15);
      lime.castShadow = true;
      scene.add(lime);
      floatingItems.push({ mesh: lime, baseY: 1.56, phase: 1.8, amp: 0.1 });

      const spiceJar = new THREE.Group();
      const jarGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.17, 0.42, 20),
        new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.22, metalness: 0.08 }),
      );
      const jarLid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.08, 20),
        new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 }),
      );
      jarLid.position.y = 0.24;
      spiceJar.add(jarGlass, jarLid);
      spiceJar.position.set(1.38, 0.72, 0.62);
      spiceJar.rotation.set(0.12, 0.4, -0.16);
      scene.add(spiceJar);
      floatingItems.push({ mesh: spiceJar, baseY: 0.72, phase: 3.1, amp: 0.07 });

      // Pre-warm shaders on hardware WebGL
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Observe visibility so offscreen rendering pauses cleanly
      let visible = true;
      const io = new IntersectionObserver(
        (entries) => {
          visible = entries[0]?.isIntersecting ?? true;
        },
        { threshold: 0.05 },
      );
      io.observe(container);

      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let frameId = 0;
      let disposed = false;
      const startTime = performance.now();

      function afterDraw(cb: () => void) {
        if (disposed) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 8);
      }

      function tick() {
        if (disposed) return;
        if (visible) {
          const t = (performance.now() - startTime) / 1000;
          if (!prefersReduced) {
            heroGroup.rotation.y = Math.sin(t * 0.45) * 0.16 - 0.12;
            heroGroup.position.y = Math.sin(t * 1.1) * 0.045;
            for (const f of floatingItems) {
              f.mesh.position.y = f.baseY + Math.sin(t * 1.35 + f.phase) * f.amp;
              f.mesh.rotation.y = t * 0.35 + f.phase;
            }
          }
          controls.update();
          renderer.render(scene, camera);
        }
        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
      }

      // First render immediately then loop
      tick();

      const handleResize = () => {
        if (!container || disposed) return;
        const w = Math.max(240, container.clientWidth);
        const h = Math.max(260, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const ro = new ResizeObserver(handleResize);
      ro.observe(container);

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        io.disconnect();
        ro.disconnect();
        controls.dispose();
        disposeGroup(heroGroup);
        for (const f of floatingItems) disposeGroup(f.mesh);
        shadowPlane.geometry.dispose();
        (shadowPlane.material as THREE.Material).dispose();
        discBase.geometry.dispose();
        (discBase.material as THREE.Material).dispose();
        envTex.dispose();
        renderer.dispose();
      };
    } catch {
      setFallback(true);
    }
  }, []);

  if (fallback) {
    return (
      <img
        src={FALLBACK_IMAGE}
        alt="Fresh vegetables, fruits, milk, and crusty bread in a woven yellow and black basket"
        referrerPolicy="no-referrer"
        className="h-full w-full rounded-[20px] object-cover"
      />
    );
  }

  return (
    <div className="relative h-full w-full">
      <div
        ref={mountRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D YelloMart grocery basket — drag to rotate"
      />
      <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink/80 px-2.5 py-1 text-[11px] font-medium text-white">
        Drag to rotate basket
      </p>
    </div>
  );
}
