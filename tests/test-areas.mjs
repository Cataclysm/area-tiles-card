// area-tiles-card: which areas, the values, the mini chips, header, actions, redraws
import fs from 'fs';
import {hassOf, card, $, $$, text, sleep, throws, ok, done, at, NOW, X} from './setup.mjs';
const TAG = 'area-tiles-card';
ok(X.VERSION === JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version, 'one version number everywhere');

const floors = {up: {floor_id: 'up', name: 'Upstairs'}, down: {floor_id: 'down', name: 'Downstairs'}, empty: {floor_id: 'empty', name: 'Empty'}};
const areas = {bed: {area_id: 'bed', name: 'Bedroom', floor_id: 'up', temperature_entity_id: 'sensor.bed_t', humidity_entity_id: 'sensor.bed_h'},
  hall: {area_id: 'hall', name: 'Hall', floor_id: 'down'}, kitchen: {area_id: 'kitchen', name: 'Kitchen', floor_id: 'down', temperature_entity_id: 'sensor.kitchen_t'},
  attic: {area_id: 'attic', name: 'Attic', floor_id: 'up'}, shed: {area_id: 'shed', name: 'Shed', floor_id: null}};
const S = {'sensor.bed_t': [17.84, '°C', 'temperature'], 'sensor.bed_h': [55, '%', 'humidity'], 'sensor.kitchen_t': [21.2, '°C', 'temperature'], 'sensor.kitchen_h': [48.4, '%', 'humidity'],
  'light.bed': ['off'], 'light.k1': ['on'], 'light.k2': ['on'], 'switch.shed': ['off'], 'binary_sensor.hall': ['off', undefined, 'motion']};
const entities = {'sensor.bed_t': {area_id: 'bed'}, 'sensor.kitchen_h': {area_id: 'kitchen'}, 'light.bed': {area_id: 'bed'}, 'light.k1': {device_id: 'd'}, 'light.k2': {area_id: 'kitchen'}, 'switch.shed': {area_id: 'shed'},
  'binary_sensor.hall': {area_id: 'hall'}};
const REG = {areas, floors, entities, devices: {d: {area_id: 'kitchen'}}};
const names = c => $$(c, '.n').map(text), groups = c => $$(c, '.fl').map(text), head = c => text($(c, '.hdr .m'));
const tile = (c, name) => $$(c, '.ar').find(e => text(e.querySelector('.n')) === name);

const h = hassOf(S, REG); let c = card(TAG, {}, h);
ok(names(c).join('|') === 'Bedroom|Hall|Kitchen|Shed', 'every area that has entities, by floor; the attic has none', names(c));
ok(groups(c).join('|') === 'UpstairsØ 17.8°|DownstairsØ 21.2°|Other', 'floors with their average temperature, areas without a floor last', groups(c));
ok(text(tile(c, 'Bedroom').querySelector('.tp')) === '17.8°' && text(tile(c, 'Bedroom').querySelector('.hu')) === '55 %', "the area's own sensors");
ok(text(tile(c, 'Kitchen').querySelector('.hu')) === '48 %', 'without one: a humidity sensor found in the area');
ok(text(tile(c, 'Hall').querySelector('.tp')) === '' && text(tile(c, 'Hall').querySelector('.hu')) === '', 'nothing to measure: nothing shown');
ok(head(c) === '1 active · 2 lights on', 'header', head(c));
ok(tile(c, 'Kitchen').classList.contains('act') && !tile(c, 'Bedroom').classList.contains('act'), 'an area in use stands out');
c = card(TAG, {}, hassOf(S, {...REG, lang: 'de'}));
ok(head(c) === '1 aktiv · 2 Lichter an' && groups(c).join('|') === 'UpstairsØ 17,8°|DownstairsØ 21,2°|Sonstige' && text($(c, '.hdr .t')) === 'Bereiche', 'German texts and numbers', head(c));
c = card(TAG, {}, hassOf({...S, 'sensor.bed_t': ['unavailable'], 'sensor.bed_h': ['unknown']}, REG));
ok(text(tile(c, 'Bedroom').querySelector('.tp')) === '–' && text(tile(c, 'Bedroom').querySelector('.hu')) === '–' && groups(c)[0] === 'Upstairs', 'an unavailable sensor is a dash');
c = card(TAG, {}, hassOf({...S, 'sensor.bed_t': [68, '°F', 'temperature']}, REG));
ok(text(tile(c, 'Bedroom').querySelector('.tp')) === '68.0°' && groups(c)[0] === 'UpstairsØ 20.0°', "averages are in Home Assistant's unit", groups(c));

// choice and order
c = card(TAG, {areas_display: {order: ['kitchen'], hidden: ['shed']}, floors_display: {order: ['down']}, areas_options: {hall: {name: 'Entrance', temperature: 'sensor.bed_t'}}}, h);
ok(names(c).join('|') === 'Kitchen|Entrance|Bedroom' && text(tile(c, 'Entrance').querySelector('.tp')) === '17.8°', 'order, hidden areas, options of one area', names(c));
c = card(TAG, {floors_display: {hidden: ['up']}}, h);
ok(names(c).join('|') === 'Hall|Kitchen|Shed', 'a hidden floor');
c = card(TAG, {}, hassOf(S, {...REG, floors: {}}));
ok(groups(c).length === 0 && names(c).length === 4, 'a house without floors: no labels');
c = card(TAG, {}, hassOf({}));
ok(text($(c, '.none')).startsWith('No areas'), 'no areas: says what to do');

// one area with the given entities: its chips as [icon, count, title]
const chips = (list, config = {}, opt = {}) => {
  const states = Object.fromEntries(list.map(([id, ...s]) => [id, s])), ent = Object.fromEntries(list.map(([id]) => [id, {area_id: 'a', ...(opt.hidden === id ? {hidden: true} : {})}]));
  const x = card(TAG, config, hassOf({...states, 'switch.x': ['off']}, {areas: {a: {area_id: 'a', name: 'A'}}, entities: {...ent, 'switch.x': {area_id: 'a'}}}));
  chips.card = x;
  return $$(x, '.mk').map(e => [e.querySelector('ha-icon').getAttribute('icon').slice(4), text(e.querySelector('b')) ?? '', e.title].join(','));
};
const same = (got, want, name) => ok(JSON.stringify(got) === JSON.stringify(want), name, got);
const bs = (id, dc, state = 'on') => [`binary_sensor.${id}`, state, undefined, dc], cl = (id, state, a) => [`climate.${id}`, state, undefined, undefined, id, a];
same(chips([bs('w1', 'window'), bs('w2', 'window'), bs('d', 'door'), bs('l', 'moisture'), bs('m', 'motion'), bs('p', 'occupancy'), ['lock.x', 'unlocked'], ['media_player.x', 'playing'], bs('b', 'battery')]),
  ['water-alert,,Water detected', 'window-open-variant,2,Window open', 'door-open,,Door open', 'lock-open-variant,,Unlocked', 'motion-sensor,,Motion', 'account,,Occupied', 'play-circle,,Playing'], 'chips that find themselves, in a fixed order');
same(chips([bs('w1', 'window', 'off'), bs('d', 'door', 'unavailable'), ['lock.x', 'locked'], ['media_player.x', 'on'], ['light.x', 'off']]), [], 'nothing going on: no chips');
same(chips([['media_player.tv', 'on', undefined, 'tv']]), ['play-circle,,Playing'], 'a television counts when it is on');
same(chips([bs('w1', 'window')], {}, {hidden: 'binary_sensor.w1'}), [], 'entities hidden in Home Assistant are left out');
same(chips([bs('w1', 'window'), bs('w2', 'window')], {exclude: ['*.w1']}), ['window-open-variant,,Window open'], 'exclude for all chips');
same(chips([bs('front_contact', 'door'), bs('dishwasher_door', 'door')], {chips: [{type: 'doors', include: ['*_contact'], color: 'error', name: 'Open!'}]}), ['door-open,,Open!'], 'include and other settings of a single chip');
ok($(chips.card, '.mk').getAttribute('style').includes('--error-color'), 'a colour by name');
same(chips([bs('w', 'window'), bs('m', 'motion')], {chips: ['motion']}), ['motion-sensor,,Motion'], 'only the chosen chips');
same(chips([['fan.a', 'on', undefined, undefined, 'Fan A'], ['fan.b', 'on', undefined, undefined, 'Fan B'], ['sensor.co2', '1500', 'ppm', 'carbon_dioxide', 'CO2'], ['sensor.co3', 'unknown', 'ppm', 'carbon_dioxide']],
  {chips: [{domain: 'fan', icon: 'mdi:fan', active: true}, {domain: 'sensor', device_class: 'carbon_dioxide', above: 1200, icon: 'mdi:molecule-co2', color: 'warning', name: 'Air'}]}),
  ['fan,2,Fan A, Fan B', 'molecule-co2,,Air'], "chips of one's own");
ok(head(chips.card) === '1 active', 'they count as active when told so, and the header leaves out what has no chip', head(chips.card));
same(chips([['cover.a', 'open'], ['cover.b', 'unavailable']], {chips: [{domain: 'cover', state_not: 'closed', icon: 'mdi:window-shutter'}]}), ['window-shutter,,cover.a'], 'unavailable is not "not closed"');

// heating
same(chips([cl('a', 'heat', {temperature: 21, current_temperature: 19})]), ['radiator,21.0°,Heating'], 'heating without hvac_action, with its target');
same(chips([cl('a', 'heat', {temperature: 21, current_temperature: 20.9})]), [], 'just below the target is not heating');
same(chips([cl('a', 'heat', {temperature: 21, current_temperature: 19, hvac_action: 'idle'})]), [], 'hvac_action wins');
same(chips([cl('a', 'off', {temperature: 21, current_temperature: 9})]), [], 'off');
same(chips([cl('a', 'cool', {temperature: 23, current_temperature: 26})]), ['snowflake,23.0°,Cooling'], 'cooling');
ok(head(chips.card) === '0 active · 0 lights on · 1 cooling', 'header while cooling', head(chips.card));

// the lamps' chip: mean brightness and colour of the lamps that are on
const lamp = lamps => { const got = chips(lamps.map(([state, a], i) => [`light.l${i}`, state, undefined, undefined, 'L', a])); const s = $(chips.card, '.mk')?.getAttribute('style'); return s ? [s, got[0].split(',')[1]] : null; };
same(lamp([['off', {}]]), null, 'no lamp on: no chip');
same(lamp([['on', {}]]), ['--c:rgb(255, 204, 102);--p:100%', ''], 'a lamp without dimming and colour: full, warm yellow');
same(lamp([['on', {brightness: 102, rgb_color: [0, 0, 255]}], ['off', {brightness: 255}]]), ['--c:rgb(0, 0, 255);--p:40%', ''], 'lamps that are off do not count');
same(lamp([['on', {brightness: 51, rgb_color: [255, 0, 0]}], ['on', {brightness: 255, rgb_color: [0, 0, 255]}]]), ['--c:rgb(128, 0, 128);--p:60%', '2'], 'two lamps: mean brightness and colour, and the count');
same(lamp([['on', {brightness: 51}], ['on', {brightness: 255, entity_id: ['light.l0']}], ['on', {brightness: 255, is_hue_group: true}]]), ['--c:rgb(255, 204, 102);--p:20%', ''], 'a group is not counted on top of its lamps');
same(lamp([['on', {brightness: 1}]])[0], '--c:rgb(255, 204, 102);--p:1%', 'barely on: at least 1 %');

// actions
const acts = []; c = card(TAG, {tap_action: {action: 'navigate', navigation_path: '#{area}'}, areas_options: {hall: {tap_action: {action: 'none'}}, bed: {tap_action: {action: 'url', url_path: '/x'}}}, header_tap_action: {action: 'navigate', navigation_path: '/all'}}, h);
c.addEventListener('hass-action', e => acts.push(e.detail.config.tap_action));
$$(c, '.ar').forEach(e => e.click()); $(c, '.hdr .m').dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Enter', bubbles: true, composed: true}));
ok(acts.map(a => a.navigation_path || a.url_path).join() === '/x,#kitchen,#shed,/all', "a tap runs the area's action, {area} is its id, \"none\" does nothing; the header has its own", acts);
ok(head(c).endsWith('›') && !tile(c, 'Hall').hasAttribute('data-a'), 'only what does something looks like it');
c = card(TAG, {}, h); acts.length = 0; c.addEventListener('hass-action', e => acts.push(e.detail.config.tap_action)); tile(c, 'Hall').click();
ok(acts[0].navigation_path === '/config/areas/area/hall', "by default: the area's page");

// header inside a box
const box = document.createElement('div'); let detail; box.addEventListener('dash-header', e => { detail = e.detail; e.preventDefault(); });
document.body.append(box); c = document.createElement(TAG); c.setConfig({title: 'Rooms', header_tap_action: {action: 'navigate', navigation_path: '/all'}}); box.append(c); c.hass = h;
ok(!$(c, '.hdr') && detail.name === 'Rooms' && detail.items[0].text === '1 active · 2 lights on' && detail.items[0].tap_action.navigation_path === '/all', 'a box around the card gets the header', detail);

// redraws
c = card(TAG, {}, h); let draws = 0; const html = c._html; c._html = function () { draws++; return html.call(this); };
const more = (id, state) => ({...h, states: {...h.states, [id]: {...h.states[id], entity_id: id, state, attributes: h.states[id]?.attributes || {}}}});
c.hass = more('sensor.other', '1'); c.hass = more('switch.shed', 'on');
ok(draws === 0, 'a state that is not shown does not redraw');
const el = tile(c, 'Kitchen'); c.hass = more('light.k2', 'off');
ok(draws === 1 && tile(c, 'Kitchen') === el && head(c) === '1 active · 1 light on', 'a new state changes the text and keeps the elements');
c.hass = {...h, entities: {...entities, 'light.new': {area_id: 'attic'}}};
ok(names(c).includes('Attic'), 'a new entity brings its area at once');
at(NOW + 61e3); draws = 0; c.hass = {...h, entities: c._reg[0]};
ok(draws === 0, 'looking for the entities again does not redraw by itself');
c.hass = more('binary_sensor.hall', 'on'); ok(draws === 1 && tile(c, 'Hall').querySelector('.mk'), 'motion shows at once');

// colours, loaded later
c = card(TAG, {}, hassOf({...S, 'sensor.bed_h': [70, '%', 'humidity']}, REG));
ok(!tile(c, 'Bedroom').querySelector('.tp').hasAttribute('style'), 'without the graph card: plain numbers');
window.SparkGraphCard = {colorOf: (s, scale, dark) => () => `${scale}-${dark ? 'dark' : 'light'}`};
customElements.define('spark-graph-card', class extends window.HTMLElement {});
await sleep(20);
ok(tile(c, 'Bedroom').querySelector('.tp').getAttribute('style') === 'color:temperature-dark' && tile(c, 'Bedroom').querySelector('.hu').getAttribute('style') === 'color:humidity-dark', 'with it: its colours');
ok(!tile(c, 'Kitchen').querySelector('.hu').hasAttribute('style'), 'comfortable humidity stays quiet');

// text is never markup
c = card(TAG, {chips: [{domain: 'light', icon: 'mdi:x', color: 'red;"><img src=x>'}]}, hassOf(S, {...REG, areas: {...areas, kitchen: {...areas.kitchen, name: '<img src=x>'}}}));
ok(!$(c, 'img') && names(c).includes('<img src=x>'), 'names and colours are escaped');

const err = x => throws(() => card(TAG, x, h));
ok(/"chips"/.test(err({chips: 'x'})) && /chip 1.*"window"/.test(err({chips: ['window']})) && /domain/.test(err({chips: [{icon: 'mdi:x'}]})) && /columns/.test(err({columns: 0})) && /areas_display/.test(err({areas_display: []})) && /areas_options: a/.test(err({areas_options: {a: 'x'}})),
  'configuration errors name the option');
ok(customElements.get(TAG).getConfigForm().schema.length === 6 && card(TAG, {}, h).getCardSize() > 3, 'editor and size');
done('test-areas');
