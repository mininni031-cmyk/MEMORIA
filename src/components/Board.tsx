import type { ReactNode } from 'react';
import { boardBackground } from './assetRegistry';

export interface BoardProps {
  size: number;
  renderCell: (x: number, y: number) => ReactNode;
  cellClass?: (x: number, y: number) => string;
  onCellClick?: (x: number, y: number) => void;
  /** セル右下の小さなラベル（経路の歩数など） */
  cellBadge?: (x: number, y: number) => ReactNode;
  /** マウスホバー（PC）。盤外に出たら null */
  onCellHover?: (cell: { x: number; y: number } | null) => void;
  /** 盤面の上に重ねる表示（告知バナーなど） */
  overlay?: ReactNode;
}

/** 盤面（レスポンシブなN×Nグリッド）。座標 (x,y)：左上が(0,0) */
export function Board({ size, renderCell, cellClass, onCellClick, cellBadge, onCellHover, overlay }: BoardProps) {
  const bg = boardBackground();
  const cells: ReactNode[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const extra = cellClass?.(x, y) ?? '';
      const badge = cellBadge?.(x, y);
      cells.push(
        <div
          key={`${x},${y}`}
          className={`board__cell ${(x + y) % 2 ? 'is-dark' : 'is-light'} ${extra}`}
          data-x={x}
          data-y={y}
          onClick={onCellClick ? () => onCellClick(x, y) : undefined}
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
      className="board"
      onMouseLeave={onCellHover ? () => onCellHover(null) : undefined}
      style={{ ['--board-n' as string]: size, ...(bg ? { backgroundImage: `url(${bg})` } : {}) }}
    >
      {cells}
    </div>
    {overlay}
    </div>
  );
}
