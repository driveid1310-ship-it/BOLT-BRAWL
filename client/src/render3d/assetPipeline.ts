import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface AssetLoadProgress {
  loaded: number;
  total: number;
  percent: number;
  currentUrl: string;
}

export interface LoadedModelResult {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  fromFallback: boolean;
}

/**
 * Manages GLB/glTF asset loading with progress tracking, caching,
 * and automatic procedural fallback when Blender GLB files are unavailable.
 */
export class AssetPipeline {
  private loader = new GLTFLoader();
  private cache = new Map<string, { scene: THREE.Group; animations: THREE.AnimationClip[] }>();
  private failedUrls = new Set<string>();

  public async loadOrFallback(
    url: string,
    fallbackFactory: () => THREE.Group,
    onProgress?: (progress: AssetLoadProgress) => void
  ): Promise<LoadedModelResult> {
    const cached = this.cache.get(url);
    if (cached) {
      return {
        scene: cached.scene.clone(true),
        animations: cached.animations,
        fromFallback: false,
      };
    }

    if (this.failedUrls.has(url)) {
      return {
        scene: fallbackFactory(),
        animations: [],
        fromFallback: true,
      };
    }

    try {
      const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>(
        (resolve, reject) => {
          this.loader.load(
            url,
            (loaded) => resolve({ scene: loaded.scene, animations: loaded.animations || [] }),
            (evt) => {
              if (onProgress && evt.total > 0) {
                onProgress({
                  loaded: evt.loaded,
                  total: evt.total,
                  percent: Math.round((evt.loaded / evt.total) * 100),
                  currentUrl: url,
                });
              }
            },
            (err) => reject(err)
          );
        }
      );

      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      this.cache.set(url, gltf);
      return {
        scene: gltf.scene.clone(true),
        animations: gltf.animations,
        fromFallback: false,
      };
    } catch {
      this.failedUrls.add(url);
      return {
        scene: fallbackFactory(),
        animations: [],
        fromFallback: true,
      };
    }
  }

  public clearCache(): void {
    this.cache.clear();
    this.failedUrls.clear();
  }
}
