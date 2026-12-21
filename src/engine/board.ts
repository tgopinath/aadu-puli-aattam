/**
 * Board geometry for Aadu Puli Aattam.
 *
 * The traditional board is a triangle (apex + four rays) crossed by a
 * rectangle across its upper three rows, giving 23 intersections:
 *
 *                      0
 *     1     2    3   4    5     6        row 1
 *     7     8    9  10   11    12        row 2
 *    13    14   15  16   17    18        row 3
 *          19   20  21   22              row 4 (base)
 *
 * Every straight line on the board is listed in `lines`. Adjacency (a step)
 * is two consecutive points on a line; a jump is three consecutive points
 * on a line. Nothing else is legal, so the whole rules engine derives from
 * this one list.
 */

export interface Point {
  id: number;
  x: number;
  y: number;
  row: number;
}

export interface Jump {
  over: number;
  to: number;
}

export interface BoardGeometry {
  id: string;
  points: Point[];
  lines: number[][];
  adj: number[][];
  jumps: Jump[][];
  edges: [number, number][];
  viewBox: { w: number; h: number };
}

/** Build adjacency and jump tables from a list of straight lines. */
export function fromLines(id: string, points: Point[], lines: number[][], viewBox = { w: 400, h: 380 }): BoardGeometry {
  const n = points.length;
  const adjSets = Array.from({ length: n }, () => new Set<number>());
  const jumpMaps = Array.from({ length: n }, () => new Map<number, number>());
  const edgeSet = new Set<string>();
  const edges: [number, number][] = [];

  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      const a = line[i];
      const b = line[i + 1];
      const c = line[i + 2];
      if (b !== undefined) {
        adjSets[a].add(b);
        adjSets[b].add(a);
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          edges.push(a < b ? [a, b] : [b, a]);
        }
      }
      if (b !== undefined && c !== undefined) {
        jumpMaps[a].set(c, b);
        jumpMaps[c].set(a, b);
      }
    }
  }

  return {
    id,
    points,
    lines,
    adj: adjSets.map((s) => [...s].sort((x, y) => x - y)),
    jumps: jumpMaps.map((m) => [...m.entries()].map(([to, over]) => ({ over, to })).sort((x, y) => x.to - y.to)),
    edges,
    viewBox,
  };
}

const APEX = { x: 200, y: 28 };
const ROW_Y = [150, 215, 280, 345];
const OUTER = 162 / (345 - APEX.y); // horizontal spread per unit height, outer rays
const INNER = OUTER / 3; // inner rays
const RECT_HALF = 184; // half width of the rectangle

const ray = (k: number, y: number) => APEX.x + k * (y - APEX.y);

export function buildTraditionalBoard(): BoardGeometry {
  const points: Point[] = [{ id: 0, x: APEX.x, y: APEX.y, row: 0 }];
  for (let r = 0; r < 3; r++) {
    const y = ROW_Y[r];
    const xs = [APEX.x - RECT_HALF, ray(-OUTER, y), ray(-INNER, y), ray(INNER, y), ray(OUTER, y), APEX.x + RECT_HALF];
    xs.forEach((x) => points.push({ id: points.length, x: Math.round(x * 10) / 10, y, row: r + 1 }));
  }
  const yb = ROW_Y[3];
  [ray(-OUTER, yb), ray(-INNER, yb), ray(INNER, yb), ray(OUTER, yb)].forEach((x) =>
    points.push({ id: points.length, x: Math.round(x * 10) / 10, y: yb, row: 4 }),
  );

  const lines = [
    // horizontal rows
    [1, 2, 3, 4, 5, 6],
    [7, 8, 9, 10, 11, 12],
    [13, 14, 15, 16, 17, 18],
    [19, 20, 21, 22],
    // four rays from the apex
    [0, 2, 8, 14, 19],
    [0, 3, 9, 15, 20],
    [0, 4, 10, 16, 21],
    [0, 5, 11, 17, 22],
    // rectangle sides
    [1, 7, 13],
    [6, 12, 18],
  ];
  return fromLines('traditional-23', points, lines);
}

export const TRADITIONAL_BOARD = buildTraditionalBoard();

/**
 * Bagh Chal (Nepal): a 5×5 grid of 25 points. Every row and column is a line, plus the
 * diagonals through the points whose row + column is even (the alquerque pattern):
 *
 *    0 - 1 - 2 - 3 - 4
 *    | \ | / | \ | / |
 *    5 - 6 - 7 - 8 - 9
 *    | / | \ | / | \ |
 *   10 -11 -12 -13 -14
 *    | \ | / | \ | / |
 *   15 -16 -17 -18 -19
 *    | / | \ | / | \ |
 *   20 -21 -22 -23 -24
 */
export function buildBaghChalBoard(): BoardGeometry {
  const step = 88, m = 24;
  const points: Point[] = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) points.push({ id: r * 5 + c, x: m + c * step, y: m + r * step, row: r });
  const at = (r: number, c: number) => r * 5 + c;
  const lines: number[][] = [];
  for (let r = 0; r < 5; r++) lines.push([0, 1, 2, 3, 4].map((c) => at(r, c)));
  for (let c = 0; c < 5; c++) lines.push([0, 1, 2, 3, 4].map((r) => at(r, c)));
  lines.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20], [2, 6, 10], [2, 8, 14], [10, 16, 22], [14, 18, 22]);
  return fromLines('baghchal-25', points, lines, { w: m * 2 + step * 4, h: m * 2 + step * 4 });
}

export const BAGH_CHAL_BOARD = buildBaghChalBoard();


/**
 * Small triangle (Huli-Mane Ata, "the simplest" tiger game): a triangle with a line from the apex
 * to the middle of the base and two lines across it, giving 10 points:
 *
 *              0
 *           1  2  3
 *         4    5    6
 *       7      8      9
 *
 * Source: R. Vasantha (2003), "Board Games from the City of Vijayanagara (Hampi), 1336–1565:
 * a survey and a study", Board Game Studies 6, pp. 27–28 and fig. 4 — a graffiti board at Hampi,
 * still played by children in Karnataka with one tiger on the apex and five lambs, "on ten points".
 * Rules as catalogued by the Digital Ludeme Project (Ludii, "Huli-Mane Ata").
 */
export function buildTriangleBoard(): BoardGeometry {
  const apex = { x: 200, y: 28 }, dy = 108, dx = 60;
  const points: Point[] = [{ id: 0, x: apex.x, y: apex.y, row: 0 }];
  for (let r = 1; r <= 3; r++) {
    const y = apex.y + r * dy;
    [apex.x - r * dx, apex.x, apex.x + r * dx].forEach((x) => points.push({ id: points.length, x, y, row: r }));
  }
  const lines = [
    // left side, centre line, right side
    [0, 1, 4, 7],
    [0, 2, 5, 8],
    [0, 3, 6, 9],
    // the two cross lines and the base
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
  ];
  return fromLines('triangle-10', points, lines, { w: 400, h: 380 });
}

export const TRIANGLE_BOARD = buildTriangleBoard();

export const BOARDS: Record<string, BoardGeometry> = {
  [TRADITIONAL_BOARD.id]: TRADITIONAL_BOARD,
  [BAGH_CHAL_BOARD.id]: BAGH_CHAL_BOARD,
  [TRIANGLE_BOARD.id]: TRIANGLE_BOARD,
};
