export const RESOURCES = {
  wood: ['Wood','▥'], coal: ['Coal','◆'], stone: ['Stone','⬟'],
  metal: ['Metal','▰'], food: ['Food','✣'], medicine: ['Medicine','✚'],
};
const building = (name, group, icon, cost, properties = {}) =>
  ({ name, group, icon, cost, size: 1, insulation: 0.6, workers: 0, tier: 1, ...properties });

export const BUILDINGS = {
  shelter: building('Shelter','Housing','⌂',{wood:18,stone:4},{beds:4,insulation:0.88,help:'Four beds with basic insulation.'}),
  cabin: building('Insulated Cabin','Housing','⌂',{wood:30,stone:13,metal:4},{beds:8,insulation:1.5,tier:4,help:'Eight beds and improved insulation.'}),
  refuge: building('Emergency Shelter','Housing','⛨',{wood:25,stone:22,metal:10},{beds:12,insulation:2.2,size:2,tier:13,help:'Twelve beds with storm protection.'}),
  fire: building('Campfire','Heating','♨',{wood:10,stone:4},{output:16,draw:2.1,radius:2.25,help:'Burns wood and warms nearby buildings directly.'}),
  generator: building('Heat Generator','Heating','◉',{wood:25,stone:15,metal:10},{output:42,draw:3,insulation:1,tier:4,help:'Burns coal or wood. Delivers heat through pipes.'}),
  plant: building('Thermal Plant','Heating','▣',{wood:35,stone:30,metal:24},{output:100,draw:6,size:2,insulation:1.1,tier:13,help:'High-capacity district heating. Burns coal or wood.'}),
  wood: building('Woodcutter’s Lodge','Resources','♠',{wood:14,stone:5},{workers:3,resource:'wood',rate:3.8,near:'forest',outdoor:true,help:'Build within three tiles of pines. Staff to harvest wood.'}),
  coal: building('Coal Mine','Resources','◆',{wood:20,stone:12,metal:5},{workers:3,resource:'coal',rate:3.6,near:'coal',outdoor:true,tier:6,help:'Build within three tiles of a coal seam.'}),
  quarry: building('Salvage Yard','Resources','⬟',{wood:14,stone:5},{workers:3,resource:'stone',rate:3.4,near:'rock',outdoor:true,tier:3,help:'Staff near rocks to recover stone and scrap metal.'}),
  depot: building('Storage Depot','Resources','▤',{wood:18,stone:7},{storage:110,help:'Adds 110 units of storage for each resource.'}),
  hunt: building('Hunting Lodge','Food','✣',{wood:15,stone:5},{workers:3,resource:'food',rate:4.1,near:'forest',outdoor:true,help:'Staff near pines to bring in food.'}),
  greenhouse: building('Greenhouse','Food','▧',{wood:22,stone:12,metal:9},{workers:3,resource:'food',rate:5.3,tier:8,insulation:1.25,help:'Produces food at 2°C or warmer. Connect to heat.'}),
  workshop: building('Workshop','Services','⚒',{wood:20,stone:13,metal:6},{workers:2,tier:6,help:'Fabricates metal components from wood and stone. Staff maintain damaged structures.'}),
  medical: building('Medical Station','Services','✚',{wood:19,stone:10,metal:5},{workers:2,insulation:1,tier:4,help:'Staff use medicine to restore health. Staff can also prepare medicine from food.'}),
  outpost: building('Exploration Outpost','Services','⚑',{wood:20,stone:12,metal:5},{workers:2,tier:9,help:'Staff to unlock longer expeditions and improve travel speed.'}),
  pipe: building('Insulated Pipe','Infrastructure','━',{stone:1,metal:1},{infra:true,capacity:30,tier:4,help:'Carries heat between adjacent buildings, pipes, junctions and relays.'}),
  junction: building('Distribution Junction','Infrastructure','╋',{stone:3,metal:2},{infra:true,capacity:50,tier:7,help:'A high-capacity connection for a branching district.'}),
  relay: building('Heat Relay','Infrastructure','⦿',{stone:6,metal:4},{infra:true,capacity:65,tier:7,help:'Carries more heat with lower distribution loss.'}),
  research: building('Research Station','Technology','⌬',{wood:24,stone:15,metal:9},{workers:2,tier:6,help:'Assign a researcher to unlock technology.'}),
  observatory: building('Weather Observatory','Technology','◈',{wood:17,stone:16,metal:10},{workers:1,tier:10,help:'Staff to reveal another forecast period and more precise temperatures.'}),
};
export const GROUPS = ['Housing','Heating','Resources','Food','Services','Infrastructure','Technology'];
export const TECH = {
  Heating: [
    ['fireEfficiency','Efficient Campfires',{wood:14,stone:6},'Campfires burn 25% less wood.'],
    ['insulation','Improved Insulation',{wood:12,metal:5},'Buildings lose 20% less heat.'],
    ['pipes','Reinforced Pipes',{stone:12,metal:8},'Network edges carry 40% more heat and lose less in transit.'],
    ['generatorEfficiency','Efficient Generators',{coal:10,metal:10},'Generators burn 25% less fuel.'],
    ['plantPower','Advanced Thermal Plants',{coal:16,metal:14},'Thermal Plants produce 25% more heat.'],
  ],
  Survival: [
    ['shelters','Improved Shelters',{wood:14,food:7},'Each housing building gains two beds.'],
    ['treatment','Better Medical Treatment',{food:12,medicine:4},'Medical stations restore 50% more health.'],
    ['storageFood','Efficient Food Storage',{wood:16,stone:10},'The settlement consumes 15% less food.'],
    ['crops','Greenhouse Improvements',{metal:10,food:15},'Greenhouses produce 35% more food.'],
    ['supplies','Emergency Supplies',{wood:12,food:15},'Adds 25 food and 15 coal.'],
  ],
  Industry: [
    ['gathering','Improved Gathering',{wood:12,stone:8},'Gather sites, lodges, mines and yards produce 20% more.'],
    ['workshop','Advanced Workshops',{metal:8,coal:8},'Workshops make 50% more components.'],
    ['storage','Increased Storage',{wood:20,stone:12},'Each resource gains 70 units of capacity.'],
    ['construction','Faster Construction',{wood:18,metal:8},'Construction crews work 45% faster.'],
    ['reliability','Machinery Reliability',{metal:12,coal:10},'Halves wear and emergency equipment damage.'],
  ],
};
export const WEATHER = {
  clear: { name:'Clear Winter', temp:0, wind:0.1, snow:0.08, work:1 },
  snow: { name:'Snowfall', temp:-4, wind:0.25, snow:0.35, work:0.89 },
  wind: { name:'Strong Winds', temp:-5, wind:0.62, snow:0.3, work:0.74 },
  blizzard: { name:'Blizzard', temp:-12, wind:0.85, snow:0.82, work:0.5, severe:true },
  whiteout: { name:'Whiteout', temp:-18, wind:1, snow:1, work:0.32, severe:true },
};
export const thermalState = temperature => (
  temperature < -12 ? ['Critical','#374eaa','✖'] :
  temperature < -5 ? ['Freezing','#6fb9f3','❄'] :
  temperature < 2 ? ['Cold','#87d5db','▽'] :
  temperature < 10 ? ['Cool','#e9cf78','◇'] :
  temperature <= 21 ? ['Comfortable','#f0a75d','●'] :
  ['Overheated','#f57561','▲']
);
export const SITES = [
  {id:'cabin',name:'Abandoned Cabin',x:-4,y:3,days:0.38,food:4,metal:0,crew:1,rewards:{wood:16,food:14,medicine:3},response:'Recovered an emergency supply cache.'},
  {id:'camp',name:'Remote Survivor Camp',x:5,y:3,days:0.55,food:8,metal:2,crew:2,people:3,rewards:{food:12},tier:9,response:'Three stranded survivors joined the settlement.'},
  {id:'mine',name:'Frozen Mining Station',x:6,y:-3,days:0.7,food:8,metal:3,crew:2,rewards:{coal:40,metal:12},reveal:'seam',tier:9,response:'Found a route to a hidden coal seam.'},
  {id:'transport',name:'Crashed Transport',x:-6,y:-2,days:0.85,food:10,metal:4,crew:2,rewards:{metal:25,medicine:10},equipment:1,tier:10,remote:true,response:'Recovered insulated expedition equipment.'},
  {id:'seam',name:'Hidden Coal Deposit',x:8,y:-4,days:0.6,food:8,metal:3,crew:2,rewards:{coal:55},after:'mine',tier:10,response:'Marked a new coal seam and hauled back fuel.'},
  {id:'warehouse',name:'Supply Warehouse',x:6,y:6,days:1.05,food:12,metal:4,crew:2,rewards:{food:48,wood:30,medicine:6},tier:11,remote:true,response:'Recovered sealed winter stores.'},
  {id:'facility',name:'Ancient Research Facility',x:-8,y:5,days:1.2,food:14,metal:5,crew:3,rewards:{metal:26},equipment:1,tech:'pipes',tier:13,remote:true,response:'Recovered reinforced pipe designs and equipment.'},
];
