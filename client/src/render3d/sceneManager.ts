import * as THREE from 'three';

export interface CameraFollowOptions {
  targetX: number;
  targetZ: number;
  vx?: number;
  vz?: number;
  zoomScale?: number;
  shakeX?: number;
  shakeY?: number;
}

/**
 * Manages the Three.js WebGLRenderer, Scene, PerspectiveCamera, and base industrial lighting.
 */
export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fillLight: THREE.DirectionalLight;

  private camTargetX = 1200;
  private camTargetZ = 900;
  private camDistance = 660;
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly intersectPt = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#080b10');
    this.scene.fog = new THREE.FogExp2('#080b10', 0.00042);

    this.camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
      10,
      4500
    );
    this.camera.position.set(1200, 560, 1280);
    this.camera.lookAt(1200, 0, 900);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    // Industrial 3-point lighting
    this.hemiLight = new THREE.HemisphereLight('#94a3b8', '#1e293b', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff4e6', 2.2);
    this.sunLight.position.set(1500, 1100, 1200);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 200;
    this.sunLight.shadow.camera.far = 3200;
    const d = 1100;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0006;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight('#38bdf8', 0.65);
    this.fillLight.position.set(-400, 500, -300);
    this.scene.add(this.fillLight);
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  public updateCamera(opts: CameraFollowOptions): void {
    const leadX = opts.targetX + (opts.vx ?? 0) * 0.14;
    const leadZ = opts.targetZ + (opts.vz ?? 0) * 0.14;
    this.camTargetX += (leadX - this.camTargetX) * 0.15;
    this.camTargetZ += (leadZ - this.camTargetZ) * 0.15;

    const targetDist = 640 * (opts.zoomScale ?? 1);
    this.camDistance += (targetDist - this.camDistance) * 0.08;

    // Responsive zoom-out slightly on narrow portrait screens so combat stays readable
    const aspect = this.camera.aspect;
    const portraitScale = aspect < 1 ? Math.min(1.45, 1 / Math.max(0.6, aspect)) : 1;
    const dist = this.camDistance * portraitScale;

    const shakeX = opts.shakeX ?? 0;
    const shakeY = opts.shakeY ?? 0;

    // Angled overhead combat perspective (~56 deg pitch)
    const camHeight = dist * 0.84;
    const camBackZ = dist * 0.54;

    this.camera.position.set(
      this.camTargetX + shakeX,
      camHeight + shakeY,
      this.camTargetZ + camBackZ
    );
    this.camera.lookAt(this.camTargetX, 0, this.camTargetZ);

    // Keep shadow frustum centered near active camera target
    this.sunLight.position.set(this.camTargetX + 350, 1050, this.camTargetZ + 320);
    this.sunLight.target.position.set(this.camTargetX, 0, this.camTargetZ);
  }

  public getCameraTarget(): { x: number; z: number } {
    return { x: this.camTargetX, z: this.camTargetZ };
  }

  /**
   * Raycasts screen coordinates onto the Y=0 arena ground plane to compute world aim angle.
   */
  public screenToArenaPoint(clientX: number, clientY: number): { x: number; z: number } | null {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.ndc.set((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.intersectPt);
    return hit ? { x: hit.x, z: hit.z } : null;
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.renderer.dispose();
  }
}
