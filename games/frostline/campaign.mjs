const scenario = (name, objective, hint, options = {}) => ({name,objective,hint,...options});
export const CAMPAIGN = [
  scenario('First Flame','Gather 3 wood and keep the campfire lit through dawn.','Assign two workers to the pine stand west of camp. The simulation starts paused.',{population:4,until:1,start:0.68}),
  scenario('A Place to Sleep','House all 8 survivors and keep them settled until morning.','Build a second shelter within the campfire’s orange outline. Assign a builder to speed construction.',{population:8,until:0.42}),
  scenario('Winter Supplies','Produce at least 5 wood and 5 food per day.','Build and staff a Hunting Lodge and Woodcutter’s Lodge near the western pines.',{population:6,until:0.48,layout:'beds'}),
  scenario('Keeping Warm','Use network heat in two occupied homes and warm both to at least 2°C.','Build a generator east of camp. Run pipes around the fire to link both homes.',{population:8,until:0.55,layout:'beds'}),
  scenario('The First Blizzard','Get all 8 survivors through the blizzard with health above 70 and at least 10 fuel in reserve.','The blizzard arrives at 06:00 on day 2. Gather wood or dispatch scouts to the abandoned cabin for supplies.',{population:8,until:1.42,layout:'heat',storm:[1.25,1.42,'blizzard']}),
  scenario('Black Gold','Mine 10 coal and complete Efficient Campfires research.','Staff the mine near the eastern outcrop and the research station. Select the Heating branch.',{population:8,until:0.55,layout:'industry'}),
  scenario('A Connected Village','Supply network heat to three buildings through a working junction.','Join the generator and both shelters to the junction, then branch toward the lodge. Inspect Thermal view.',{population:8,until:0.42,layout:'junction'}),
  scenario('Frozen Harvest','Produce 8 food from a heated greenhouse.','Finish the pipe run to the greenhouse and staff it. Crops need at least 2°C.',{population:8,until:0.75,layout:'crops'}),
  scenario('Rescue Mission','Rescue three survivors. House everyone and keep occupied homes above freezing.','Send two workers to the survivor camp. Build and heat more housing before they return.',{population:8,until:0.7,layout:'rescue'}),
  scenario('Beyond the Forest','Explore the mining station and hidden coal seam. Produce 5 coal and 4 stone per day.','The mining station reveals the seam. Staff the mine and build a Salvage Yard by the eastern rocks.',{population:10,until:1.25,layout:'frontier'}),
  scenario('Broken Network','Repair the damaged pipe and restore heat delivery to two buildings.','Select the damaged pipe southeast of the fire and repair it for 2 stone and 2 metal.',{population:8,until:0.35,layout:'broken'}),
  scenario('Fuel Crisis','Keep network heat running through the fuel crisis with 15 coal in reserve.','The firewood stores are low. Put two or three workers in the mine and use the generator’s coal mode.',{population:8,until:1.18,layout:'crisis',storm:[0.6,1.13,'wind']}),
  scenario('The Great Whiteout','Survive the whiteout with health above 65 and three warm networked homes.','Run a pipe south of the cabin to tie it into the heating network before the whiteout.',{population:10,until:1.72,layout:'storm',storm:[0.85,1.72,'whiteout']}),
  scenario('A City in the Snow','House at least 16 survivors, produce more food than is consumed and warm three homes via the network.','Connect the plant and the third home. Staff the greenhouse and Hunting Lodge.',{population:16,until:0.85,layout:'city'}),
  scenario('The Last Winter','Shelter 20 people through the whiteout with health above 72, four warm networked homes, sustainable food and 20 coal.','Prepare all four homes, route thermal plant heat through relays, and staff food production and the mine.',{population:20,until:2.15,layout:'last',storm:[1.1,2.15,'whiteout']}),
];

const core = [['fire',0,0],['shelter',-1,0]];
const beds = [...core,['shelter',0,1]];
const heater = [...beds,['generator',2,0],['pipe',1,0],['pipe',1,1],['pipe',0,-1],['pipe',1,-1],['pipe',-1,-1]];
const industry = [...heater,['coal',3,-2],['research',2,-2],['hunt',-2,1,2],['wood',-2,0,2]];
const rescue = [...heater,['hunt',-2,1,2],['wood',-2,0,2],['outpost',3,0,1]];
const city = [['fire',0,0],['cabin',-1,0],['cabin',0,1],['cabin',-2,-1],['plant',2,-1],
  ['relay',1,0],['relay',1,1],['junction',1,-1],['relay',0,-1],['relay',-1,-1],
  ['greenhouse',0,-2,2],['hunt',-2,1,2],['wood',-2,0,2],['coal',3,-2,2]];
export const LAYOUTS = {
  core, beds, heat: heater, industry,
  junction:[...beds,['generator',2,0],['hunt',0,-2,2],['pipe',1,-1],['pipe',0,-1],['pipe',-1,-1],['pipe',1,1]],
  crops:[...heater,['greenhouse',3,1,0],['hunt',-2,1,2]],
  rescue, frontier:[...rescue,['cabin',-1,1],['coal',3,-2,0]],
  broken:heater.map(row=>row[0]==='pipe' && row[1]===1 && row[2]===0 ? [...row,0,0] : row),
  crisis:[...heater,['coal',3,-2],['hunt',-2,1,2]],
  storm:[...heater,['cabin',-1,1],['hunt',-2,1,2],['coal',3,-2,2],['pipe',1,2]],
  city:city.filter(row=>!(row[0]==='relay'&&((row[1]===1&&row[2]===0)||(row[1]===-1&&row[2]===-1)))), last:[...city,['shelter',0,3],['relay',-1,1],['relay',1,2],['medical',2,2,1]],
};
export const TUTORIAL = [
  ['Gather wood','Tap a pine tile, then assign a worker to gather timber.',s=>s.stats.gatheredWood>=1],
  ['Start the campfire','Select the campfire in the clearing and turn it on.',s=>s.buildings.some(b=>b.kind==='fire'&&b.on)],
  ['Build a shelter','Open Build → Housing. Choose Shelter, select a free tile near the fire, then confirm placement.',s=>s.buildings.filter(b=>b.kind==='shelter'&&b.complete).length>=2],
  ['Assign lodge workers','Build a Hunting Lodge near the pines and assign a worker in its inspector.',s=>s.buildings.some(b=>b.kind==='hunt'&&b.workers>0)],
  ['Produce food','Run the settlement until the hunters bring food back.',s=>s.stats.produced.food>=1],
  ['Build a generator','Build a Heat Generator near camp. It can burn either coal or wood.',s=>s.buildings.some(b=>b.kind==='generator'&&b.complete)],
  ['Connect a home','Place a pipe between the generator and a home. Warmth moves through adjacent infrastructure.',s=>s.thermal.connections.some(b=>b.network>0&&b.beds)],
  ['Inspect thermal coverage','Open Thermal to view the network and building temperatures.',s=>s.stats.overlay],
  ['Prepare for a storm','Open Forecast. Set aside at least 20 wood and 8 coal before the storm.',s=>s.stats.forecast&&s.resources.wood>=20&&s.resources.coal>=8],
];
