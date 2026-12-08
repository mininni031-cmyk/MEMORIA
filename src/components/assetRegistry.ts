// 画像素材の解決。src/assets/ 以下に置いたファイルをビルド時に自動検出する。
// コンポーネントに画像を直接埋め込まず、必ずここを経由する。
// ファイルが無ければ null を返し、UI は仮の図形を表示する。
import type { MonsterDef, PlayerId } from '../types/game';

const files = import.meta.glob('../assets/**/*.{png,webp,jpg,jpeg,svg}', {
  eager: true,
  import: 'default',
}) as Record<string, string>;

/** "assets/monsters/R1_01.png" のようなパスから URL を得る（拡張子違いも許容） */
export function resolveAsset(path: string): string | null {
  const stem = path.replace(/^\/?(src\/)?/, '').replace(/\.\w+$/, '');
  for (const [key, url] of Object.entries(files)) {
    const k = key.replace(/^\.\.\//, '').replace(/\.\w+$/, '');
    if (k === stem) return url;
  }
  return null;
}

export const monsterImage = (def: MonsterDef) => resolveAsset(def.image);
export const flagImage = (owner: PlayerId) => resolveAsset(`assets/flags/${owner === 'P1' ? 'blue' : 'red'}_flag.png`);
export const boardBackground = () => resolveAsset('assets/backgrounds/stone_board.webp');
