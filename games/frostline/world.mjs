export const WIDTH = 26;
export const HEIGHT = 24;
export const CENTER = {x:12,y:12};
export const keyOf = (x,y) => y * WIDTH + x;
export const inWorld = (x,y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT;
export const neighbors = [[1,0],[-1,0],[0,1],[0,-1]];
export const clamp = (v,min,max) => Math.min(max,Math.max(min,v));
export function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function generateWorld(seed, sites) {
  const rng = random(seed);
  const tiles = [];
  for (let y=0;y<HEIGHT;y++) for (let x=0;x<WIDTH;x++) {
    const dx=x-CENTER.x,dy=y-CENTER.y, roll=rng(), detail=rng();
    const river = 3 + Math.sin(y * 0.37) * 1.35 + Math.sin(y * 0.16) * 0.85;
    const lake = ((x-20.5)/4)**2 + ((y-5)/3.6)**2 < 1;
    const clearing = Math.abs(dx)<=4 && Math.abs(dy)<=4;
    let terrain = 'snow';
    if (lake || (Math.abs(x-river)<0.95 && y>3)) terrain = 'ice';
    else if ((y<=2 || x>=24) && roll<0.8) terrain = 'mountain';
    else if (!clearing && roll < 0.52 + Math.sin(dx*0.67+dy*0.28)*0.17) terrain = 'forest';
    else if (!clearing && roll>0.91) terrain=detail>0.52?'coal':'rock';
    tiles.push({x,y,terrain,detail});
  }
  for (const [dx,dy,terrain] of [[-3,0,'forest'],[-3,-1,'forest'],[-3,-2,'forest'],[-2,-3,'forest'],[-4,1,'forest'],[-4,2,'forest'],[-3,3,'forest'],[-3,4,'forest'],[4,-2,'coal'],[5,-2,'coal'],[4,-3,'coal'],[4,1,'rock'],[4,2,'rock'],[3,3,'rock'],[2,4,'rock']]) {
    tiles[keyOf(CENTER.x+dx,CENTER.y+dy)].terrain=terrain;
  }
  for (const site of sites) {
    const tile = tiles[keyOf(CENTER.x+site.x,CENTER.y+site.y)];
    tile.terrain='snow';
    tile.site=site.id;
  }
  return tiles;
}

export function depositNear(tiles, x, y, terrain) {
  for (let dy=-3;dy<=3;dy++) for (let dx=-3;dx<=3;dx++) {
    if (Math.abs(dx)+Math.abs(dy)>3 || !inWorld(x+dx,y+dy)) continue;
    if (tiles[keyOf(x+dx,y+dy)].terrain===terrain) return true;
  }
  return false;
}
