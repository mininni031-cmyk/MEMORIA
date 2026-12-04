import type { MonsterDef, Rank } from '../types/game';

/** 画像パスはキャラクターIDと対応させる（assets/monsters/<ID>.png） */
const img = (id: string) => `assets/monsters/${id}.png`;

const def = (id: string, rank: Rank, name: string, path: string): MonsterDef => ({
  id,
  rank,
  name,
  path,
  image: img(id),
});

/**
 * 試作版キャラクター（20体）。
 * 移動経路は P1 視点（U=前 D=後 L=左 R=右）。キャラクターと経路の対応は固定。
 * 将来は 100 パターンすべてに1体ずつ追加できる。
 */
export const MONSTERS: MonsterDef[] = [
  def('R1_01', 1, 'トッシン', 'U'),
  def('R1_02', 1, 'ヤドロン', 'D'),
  def('R1_03', 1, 'レフガニ', 'L'),
  def('R1_04', 1, 'ライガニ', 'R'),
  def('R2_01', 2, 'カゼオオカミ', 'UU'),
  def('R2_02', 2, 'ホークル', 'UR'),
  def('R2_03', 2, 'イワゴロウ', 'DL'),
  def('R2_04', 2, 'ヒノトカゲ', 'RR'),
  def('R3_01', 3, 'ロックォン', 'UUU'),
  def('R3_02', 3, 'シェルドン', 'UUR'),
  def('R3_03', 3, 'タウロス', 'LLL'),
  def('R3_04', 3, 'オービット', 'RDD'),
  def('R4_01', 4, 'フレイグ', 'UUUU'),
  def('R4_02', 4, 'ルミエラ', 'UURR'),
  def('R4_03', 4, 'グラドン', 'DDDD'),
  def('R4_04', 4, 'ヨウカ', 'UUUL'),
  def('R5_01', 5, 'フレアドラゴン', 'UUUUU'),
  def('R5_02', 5, 'ブリザードドラゴン', 'UURRR'),
  def('R5_03', 5, 'リーフドラゴン', 'LLLUU'),
  def('R5_04', 5, 'ノヴァドラゴン', 'DDDDR'),
];

const BY_ID = new Map(MONSTERS.map((m) => [m.id, m]));

export function getMonster(id: string): MonsterDef {
  const m = BY_ID.get(id);
  if (!m) throw new Error(`Unknown monster id: ${id}`);
  return m;
}

export function monstersOfRank(rank: Rank): MonsterDef[] {
  return MONSTERS.filter((m) => m.rank === rank);
}
