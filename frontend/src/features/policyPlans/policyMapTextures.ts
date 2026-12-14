import { LinearMipmapLinearFilter, SRGBColorSpace, Texture, TextureLoader } from 'three';

async function loadMapTexture(url: string): Promise<Texture> {
  let texture: Texture;
  if (typeof createImageBitmap === 'function') {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Policy map image unavailable');
    texture = new Texture(await createImageBitmap(await response.blob()));
    // WebGL cannot flip ImageBitmap on upload. Correct the UV transform
    // while keeping the original orientation for pixel hit testing.
    texture.flipY = false;
    texture.repeat.y = -1;
    texture.offset.y = 1;
  } else {
    texture = await new TextureLoader().loadAsync(url);
  }
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** A visible sheet needs either the overview or a detail texture for every tile in view. */
export function canDisplayPolicySheet(
  visible: readonly { index: number }[],
  overview: Texture | undefined,
  details: ReadonlyMap<number, Texture> | undefined,
): boolean {
  return visible.length > 0 && (overview !== undefined ||
    (details !== undefined && visible.every(tile => details.has(tile.index))));
}

interface TextureEntry {
  pending: Promise<Texture>;
  texture?: Texture;
  users: number;
  bytes: number;
}

export class PolicyMapTextureCache {
  private readonly entries = new Map<string, TextureEntry>();
  private bytes = 0;

  constructor(private readonly load = loadMapTexture, private readonly byteLimit = 64 * 1024 * 1024) {}

  acquire(url: string) {
    let entry = this.entries.get(url);
    if (entry) this.entries.delete(url);
    else {
      const loaded = { users: 0, bytes: 0 } as TextureEntry;
      loaded.pending = this.load(url).then(texture => {
        loaded.texture = texture;
        loaded.bytes = Math.ceil(texture.image.width * texture.image.height * 16 / 3);
        this.bytes += loaded.bytes;
        this.trim();
        return texture;
      }, error => {
        this.entries.delete(url);
        throw error;
      });
      entry = loaded;
    }
    this.entries.set(url, entry);
    entry.users++;
    const current = entry;
    let released = false;
    return { texture: entry.pending, release: () => {
      if (released) return;
      released = true;
      current.users--;
      this.trim();
    } };
  }

  private trim() {
    for (const [url, entry] of this.entries) {
      if (this.bytes <= this.byteLimit) break;
      if (entry.users || !entry.texture) continue;
      this.bytes -= entry.bytes;
      this.entries.delete(url);
      entry.texture.dispose();
      entry.texture.image.close?.();
    }
  }
}

export const policyMapTextures = new PolicyMapTextureCache();
