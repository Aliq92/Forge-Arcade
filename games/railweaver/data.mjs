export const SIZE = 25;
export const STEP = 1 / 30;
export const MODES = { campaign: 'Railway Campaign', endless: 'Endless Logistics', sandbox: 'Creative Sandbox' };
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const STAGES = ['Hamlet', 'Village', 'Town', 'City', 'Regional Hub'];
export const THRESHOLDS = [0, 12, 32, 65, 115];
export const WEATHER = { Clear: 1, Rain: .88, Fog: .72, Snowfall: .66, Thunderstorm: .63 };
export const STOCK = {
  coach: ['Passenger carriage', 12, 460, ['Passengers'], '#cd925c'],
  timber: ['Timber wagon', 14, 360, ['Timber', 'Wooden planks'], '#92583d'],
  coal: ['Coal wagon', 16, 350, ['Coal'], '#494641'],
  ore: ['Ore wagon', 15, 410, ['Iron ore', 'Stone'], '#a46448'],
  tank: ['Tank wagon', 16, 520, ['Oil', 'Fuel'], '#d0a45c'],
  box: ['Boxcar', 13, 385, ['Grain', 'Food', 'Construction materials', 'Manufactured goods'], '#a94b36'],
  container: ['Container wagon', 18, 680, ['Steel', 'Food', 'Wooden planks', 'Construction materials', 'Manufactured goods'], '#408784'],
};
export const LOCOS = {
  pioneer: ['Pioneer Steam', 1.8, 1.12, 2, 1450, 2.0, '#263949'],
  highland: ['Highland Steam', 1.64, 1.65, 3, 2150, 2.7, '#397a65'],
  express: ['Express Steam', 2.65, 1.35, 3, 3400, 3.2, '#a64633'],
  freight: ['Diesel Freight', 2.1, 1.8, 4, 4100, 2.5, '#d79b3c'],
  diesel: ['Diesel Express', 3.02, 2.25, 3, 5300, 3.1, '#317c9b'],
  electric: ['Electric Express', 3.65, 2.7, 4, 6900, 1.45, '#e5cc8f'],
  heavy: ['Heavy Hauler', 1.95, 1.42, 6, 8600, 4.2, '#a8623d'],
  heritage: ['Heritage Special', 2.28, 1.45, 3, 6100, 2.15, '#713b62'],
};
export const INDUSTRIES = {
  forest: ['Forest', 'Timber', {}, 7],
  coal: ['Coal Mine', 'Coal', {}, 7],
  iron: ['Iron Mine', 'Iron ore', {}, 7],
  quarry: ['Quarry', 'Stone', {}, 8],
  farm: ['Farm', 'Grain', {}, 9],
  oil: ['Oil Field', 'Oil', {}, 7],
  sawmill: ['Sawmill', 'Wooden planks', { Timber: 2 }, 5],
  steel: ['Steelworks', 'Steel', { Coal: 2, 'Iron ore': 2 }, 4],
  yard: ['Construction Yard', 'Construction materials', { Stone: 2, 'Wooden planks': 2 }, 5],
  food: ['Food Factory', 'Food', { Grain: 2 }, 6],
  refinery: ['Refinery', 'Fuel', { Oil: 2 }, 6],
  factory: ['Manufacturing Plant', 'Manufactured goods', { Steel: 2, Fuel: 1 }, 5],
};
export const TOWN_GOODS = ['Coal', 'Food', 'Fuel', 'Construction materials', 'Manufactured goods', 'Wooden planks'];
export const SITES = [
  ['alder', 'Alderwick', 4, 11, 'town'], ['brindle', 'Brindle', 9, 11, 'town'],
  ['mill', 'Millhaven', 17, 11, 'town'], ['port', 'Port Mercer', 22, 14, 'town'],
  ['high', 'Highfell', 5, 4, 'town'], ['summit', 'Summit', 10, 4, 'town'],
  ['forest', 'Pine Ridge', 4, 7, 'forest'], ['sawmill', 'Brindle Sawmill', 9, 7, 'sawmill'],
  ['coal', 'Blackrock Colliery', 6, 15, 'coal'], ['iron', 'Redstone Mine', 17, 5, 'iron'],
  ['quarry', 'Granite Quarry', 3, 5, 'quarry'], ['farm', 'Golden Fields', 17, 16, 'farm'],
  ['oil', 'Eastbank Oil Field', 20, 6, 'oil'], ['steel', 'Millhaven Steelworks', 17, 8, 'steel'],
  ['yard', 'Brindle Construction', 9, 14, 'yard'], ['food', 'Meadow Food Works', 20, 16, 'food'],
  ['refinery', 'Eastbank Refinery', 22, 8, 'refinery'], ['factory', 'Mercer Manufacturing', 20, 13, 'factory'],
];
export const TOOLS = {
  inspect: ['Inspect', '⌖', 0], track: ['Track', '╱', 85], curve: ['Curve', '⌒', 110],
  bridge: ['Bridge', '▥', 290], tunnel: ['Tunnel', '∩', 335], station: ['Station', '▣', 370],
  switch: ['Switch', '⑂', 175], signal: ['Signal', '⚑', 130], electric: ['Electrify', 'ϟ', 115],
  building: ['Town', '⌂', 690], industry: ['Industry', '⚙', 860], decor: ['Trees', '♠', 55],
  terrain: ['Terrain', '▧', 0], demolish: ['Demolish', '×', 0],
};
export const RESEARCH = {
  engineering: ['Railway Engineering', 'Higher line speeds, improved weather reliability and cheaper civil works', 1750],
  locomotives: ['Locomotive Technology', 'Higher top speed, acceleration and lower fuel use', 2200],
  logistics: ['Logistics Management', 'Larger storage and waiting rooms, faster loading', 1850],
};
export const CHAPTERS = ['First Tracks', 'Industrial Connections', 'Traffic Control', 'Regional Development', 'Railway Mastery'];
const P = 'Passengers';
const service = (from, to, cargo = P, count = 12, via = []) => ({ from, to, cargo, count, via });
// A mission specifies delivery goals and civil works independently. Via points describe build hints.
const briefs = [
  ['The First Railway', [service('alder','brindle')]],
  ['Passenger Express', [service('alder','brindle',P,36),service('mill','port',P,24)]],
  ['River Crossing', [service('brindle','mill',P,24)], { bridge: 2 }],
  ['Coal Delivery', [service('coal','brindle','Coal',32)]],
  ['Growing Village', [service('coal','brindle','Coal',32),service('alder','brindle',P,24)], {}, 'brindle'],
  ['From Logs to Planks', [service('forest','sawmill','Timber',28),service('sawmill','brindle','Wooden planks',14)]],
  ['Iron Road', [service('iron','steel','Iron ore',45)]],
  ['Steel and Steam', [service('coal','steel','Coal',32),service('iron','steel','Iron ore',30),service('steel','factory','Steel',18)]],
  ['The Mountain Tunnel', [service('high','summit',P,36)], { tunnel: 3 }],
  ['Harvest Express', [service('farm','food','Grain',39),service('food','port','Food',26)]],
  ['Two Trains, One Track', [service('alder','brindle',P,48)], { trains: 2 }],
  ['The Passing Loop', [service('brindle','mill',P,36)], { loop: 1, trains: 2 }],
  ['Junction Master', [service('forest','sawmill','Timber',28),service('alder','brindle',P,24)], { switch: 1 }],
  ['Signal Keeper', [service('alder','brindle',P,48),service('brindle','mill',P,24)], { signal: 3 }],
  ['The Busy Terminal', [service('alder','brindle',P,40),service('forest','sawmill','Timber',15),service('sawmill','brindle','Wooden planks',18),service('coal','brindle','Coal',20)], { trains: 3 }],
  ['Industrial District', [service('quarry','yard','Stone',30),service('forest','sawmill','Timber',30),service('sawmill','yard','Wooden planks',20),service('yard','brindle','Construction materials',20)]],
  ['The Coastal Route', [service('mill','port',P,48),service('farm','food','Grain',22),service('food','port','Food',25)], { curve: 2 }],
  ['Winter Railway', [service('high','summit',P,48),service('coal','brindle','Coal',32)], { tunnel: 3 }],
  ['The Expanding City', [service('mill','port',P,55),service('farm','food','Grain',30),service('food','port','Food',36),service('oil','refinery','Oil',24),service('refinery','port','Fuel',24)], {}, 'port', 2],
  ['Freight Empire', [service('oil','refinery','Oil',45),service('refinery','factory','Fuel',25),service('iron','steel','Iron ore',30),service('coal','steel','Coal',32),service('steel','factory','Steel',20),service('factory','port','Manufactured goods',22)]],
  ['Mountain Logistics', [service('high','summit',P,55),service('quarry','yard','Stone',35),service('forest','sawmill','Timber',40)], { tunnel: 3, engineering: 1 }],
  ['The Great Railway Loop', [service('brindle','mill',P,48),service('mill','port',P,48),service('alder','brindle',P,48)], { loop: 1, switch: 2, bridge: 2 }],
  ['Regional Express', [service('alder','brindle',P,60),service('mill','port',P,60)], { electric: 5, electricTrip: 1 }],
  ['Network Under Pressure', [service('brindle','mill',P,45),service('coal','steel','Coal',32),service('iron','steel','Iron ore',35),service('farm','food','Grain',36)], { signal: 5, trains: 4, logistics: 1 }],
  ['RAILWEAVER MASTER', [service('alder','brindle',P,65),service('brindle','mill',P,60),service('high','summit',P,55),service('forest','sawmill','Timber',40),service('sawmill','brindle','Wooden planks',35),service('food','port','Food',42),service('farm','food','Grain',35)], { bridge: 2, tunnel: 3, loop: 1, signal: 5, trains: 5, engineering: 1, locomotives: 1, logistics: 1 }, 'brindle', 2],
];
export const MISSIONS = briefs.map(([name, services, works = {}, town, stage = 1], index) => ({
  name, services, works, town, stage, index, reward: 1250 + index * 160, funds: 8800 + index * 2100,
}));
export const WORK_LABELS = { bridge: 'bridge spans', tunnel: 'tunnel sections', loop: 'independent rail loops', trains: 'trains in service', switch: 'junction switches', signal: 'signals', curve: 'curved sections', electric: 'electrified sections', electricTrip: 'electric revenue trips', engineering: 'engineering research', locomotives: 'locomotive research', logistics: 'logistics research' };
export const key = (x, y) => y * SIZE + x;
export const xy = n => ({ x: n % SIZE, y: Math.floor(n / SIZE) });
export const edgeKey = (a, b) => a < b ? `${a}-${b}` : `${b}-${a}`;
export function random(seed) {
  let n = seed >>> 0;
  return () => {
    n = (n + 0x6d2b79f5) >>> 0;
    let t = Math.imul(n ^ n >>> 15, 1 | n);
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export function seedNumber(raw) {
  return [...String(raw)].reduce((seed, letter) => Math.imul(seed ^ letter.codePointAt(0), 16777619), 2166136261) >>> 0;
}
