import type { ReactNode } from 'react';
import { boardBackground } from './assetRegistry';

export interface BoardProps {
  size: number;
  renderCell: (x: number, y: number) => ReactNode;
  cellClass?: (x: number, y: number) => string;
  onCellClick?: (x: number, y: number) => void;
  /** 右クリック（選択解除・駒を外す など） */
  onCellContextMenu?: (x: number, y: number) => void;
  /** ドラッグ＆ドロップで落とされた（data はドラッグ元が渡した文字列） */
  onCellDrop?: (x: number, y: number, data: string) => void;
  /** セル右下の小さなラベル（経路の歩数など） */
  cellBadge?: (x: number, y: number) => ReactNode;
  /** マウスホバー（PC）。盤外に出たら null */
  onCellHover?: (cell: { x: number; y: number } | null) => void;
  /** 盤面の上に重ねる表示（告知バナーなど） */
  overlay?: ReactNode;
  /** 上下左右を反転して描く（オンラインで紅の陣＝P2側から見るとき）。座標はそのまま */
  flip?: boolean;
}

/** ドラッグ＆ドロップで受け渡すデータの種類 */
export const DND_TYPE = 'text/plain';

/** 盤面（N×Nグリッド）。座標 (x,y)：左上が(0,0) */
export function Board({ size, renderCell, cellClass, onCellClick, onCellContextMenu, onCellDrop, cellBadge, onCellHover, overlay, flip = false }: BoardProps) {
  const bg = boardBackground();
  const cells: ReactNode[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const x = flip ? size - 1 - col : col;
      const y = flip ? size - 1 - row : row;
      const extra = cellClass?.(x, y) ?? '';
      const badge = cellBadge?.(x, y);
      cells.push(
        <div
          key={`${x},${y}`}
          className={`board__cell ${(x + y) % 2 ? 'is-dark' : 'is-light'} ${extra}`}
          data-x={x}
          data-y={y}
          onClick={onCellClick ? () => onCellClick(x, y) : undefined}
          onContextMenu={
            onCellContextMenu
              ? (e) => {
                  e.preventDefault();
                  onCellContextMenu(x, y);
                }
              : undefined
          }
          onDragOver={
            onCellDrop
              ? (e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  e.currentTarget.classList.add('is-dragover');
                }
              : undefined
          }
          onDragLeave={onCellDrop ? (e) => e.currentTarget.classList.remove('is-dragover') : undefined}
          onDrop={
            onCellDrop
              ? (e) => {
                  e.preventDefault();
                  e.currentTarget.classList.remove('is-dragover');
                  const data = e.dataTransfer.getData(DND_TYPE);
                  if (data) onCellDrop(x, y, data);
                }
              : undefined
          }
          onMouseEnter={onCellHover ? () => onCellHover({ x, y }) : undefined}
          role={onCellClick ? 'button' : undefined}
        >
          {renderCell(x, y)}
          {badge !== undefined && badge !== null && <span className="board__badge">{badge}</span>}
        </div>,
      );
    }
  }
  return (
    <div className="board-frame">
      <div
        className={`board ${flip ? 'is-flipped' : ''}`}
        onMouseLeave={onCellHover ? () => onCellHover(null) : undefined}
        onContextMenu={onCellContextMenu ? (e) => e.preventDefault() : undefined}
        style={{ ['--board-n' as string]: size, ...(bg ? { backgroundImage: `url(${bg})` } : {}) }}
      >
        {cells}
      </div>
      {overlay}
    </div>
  );
}
