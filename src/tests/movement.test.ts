import { describe, expect, it } from 'vitest';
import { traceRoute, toScreenPath, dirVector } from '../engine/movement';

describe('移動計算', () => {
  it('P1は上が前：前2→右3 は 上,上,右,右,右 を1マスずつ', () => {
    expect(traceRoute({ x: 2, y: 6 }, 'UURRR', 'P1', 9)).toEqual([
      { x: 2, y: 5 },
      { x: 2, y: 4 },
      { x: 3, y: 4 },
      { x: 4, y: 4 },
      { x: 5, y: 4 },
    ]);
  });

  it('P2の移動方向は180度回転する', () => {
    expect(toScreenPath('UURRR', 'P2')).toBe('DDLLL');
    expect(dirVector('U', 'P2')).toEqual({ x: 0, y: 1 });
    expect(dirVector('L', 'P2')).toEqual({ x: 1, y: 0 });
    expect(traceRoute({ x: 4, y: 2 }, 'UR', 'P2', 9)).toEqual([
      { x: 4, y: 3 },
      { x: 3, y: 3 },
    ]);
  });

  it('上下左右のループ移動', () => {
    expect(traceRoute({ x: 4, y: 0 }, 'UU', 'P1', 9).at(-1)).toEqual({ x: 4, y: 7 }); // 仕様例
    expect(traceRoute({ x: 8, y: 4 }, 'RR', 'P1', 9).at(-1)).toEqual({ x: 1, y: 4 }); // 仕様例
    expect(traceRoute({ x: 4, y: 8 }, 'D', 'P1', 9)).toEqual([{ x: 4, y: 0 }]);
    expect(traceRoute({ x: 0, y: 4 }, 'L', 'P1', 9)).toEqual([{ x: 8, y: 4 }]);
  });

  it('L字移動中のループ処理（経路を1マスずつ）', () => {
    // (7,1) から 前2→右3：上へ (7,0)→(7,8)、右へ (8,8)→(0,8)→(1,8)
    expect(traceRoute({ x: 7, y: 1 }, 'UURRR', 'P1', 9)).toEqual([
      { x: 7, y: 0 },
      { x: 7, y: 8 },
      { x: 8, y: 8 },
      { x: 0, y: 8 },
      { x: 1, y: 8 },
    ]);
  });

  it('後方移動による奇襲：P1が後ろへ下がると相手陣地へ出る', () => {
    expect(traceRoute({ x: 3, y: 8 }, 'DDDDR', 'P1', 9)).toEqual([
      { x: 3, y: 0 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
      { x: 4, y: 3 },
    ]);
  });
});
