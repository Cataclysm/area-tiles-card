// The visual editor: every option of the README, both languages, and nothing changes that you did not change
import {hassOf, ok, done} from './setup.mjs';
import {open, check, documented, same} from './editor-check.mjs';
const tag = 'area-tiles-card', type = `custom:${tag}`, hass = hassOf({'sensor.t': [20, '°C', 'temperature', 'T'], 'fan.f': ['on']}, {areas: {bed: {area_id: 'bed', name: 'Bedroom', floor_id: 'up'}, hall: {area_id: 'hall', name: 'Hall', floor_id: 'up'}}, floors: {up: {floor_id: 'up', name: 'Upstairs'}}});
const own = {domain: 'sensor', device_class: ['co2', 'voc'], state: 'a', state_not: 'b', above: 3, below: 9, icon: 'mdi:fan', color: 'warning', name: 'Fan', count: false, active: true, include: ['sensor.*_x'], exclude: ['sensor.t']};
const tap_action = {action: 'navigate', navigation_path: '#{area}', confirmation: {text: 'Sure?'}};
const names = await check(ok, [{tag, config: {type, title: 'Rooms', icon: 'mdi:home', columns: 3, chips: ['water', {type: 'windows', exclude: ['*_roof']}, own], areas_display: {order: ['hall'], hidden: ['bed']}, floors_display: {order: ['up'], hidden: []},
    areas_options: {bed: {name: 'B', temperature: 'sensor.t', humidity: 'sensor.t', tap_action}}, exclude: ['light.x', 'light.*_led'], tap_action, header_tap_action: {action: 'more-info'}}},
  {tag, config: {type, title: false, chips: []}}, {tag, config: {type}}], hass);
ok(!documented().some(n => !names.has(n)), 'the editor has every option of the README', documented().filter(n => !names.has(n)));

let e = await open(tag, {type}, hass);
const all = e.list('chips')[0].querySelector('.rows').children.length;
ok(all > 5 && e.out.length === 0, 'without chips the editor lists the built-in ones', all);
e.remove('chips', 0); ok(e.config.chips.length === all - 1 && e.config.chips.every(c => typeof c === 'string'), 'one of them removed: the others are named', e.config);
done('test-editor');
