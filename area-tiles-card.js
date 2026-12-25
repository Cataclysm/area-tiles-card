/*! Area Tiles Card | MIT License | https://github.com/Cataclysm/area-tiles-card */
// A card for Home Assistant dashboards: a small tile per area, grouped by floor, with temperature, humidity and mini chips for
// what is going on there: lights, heating, presence, open windows and doors ... The colours of the values come from
// custom:spark-graph-card (https://github.com/Cataclysm/spark-graph-card) when it is installed.
// One file, no build step.
(() => {
  const VERSION = '1.1.0';
  const TAG = 'area-tiles-card';
  const REPO = 'https://github.com/Cataclysm/area-tiles-card';

  // ---- texts: English and German built in, every other language uses English ---------------------------------
  const TEXT = {
    en: {
      title: 'Areas', offline: 'offline', other: 'Other', active: '{n} active', light1: '1 light on', lightN: '{n} lights on', heat1: '1 heating', heatN: '{n} heating',
      cool1: '1 cooling', coolN: '{n} cooling', none: 'No areas with entities found. Assign your devices to areas under Settings → Areas.',
      water: 'Water detected', windows: 'Window open', doors: 'Door open', locks: 'Unlocked', heating: 'Heating', cooling: 'Cooling', lights: 'Light',
      motion: 'Motion', presence: 'Occupied', media: 'Playing',
      cfgMap: '"{k}" must be a map', cfgList: '"{k}" must be a list', cfgChip: 'chip {i}: unknown type "{t}"; a chip of your own needs "domain" and "icon"',
      cfgColumns: '"columns" must be a whole number from 1 to 6',
    },
    de: {
      title: 'Bereiche', offline: 'offline', other: 'Sonstige', active: '{n} aktiv', light1: '1 Licht an', lightN: '{n} Lichter an', heat1: '1 heizt', heatN: '{n} heizen',
      cool1: '1 kühlt', coolN: '{n} kühlen', none: 'Keine Bereiche mit Entitäten gefunden. Geräte unter Einstellungen → Bereiche zuordnen.',
      water: 'Wasser erkannt', windows: 'Fenster offen', doors: 'Tür offen', locks: 'Nicht abgeschlossen', heating: 'Heizt', cooling: 'Kühlt', lights: 'Licht',
      motion: 'Bewegung', presence: 'Anwesend', media: 'Wiedergabe',
      cfgMap: '„{k}“ muss ein Objekt sein', cfgList: '„{k}“ muss eine Liste sein', cfgChip: 'Chip {i}: unbekannter Typ „{t}“; ein eigener Chip braucht „domain“ und „icon“',
      cfgColumns: '„columns“ muss eine ganze Zahl von 1 bis 6 sein',
    },
  };
  const baseLang = l => String(l || 'en').toLowerCase().split(/[-_]/)[0];
  const tr = (lang, key, vars = {}) => (TEXT[baseLang(lang)] || TEXT.en)[key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  // config errors appear before hass is known: use the page's language
  const uiLang = () => (typeof document !== 'undefined' && document.querySelector('home-assistant')?.hass?.locale?.language)
    || (typeof navigator !== 'undefined' && navigator.language) || 'en';
  const langOf = h => h?.locale?.language || h?.language || 'en';
  const fail = (key, vars) => { throw new Error(`${TAG}: ${tr(uiLang(), key, vars)}`); };

  // ---- helpers -----------------------------------------------------------------------------------------------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const str = v => (typeof v === 'string' && v.trim()) || null;
  const list = v => (v == null ? [] : [].concat(v).map(String));
  const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const toNum = v => { const n = v === null || v === undefined || v === '' ? NaN : Number(v); return isFinite(n) ? n : null; };
  const gone = s => !s || s.state === 'unavailable' || s.state === 'unknown';
  // entity ids; * stands for any text, /.../ is a regular expression
  const matcher = l => { const R = list(l).map(p => (/^\/.+\/$/.test(p) ? new RegExp(p.slice(1, -1)) : new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`)));
    return id => R.some(r => r.test(id)); };

  // numbers follow the number format of the Home Assistant profile. Formatters are kept: building one is slow
  const NF = new Map();
  function fmtNum(h, x, dec) {
    const lang = langOf(h), nf = h?.locale?.number_format || 'language', key = `${lang}|${nf}|${dec}`;
    let F = NF.get(key);
    if (!F) {
      const loc = {comma_decimal: ['en-US', 'en'], decimal_comma: ['de', 'es', 'it'], space_comma: ['fr', 'sv', 'cs'], quote_decimal: ['de-CH'], system: undefined}[nf];
      const o = {minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: nf !== 'none'};
      try { F = new Intl.NumberFormat(nf === 'none' ? 'en-US' : nf === 'system' ? undefined : loc || lang, o); } catch (e) { F = new Intl.NumberFormat('en', o); }
      NF.set(key, F);
    }
    return F.format(x);
  }

  // bring the DOM below `a` in line with `b`, touching only what differs
  function morph(a, b) {
    const A = [...a.childNodes], B = [...b.childNodes];
    B.forEach((n, i) => {
      const o = A[i];
      if (!o) { a.appendChild(n); return; }
      if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) { a.replaceChild(n, o); return; }
      if (o.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
      for (const {name} of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const {name, value} of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      morph(o, n);
    });
    for (const o of A.slice(B.length)) o.remove();
  }

  // ---- the mini chips ----------------------------------------------------------------------------------------
  // is a climate entity heating or cooling? Many radiator thermostats have no `hvac_action`; for those, further than this from
  // the target means yes (the same rule as in custom:climate-rooms-card)
  const GAP = .2;
  function activity(s) {
    if (gone(s) || s.state === 'off') return null;
    const a = s.attributes, cur = toNum(a.current_temperature), low = toNum(a.target_temp_low ?? a.temperature), high = toNum(a.target_temp_high ?? a.temperature);
    if (a.hvac_action) return ['heating', 'preheating', 'defrosting'].includes(a.hvac_action) ? {kind: 'heat', goal: low} : a.hvac_action === 'cooling' ? {kind: 'cool', goal: high} : null;
    if (cur === null) return null;
    if (['heat', 'auto', 'heat_cool'].includes(s.state) && low !== null && cur < low - GAP) return {kind: 'heat', goal: low};
    if (['cool', 'heat_cool'].includes(s.state) && high !== null && cur > high + GAP) return {kind: 'cool', goal: high};
    return null;
  }
  const isOn = s => s.state === 'on';
  const climate = kind => ({domain: ['climate'], on: s => activity(s)?.kind === kind, label: (on, h) => { const g = on.map(s => activity(s).goal).filter(x => x !== null); return g.length ? `${fmtNum(h, Math.max(...g), 1)}°` : ''; }});
  // domain, device_class: which entities of the area; on: does the chip show; active: the area counts as in use
  const TYPES = {
    water: {domain: ['binary_sensor'], device_class: ['moisture'], on: isOn, icon: 'mdi:water-alert', color: 'error', count: false},
    windows: {domain: ['binary_sensor'], device_class: ['window'], on: isOn, icon: 'mdi:window-open-variant', color: 'warning'},
    doors: {domain: ['binary_sensor'], device_class: ['door', 'opening', 'garage_door'], on: isOn, icon: 'mdi:door-open', color: 'warning'},
    locks: {domain: ['lock'], on: s => ['unlocked', 'unlocking', 'open', 'opening', 'jammed'].includes(s.state), icon: 'mdi:lock-open-variant', color: 'warning'},
    heating: {...climate('heat'), icon: 'mdi:radiator', color: 'var(--area-tiles-heat-color, var(--state-climate-heat-color, #ff8100))'},
    cooling: {...climate('cool'), icon: 'mdi:snowflake', color: 'var(--area-tiles-cool-color, var(--state-climate-cool-color, #2b9af9))'},
    // a light group would count its lamps twice
    lights: {domain: ['light'], on: s => isOn(s) && !Array.isArray(s.attributes.entity_id) && !s.attributes.is_hue_group, icon: 'mdi:lightbulb', active: true},
    motion: {domain: ['binary_sensor'], device_class: ['motion'], on: isOn, icon: 'mdi:motion-sensor', color: 'var(--area-tiles-presence-color, var(--info-color, #039be5))', active: true, count: false},
    presence: {domain: ['binary_sensor'], device_class: ['occupancy', 'presence'], on: isOn, icon: 'mdi:account', color: 'var(--area-tiles-presence-color, var(--info-color, #039be5))', active: true, count: false},
    media: {domain: ['media_player'], on: s => s.state === 'playing' || (s.state === 'on' && s.attributes.device_class === 'tv'), icon: 'mdi:play-circle',
      color: 'var(--area-tiles-media-color, var(--state-media_player-active-color, #03a9f4))', active: true, count: false},
  };
  const COLORS = {error: 'var(--error-color, #db4437)', warning: 'var(--warning-color, #ffa600)', info: 'var(--info-color, #039be5)', success: 'var(--success-color, #43a047)'};
  // the condition of a chip of one's own
  function condition(c) {
    const above = toNum(c.above), below = toNum(c.below), yes = c.state == null ? null : list(c.state), no = c.state_not == null ? null : list(c.state_not);
    if (above !== null || below !== null) return s => { const v = toNum(s.state); return v !== null && (above === null || v > above) && (below === null || v < below); };
    if (no) return s => !gone(s) && !no.includes(s.state);
    return s => (yes || ['on']).includes(s.state);
  }
  function chipOf(x, i) {
    const c = typeof x === 'string' ? {type: x} : isMap(x) ? x : {}, T = c.type != null && Object.hasOwn(TYPES, c.type) ? TYPES[c.type] : null;
    if (!T && (c.type != null || !c.domain || !str(c.icon))) fail('cfgChip', {i: i + 1, t: c.type ?? ''});
    const color = str(c.color)?.replace(/[;{}]/g, '');
    return {type: T ? c.type : null, name: str(c.name), icon: str(c.icon) || T.icon, color: COLORS[color] || EditorKit.color(color) || COLORS[T?.color] || T?.color || (T ? null : COLORS.info),
      domain: T ? T.domain : list(c.domain), device_class: T ? T.device_class : c.device_class == null ? null : list(c.device_class), on: T ? T.on : condition(c), label: T?.label,
      active: c.active != null ? !!c.active : !!T?.active, count: c.count != null ? !!c.count : T?.count !== false,
      include: c.include == null ? null : matcher(c.include), exclude: matcher(c.exclude)};
  }

  // ==== visual editor: the kit ================================================================================
  // The same text in all cards of https://github.com/Cataclysm; change it in one, copy it to all.
  // It draws an option editor from a list of parts, with Home Assistant's own elements (ha-form and its selectors, ha-expansion-panel,
  // the card editors). A part is a field, {grid: fields}, {panel, icon, parts}, {list, …}, {object, parts}, {cards}, {badges} or {visibility}.
  const EditorKit = (() => {
    const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const blank = v => v == null || v === '' || (Array.isArray(v) ? !v.length : isMap(v) && !Object.values(v).some(x => x !== undefined));
    const node = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
    const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

    // ---- fields: an option, the form fields that edit it (`form`), and the way from one to the other (`read`, `write`)
    const field = (key, selector, o = {}) => ({key, keep: o.keep, form: () => [{name: key, selector, ...o}], read: v => ({[key]: v}), write: f => f[key]});
    const F = {
      field,
      text: (key, o) => field(key, {text: {}}, o),
      texts: (key, o) => F.list(field(key, {text: {multiple: true}}, o)),
      icon: (key = 'icon', o) => field(key, {icon: {}}, o),
      bool: (key, on = false, o) => field(key, {boolean: {}}, {default: on, ...o}),
      number: (key, min, max, o = {}) => field(key, {number: {min, max, mode: 'box', step: o.step ?? 1, ...(o.unit ? {unit_of_measurement: o.unit} : {})}}, o),
      entity: (key, filter, o = {}) => field(key, {entity: {...(filter ? {filter} : {}), ...(o.multiple ? {multiple: true, reorder: true} : {})}}, o),
      entities: (key, filter, o) => F.list(F.entity(key, filter, {multiple: true, ...o})),
      color: (key = 'color', o = {}) => field(key, {ui_color: {...(o.extra ? {extra_options: o.extra} : {})}}, o),
      select: (key, options, o = {}) => field(key, {select: {mode: 'dropdown', options, ...(o.multiple ? {multiple: true} : {}), ...(o.custom ? {custom_value: true} : {})}}, o),
      // states of the entity in the same form
      states: (key, o) => F.list(field(key, {state: {multiple: true}}, {context: {filter_entity: 'entity', filter_attribute: 'attribute'}, ...o})),
      // one switch for one value of an option
      only: (key, value, label = key) => ({key, form: () => [{name: key, label, selector: {boolean: {}}}], read: v => ({[key]: v === value}), write: x => (x[key] ? value : undefined)}),
      action: (key = 'tap_action', o = {}) => field(key, {ui_action: o.preset ? {default_action: o.preset} : {}}, o),
      // an entity that goes under one of several keys, by its domain: {entity: 'sensor', calendar: 'calendar'}
      source: (label, keys, o = {}) => ({key: null, form: () => [{name: 'source', label, selector: {entity: {filter: Object.values(keys).map(domain => ({domain}))}}, ...o}], read: (_, all) => ({source: Object.keys(keys).map(k => all[k]).find(Boolean)}),
        apply: (x, all) => { const k = Object.keys(keys).find(k => x.source?.startsWith(`${keys[k]}.`)); return {...(k ? {[k]: x.source} : {}), ...without(all, ...Object.keys(keys))}; }}),
      // the header options most cards share: `title: false` hides title and icon
      head: (c, ...more) => ({panel: 'header', icon: 'mdi:page-layout-header', parts: [F.off(F.text('title'), 'show_title'), ...(c.title === false ? [] : [F.icon()]), ...more]}),
      // the question before an action runs; Home Assistant's action selector has no field for it
      confirm: (key = 'tap_action') => { const id = `${key}?`; return {key, form: v => (isMap(v) && v.action && v.action !== 'none' ? [{name: id, label: 'confirm', helper: 'h_confirm', selector: {text: {}}}] : []),
        read: v => ({[id]: isMap(v?.confirmation) ? v.confirmation.text : undefined}), write: (x, old) => (x[id] ? {...old, confirmation: {...(isMap(old.confirmation) ? old.confirmation : {}), text: x[id]}} : without(old, 'confirmation'))}; },
      // an option that takes one value or a list
      list: f => ({...f, read: v => f.read(v == null ? undefined : [].concat(v)), write: (x, old) => { const v = f.write(x, old); return Array.isArray(v) && v.length === 1 && typeof old === 'string' ? v[0] : v; }}),
      // two numbers, [low, high]; the second one follows while only one is given
      pair: (key, labels, o = {}) => { const [a, b] = [0, 1].map(i => `${key}${i}`); return {key, form: () => [{grid: [a, b].map((name, i) => ({name, label: labels[i], selector: {number: {mode: 'box', step: 'any', ...o}}}))}],
        read: v => ({[a]: v?.[0], [b]: v?.[1]}), write: x => (x[a] == null && x[b] == null ? undefined : [x[a] ?? x[b], x[b] ?? x[a]])}; },
      // an option that `false` (or another value) turns off: a switch in front of it
      off: (f, label, none = false) => { const on = `${f.key}?`; return {...f,
        form: v => [{name: on, label, selector: {boolean: {}}}, ...(v === none ? [] : f.form(v))], read: v => ({...f.read(v === none ? undefined : v), [on]: v !== none}), write: (x, old) => (x[on] ? f.write(x, old) : {exact: none})}; },
      // true or false, where true is "as if not set"
      flag: (key, label) => ({key, form: () => [{name: key, label: label || key, selector: {boolean: {}}}], read: v => ({[key]: v !== false}), write: x => (x[key] ? undefined : false)}),
      // a number or an entity: two fields, the one filled last counts
      either: (key, number, filter) => { const id = `${key}@`; return {key,
        form: () => [{grid: [{name: key, selector: {number: {min: 0, mode: 'box', step: 'any', ...number}}}, {name: id, label: `${key}_entity`, selector: {entity: filter ? {filter} : {}}}]}],
        read: v => (typeof v === 'string' && isNaN(v) ? {[id]: v} : {[key]: v == null ? undefined : +v}), write: (x, old) => (x[id] && (x[key] == null || typeof old !== 'string') ? x[id] : x[key])}; },
      // entity ids and patterns (`sensor.*_battery`, `/…/`): a picker and a list of texts
      patterns: (key, filter, helper = 'h_patterns') => { const more = `${key}*`, id = /^[a-z_]+\.[a-z0-9_]+$/; return {key,
        form: () => [{name: key, selector: {entity: {multiple: true, ...(filter ? {filter} : {})}}}, {name: more, label: `${key}_patterns`, helper, selector: {text: {multiple: true}}}],
        read: v => { const L = [].concat(v ?? []).map(String); return {[key]: L.filter(x => id.test(x)), [more]: L.filter(x => !id.test(x))}; }, write: x => [...(x[key] || []), ...(x[more] || []).filter(Boolean)]}; },
      // what no other field covers, as YAML
      rest: (label, ...known) => ({key: null, form: () => [{name: '*', label, selector: {object: {}}}], read: (_, all) => ({'*': without(all, ...known)}),
        apply: (x, all) => ({...Object.fromEntries(Object.entries(all).filter(([k]) => known.includes(k))), ...(isMap(x['*']) ? x['*'] : {})})}),
    };
    const flat = fields => fields.flatMap(f => f.grid || [f]);

    // ---- views: each has an element, update(part, value, set), and passes on Home Assistant's state
    const VIEWS = {
      fields(ed) {
        let fields, value, data, set;
        const el = node('ha-form', {computeLabel: s => s.label ?? '', computeHelper: s => s.helper});
        const labelled = s => (s.grid ? {type: 'grid', name: '', schema: s.grid.map(labelled)} : {...s, label: ed.t(s.label || s.name), helper: s.helper ? ed.t(s.helper) : ed.has(`h_${s.label || s.name}`) ? ed.t(`h_${s.label || s.name}`) : undefined});
        const names = f => f.form(value[f.key]).flatMap(s => s.grid || [s]).map(s => s.name);
        el.addEventListener('value-changed', ev => {
          ev.stopPropagation();
          const now = ev.detail.value; let out = {...value};
          for (const f of flat(fields)) {
            if (names(f).every(n => same(now[n], data[n]))) continue;
            if (f.apply) { out = f.apply(now, out); continue; }
            const v = f.write(now, value[f.key]), s = f.form(value[f.key])[0];
            // a switch or choice back at its default needs no line in the configuration
            if (isMap(v) && 'exact' in v) out[f.key] = v.exact;
            else if ((blank(v) && !f.keep) || (typeof v !== 'number' && v === s.default)) delete out[f.key]; else out[f.key] = v;
          }
          set(out);
        });
        return {el, hass: h => { el.hass = h; }, update(part, v, s) {
          fields = part.fields; value = v; set = s;
          data = Object.assign({}, ...flat(fields).map(f => f.read(v[f.key], v)));
          el.schema = fields.flatMap(f => (f.grid ? [{type: 'grid', name: '', schema: f.grid.flatMap(g => g.form(v[g.key])).map(labelled)}] : f.form(v[f.key]).map(labelled)));
          el.data = data; el.hass = ed.hass;
        }};
      },
      // a panel to unfold; what is in it is made when it opens
      panel(ed) {
        const box = node('div', {className: 'in'}), icon = node('ha-icon', {slot: 'leading-icon'}), el = node('ha-expansion-panel', {outlined: true}, icon, box);
        let inner, args;
        const fill = () => { inner ||= group(ed, box); inner.update(...args); };
        el.addEventListener('expanded-will-change', ev => { if (ev.target === el && ev.detail.expanded) fill(); });
        return {el, icon, hass: h => inner?.hass(h), update(part, value, set) {
          el.header = part.title ?? ed.t(part.panel); el.secondary = part.secondary || ''; icon.icon = part.icon; icon.hidden = !part.icon;
          args = [part.parts, value, set];
          if (part.open && !inner) { el.expanded = true; fill(); } else if (inner) fill();
        }};
      },
      // an option that holds options of its own
      object(ed) { const el = node('div', {className: 'in'}), inner = group(ed, el);
        return {el, hass: inner.hass, update(part, value, set) { inner.update(part.parts, isMap(value[part.object]) ? value[part.object] : {}, v => set(blank(v) ? without(value, part.object) : {...value, [part.object]: v})); }}; },
      // a list of entries, each a panel; also for maps ({id: options}), where `id` names the field with the key.
      // A new entry that is not complete yet (`need`) stays here and out of the configuration; `found`: incomplete ones that were in it already stay
      list(ed) {
        const label = node('div', {className: 'label'}), help = node('div', {className: 'help'}), rows = node('div', {className: 'rows'}), adder = node('div');
        const sort = node('ha-sortable', {handleSelector: '.handle', draggableSelector: '.row'}, rows), el = node('div', {className: 'list'}, label, help, sort, adder);
        let part, value, set, items = null, sent, panels = [], open = -1, add, found = new WeakSet();
        const wide = x => (isMap(x) ? x : {[part.main]: x}), narrow = x => (part.main && !part.id && isMap(x) && Object.keys(x).length === 1 && x[part.main] !== undefined ? x[part.main] : x);
        const load = v => (v == null ? (part.preset?.() ?? []) : part.id ? Object.entries(v).map(([k, o]) => ({[part.id]: k, ...(part.scalar ? {[part.scalar]: o} : o)})) : [].concat(v)).map(wide);
        const save = () => { const done = items.filter(x => !part.need || part.need(x) || found.has(x));
          return !part.id ? done.map(narrow) : Object.fromEntries(done.filter(x => !blank(x[part.id])).map(x => [x[part.id], part.scalar ? x[part.scalar] : without(x, part.id)])); };
        const commit = () => { const all = save(), old = value[part.list], single = !part.id && all.length === 1 && old != null && !Array.isArray(old), v = blank(all) && !part.keep ? undefined : single ? all[0] : all; sent = JSON.stringify(v); draw();
          if (!same(v, value[part.list])) set(v === undefined ? without(value, part.list) : {...value, [part.list]: v}); };
        const insert = x => { items = [...items, x]; open = items.length - 1; panels.forEach(p => { p.el.expanded = false; }); commit(); };
        sort.addEventListener('item-moved', ev => { ev.stopPropagation(); const {oldIndex, newIndex} = ev.detail, L = [...items]; L.splice(newIndex, 0, ...L.splice(oldIndex, 1)); items = L; reset(); commit(); });
        const reset = () => { panels = []; rows.replaceChildren(); open = -1; };
        function draw() {
          while (panels.length > items.length) panels.pop().row.remove();
          items.forEach((x, i) => {
            let p = panels[i];
            if (!p) {
              p = VIEWS.panel(ed);
              const drop = node('ha-icon-button', {slot: 'icons', label: ed.t('remove')}, node('ha-icon', {icon: 'mdi:delete'}));
              drop.addEventListener('click', ev => { ev.stopPropagation(); items = items.filter((_, k) => k !== i); reset(); commit(); });
              p.el.prepend(node('ha-icon', {slot: 'leading-icon', className: 'handle', icon: 'mdi:drag', title: ed.t('move')})); p.el.append(drop);
              p.row = node('div', {className: 'row'}, p.el);
              panels.push(p); rows.append(p.row);
            }
            p.update({title: part.title(x, ed.hass) || ed.t('new_entry'), secondary: part.secondary?.(x, ed.hass), icon: part.icon?.(x, ed.hass), parts: part.parts, open: i === open}, x, v => { if (found.has(x) && !part.need(v)) found.add(v); items = items.map((y, k) => (k === i ? v : y)); commit(); });
          });
          sort.disabled = items.length < 2 || !!part.id;
          rows.classList.toggle('fixed', sort.disabled);
        }
        return {el, hass: h => { for (const p of panels) p.hass(h); add?.hass(h); }, update(p, v, s) {
          part = p; value = v; set = s;
          label.textContent = ed.t(p.label || p.list); help.textContent = p.help ? ed.t(p.help) : ''; help.hidden = !p.help;
          const now = JSON.stringify(v[p.list]);
          if (!items || now !== sent || (now === undefined && p.preset && !items.length)) { const L = load(v[p.list]); if (items?.length !== L.length) reset(); items = L; sent = now; for (const x of L) if (part.need && !part.need(x)) found.add(x); }
          draw();
          if (p.types) { add ||= VIEWS.fields(ed); if (!add.el.isConnected) adder.replaceChildren(add.el); const pick = () => add.update({fields: [F.select('add', part.types, {label: part.add || 'add'})]}, {}, x => { if (x.add) { insert(part.make(x.add)); pick(); } }); pick(); }
          else if (!adder.firstChild) { const b = node('ha-button', {appearance: 'filled', size: 's'}, node('ha-icon', {slot: 'start', icon: 'mdi:plus'}), ed.t(p.add || 'add')); b.addEventListener('click', () => insert(part.make?.() ?? {})); adder.append(b); }
        }};
      },
      // cards in this card: Home Assistant's editor of the vertical stack. `single`: one card, which becomes a row when a second is added
      cards(ed) {
        const label = node('div', {className: 'label'}), el = node('div', {className: 'list'}, label);
        let part, value, set, stack;
        const cards = () => { const c = value[part.cards]; return part.single ? (c ? [c] : []) : c || []; };
        const feed = () => { if (!stack) return; stack.hass = ed.hass; stack.lovelace = ed.lovelace; if (!same(cards(), stack._shown)) { stack._shown = cards(); if (stack._selectedCard >= cards().length) stack._selectedCard = 0; stack.setConfig({type: 'vertical-stack', cards: cards()}); } };
        haEditor('vertical-stack', {cards: []}).then(e => { if (!e) return;
          stack = e; stack._schema = [];                           // without the stack's own title
          stack.addEventListener('config-changed', ev => { ev.stopPropagation(); const L = ev.detail.config.cards || [];
            if (same(L, cards())) return;
            stack._shown = part.single && L.length > 1 ? null : L;
            const v = !part.single ? L : L.length > 1 ? {type: 'horizontal-stack', cards: L} : L[0];
            set(v === undefined ? without(value, part.cards) : {...value, [part.cards]: v}); });
          el.append(stack); feed(); });
        return {el, hass: () => feed(), update(p, v, s) { part = p; value = v; set = s; label.textContent = ed.t(p.label || p.cards); feed(); }};
      },
      // the badges of Home Assistant's heading card
      badges(ed) {
        const label = node('div', {className: 'label'}), list = node('hui-heading-badges-editor'), el = node('div', {className: 'list'}, label, list);
        let part, value, set;
        const put = L => set(L.length ? {...value, [part.badges]: L} : without(value, part.badges));
        list.addEventListener('heading-badges-changed', ev => { ev.stopPropagation(); put(ev.detail.badges); });
        list.addEventListener('edit-heading-badge', ev => { ev.stopPropagation(); const i = ev.detail.index;
          el.dispatchEvent(new CustomEvent('edit-sub-element', {bubbles: true, composed: true, detail: {type: 'heading-badge', config: value[part.badges][i], saveConfig: c => put(value[part.badges].map((b, k) => (k === i ? c : b)))}})); });
        return {el, hass: h => { list.hass = h; }, update(p, v, s) { part = p; value = v; set = s; label.textContent = ed.t(p.label || p.badges); list.hass = ed.hass; if (!same(list.badges, v[p.badges] || [])) list.badges = v[p.badges] || []; }};
      },
      // conditions, as on any card
      visibility(ed) {
        const v = node('hui-card-visibility-editor'), el = node('div', {}, v);
        let set;
        v.addEventListener('value-changed', ev => { ev.stopPropagation(); set(ev.detail.value); });
        return {el, hass: h => { v.hass = h; }, update(p, x, s) { set = s; v.hass = ed.hass; v.config = x; }};
      },
    };
    const kindOf = p => ['panel', 'object', 'list', 'cards', 'badges', 'visibility'].find(k => p[k] !== undefined) || 'fields';
    // several parts below each other; fields that follow each other share a form
    function group(ed, box) {
      let views = [];
      return {hass: h => { for (const v of views) v.hass(h); }, update(parts, value, set) {
        const runs = [];
        for (const p of (typeof parts === 'function' ? parts(value) : parts).filter(Boolean)) {
          const kind = kindOf(p), last = runs[runs.length - 1];
          if (kind !== 'fields') runs.push({kind, id: `${kind}:${p[kind]}`, part: p}); else if (last?.kind === 'fields') last.part.fields.push(p); else runs.push({kind, id: 'fields', part: {fields: [p]}});
        }
        views = runs.map((r, i) => (views[i]?.id === r.id ? views[i] : Object.assign(VIEWS[r.kind](ed), {id: r.id})));
        runs.forEach((r, i) => { if (r.kind !== 'fields' && r.kind !== 'panel') views[i].el.dataset.option = r.kind === 'visibility' ? r.kind : r.part[r.kind]; });
        views.forEach((v, i) => { if (box.children[i] !== v.el) box.insertBefore(v.el, box.children[i] || null); });
        while (box.children.length > views.length) box.lastElementChild.remove();
        views.forEach((v, i) => v.update(runs[i].part, value, set));
      }};
    }

    // Home Assistant loads its editors when they are needed: ask a card of its own for its editor
    async function haEditor(type, config) {
      try { const h = await window.loadCardHelpers(); h.createCardElement({type, ...config}); await customElements.whenDefined(`hui-${type}-card`);
        return await customElements.get(`hui-${type}-card`).getConfigElement(); } catch (e) { return null; }
    }
    let ready, loaded = false;
    const load = () => (ready ||= haEditor('heading', {heading: ''}).then(() => { loaded = true; }));

    const TEXT = {
      en: {add: 'Add', remove: 'Remove', move: 'Move', new_entry: 'New entry', name: 'Name', title: 'Title', icon: 'Icon', color: 'Colour', entity: 'Entity', entities: 'Entities', tap_action: 'Tap action', confirm: 'Ask first', h_confirm: 'The question shown before the action runs.', show_title: 'Show title', header: 'Header',
        h_patterns: '* stands for any text, /…/ is a regular expression.', h_wildcards: '* stands for any text.'},
      de: {add: 'Hinzufügen', remove: 'Entfernen', move: 'Verschieben', new_entry: 'Neuer Eintrag', name: 'Name', title: 'Titel', icon: 'Symbol', color: 'Farbe', entity: 'Entität', entities: 'Entitäten', tap_action: 'Aktion beim Tippen', confirm: 'Nachfrage', h_confirm: 'Diese Frage erscheint, bevor die Aktion ausgeführt wird.', show_title: 'Titel anzeigen', header: 'Kopf',
        h_patterns: '* steht für beliebigen Text, /…/ ist ein regulärer Ausdruck.', h_wildcards: '* steht für beliebigen Text.'},
    };
    const CSS = `:host, .in, .list { display:flex; flex-direction:column; } :host, .in { gap:24px; } .in { padding:12px 0; } .list { gap:8px; }
.label { font-size:14px; font-weight:500; color:var(--primary-text-color); } .help { font-size:12px; color:var(--secondary-text-color); } [hidden] { display:none !important; }
.rows { display:flex; flex-direction:column; gap:8px; } .handle { cursor:grab; color:var(--secondary-text-color); } .fixed .handle { display:none; } ha-icon[slot=leading-icon] { margin-inline-end:8px; color:var(--secondary-text-color); }
ha-expansion-panel { --expansion-panel-summary-padding:0 8px; --expansion-panel-content-padding:0 12px; } ha-icon-button { color:var(--secondary-text-color); } ha-icon-button ha-icon { display:flex; }`;

    // defines the editor element of a card. parts(config, t, hass) lists what it shows; texts: {en: {…}, de: {…}}
    function define(tag, parts, texts) {
      class CardEditor extends HTMLElement {
        static texts = {en: {...TEXT.en, ...texts.en}, de: {...TEXT.de, ...texts.de}};
        constructor() { super(); this.attachShadow({mode: 'open'}).append(node('style', {textContent: CSS})); this._box = this.shadowRoot; }
        has(k) { return k in texts.en || k in TEXT.en; }
        t(k) { const l = String(this._hass?.locale?.language || this._hass?.language || 'en').toLowerCase().split(/[-_]/)[0]; return texts[l]?.[k] ?? TEXT[l]?.[k] ?? texts.en[k] ?? TEXT.en[k] ?? k; }
        setConfig(c) { this._config = c; this._draw(); }
        set hass(h) { const first = !this._hass; this._hass = h; if (first) this._draw(); else this._group?.hass(h); }
        get hass() { return this._hass; }
        set lovelace(l) { this._lovelace = l; this._group?.hass(this._hass); }
        get lovelace() { return this._lovelace; }
        _draw() {
          if (!loaded) { load().then(() => this._draw()); return; }
          if (!this._config || !this._hass) return;
          if (!this._group) { const box = node('div', {className: 'in'}); box.style.padding = 0; this._box.append(box); this._group = group(this, box); }
          this._group.update(parts(this._config, k => this.t(k), this._hass), this._config, c => {
            this._config = c;
            this.dispatchEvent(new CustomEvent('config-changed', {bubbles: true, composed: true, detail: {config: c}}));
            this._draw();
          });
        }
      }
      if (!customElements.get(tag)) customElements.define(tag, CardEditor);
      return () => document.createElement(tag);
    }
    // a colour as Home Assistant's colour picker writes it ("deep-purple") or any CSS colour
    const NAMED = /^(primary|accent|red|pink|(deep-)?purple|indigo|(light-)?blue|cyan|teal|(light-)?green|lime|yellow|amber|(deep-)?orange|brown|(light-|dark-|blue-)?grey|black|white)$/;
    const color = c => (NAMED.test(c) ? `var(--${c}-color, ${c})` : c);
    return {F, define, color};
  })();
  const editor = (() => {
    const {F, define} = EditorKit;
    const parts = (c, t, h) => {
      const colors = o => F.color('color', {extra: ['error', 'warning', 'info', 'success'].map(value => ({value, label: t(`c_${value}`), display_color: COLORS[value]})), ...o});
      const uniq = L => [...new Set(L.filter(Boolean))].sort(), domains = uniq(Object.keys(h.states).map(id => id.split('.')[0]));
      const chip = x => {
        const T = TYPES[x.type], filter = [].concat((T ? T.domain : x.domain) || []).map(domain => ({domain}));
        const classes = uniq(Object.entries(h.states).filter(([id]) => [].concat(x.domain || []).includes(id.split('.')[0])).map(([, s]) => s.attributes?.device_class));
        const only = f => F.patterns(f, filter.length ? filter : undefined);
        return [...(T ? [] : [F.list(F.select('domain', domains, {multiple: true, custom: true, required: true})), F.list(F.select('device_class', classes, {multiple: true, custom: true})),
          {panel: 'when', icon: 'mdi:filter-outline', parts: [F.texts('state', {helper: 'h_state'}), F.texts('state_not'), {grid: [F.number('above', undefined, undefined, {step: 'any'}), F.number('below', undefined, undefined, {step: 'any'})]}]}]),
          {grid: [F.icon('icon', {required: !T}), colors()]}, F.text('name', {helper: 'h_chip_name'}), F.bool('count', T?.count !== false), F.bool('active', !!T?.active), {panel: 'which', icon: 'mdi:format-list-checks', parts: [only('include'), only('exclude')]}];
      };
      const floors = Object.values(h.floors || {}).map(f => ({value: f.floor_id, label: f.name}));
      return [F.number('columns', 1, 6, {default: 2}),
        {panel: 'areas_panel', icon: 'mdi:floor-plan', parts: [F.field('areas_display', {areas_display: {}}), ...(floors.length || c.floors_display ? [{object: 'floors_display', parts: ['order', 'hidden'].map(k => ({...F.select(k, floors, {multiple: true, label: `floors_${k}`}),
            form: () => [{name: k, label: `floors_${k}`, helper: k === 'order' ? 'h_floors_order' : undefined, selector: {select: {mode: 'dropdown', multiple: true, reorder: k === 'order', options: floors}}}]}))}] : []),
          {list: 'areas_options', id: 'area', help: 'h_areas_options', add: 'add_area', make: () => ({}), need: x => x.area, title: x => x.name || h.areas?.[x.area]?.name || x.area, icon: x => h.areas?.[x.area]?.icon || 'mdi:texture-box',
            parts: [F.field('area', {area: {}}), F.text('name'), F.entity('temperature', {domain: 'sensor', device_class: 'temperature'}), F.entity('humidity', {domain: 'sensor', device_class: 'humidity'}), F.action(), F.confirm()]}]},
        {panel: 'chips_panel', icon: 'mdi:label-multiple', parts: [{list: 'chips', main: 'type', add: 'add_chip', preset: () => Object.keys(TYPES), types: [...Object.keys(TYPES).map(value => ({value, label: t(`t_${value}`)})), {value: '*', label: t('t_own')}],
          make: type => (type === '*' ? {domain: undefined} : {type}), need: x => x.type || ([].concat(x.domain ?? []).length && x.icon), title: x => x.name || (x.type ? t(`t_${x.type}`) : [].concat(x.device_class ?? x.domain ?? []).join(', ')), icon: x => x.icon || TYPES[x.type]?.icon || 'mdi:shape', parts: chip},
          F.patterns('exclude')]},
        {panel: 'behaviour', icon: 'mdi:gesture-tap', parts: [F.action(), F.confirm(), F.action('header_tap_action'), F.confirm('header_tap_action')]}, F.head(c)];
    };
    return define('area-tiles-card-editor', parts, {
      en: {columns: 'Columns', areas_panel: 'Areas', areas_display: 'Order and visibility', floors_order: 'Order of the floors', h_floors_order: 'Floors that are not listed follow.', floors_hidden: 'Hidden floors', areas_options: 'Settings of single areas', h_areas_options: 'Another name, sensors or tap action.', add_area: 'Add area', area: 'Area',
        temperature: 'Temperature', humidity: 'Humidity', chips_panel: 'Mini chips', chips: 'Chips', add_chip: 'Add chip', t_water: 'Water leaks', t_windows: 'Open windows', t_doors: 'Open doors', t_locks: 'Unlocked locks', t_heating: 'Heating', t_cooling: 'Cooling', t_lights: 'Lamps', t_motion: 'Motion', t_presence: 'Presence', t_media: 'Media playing', t_own: 'Own chip',
        domain: 'Kinds of entities', device_class: 'Device classes', when: 'When it shows', state: 'State is', h_state: 'Default: on.', state_not: 'State is not', above: 'Above', below: 'Below', c_error: 'Red', c_warning: 'Orange', c_info: 'Information', c_success: 'Green', h_chip_name: 'Shown when the mouse is over it.', count: 'Show the number', active: 'Highlight the name of the area',
        which: 'Entities', include: 'Only', include_patterns: 'Only by name', exclude: 'Leave out', exclude_patterns: 'Leave out by name', behaviour: 'Tap', tap_action: 'Tap on an area', h_tap_action: 'Default: the page of the area. {area} stands for its id.', header_tap_action: 'Tap on the summary in the header'},
      de: {columns: 'Spalten', areas_panel: 'Bereiche', areas_display: 'Reihenfolge und Sichtbarkeit', floors_order: 'Reihenfolge der Etagen', h_floors_order: 'Nicht genannte Etagen folgen danach.', floors_hidden: 'Ausgeblendete Etagen', areas_options: 'Einstellungen einzelner Bereiche', h_areas_options: 'Anderer Name, andere Sensoren oder Aktion.', add_area: 'Bereich hinzufügen', area: 'Bereich',
        temperature: 'Temperatur', humidity: 'Luftfeuchtigkeit', chips_panel: 'Mini-Chips', chips: 'Chips', add_chip: 'Chip hinzufügen', t_water: 'Wasseralarm', t_windows: 'Offene Fenster', t_doors: 'Offene Türen', t_locks: 'Offene Schlösser', t_heating: 'Heizung', t_cooling: 'Kühlung', t_lights: 'Lampen', t_motion: 'Bewegung', t_presence: 'Anwesenheit', t_media: 'Laufende Medien', t_own: 'Eigener Chip',
        domain: 'Arten von Entitäten', device_class: 'Geräteklassen', when: 'Wann er erscheint', state: 'Zustand ist', h_state: 'Standard: on.', state_not: 'Zustand ist nicht', above: 'Über', below: 'Unter', c_error: 'Rot', c_warning: 'Orange', c_info: 'Information', c_success: 'Grün', h_chip_name: 'Erscheint, wenn die Maus darauf zeigt.', count: 'Anzahl anzeigen', active: 'Namen des Bereichs hervorheben',
        which: 'Entitäten', include: 'Nur', include_patterns: 'Nur nach Namen', exclude: 'Weglassen', exclude_patterns: 'Weglassen nach Namen', behaviour: 'Tippen', tap_action: 'Tippen auf einen Bereich', h_tap_action: 'Standard: die Seite des Bereichs. {area} steht für seine ID.', header_tap_action: 'Tippen auf die Zusammenfassung im Kopf'},
    });
  })();

  // a lamp's chip is filled from the left as far as the lamps that are on are bright, in their mean colour. A lamp without
  // dimming counts as full, one without colour as warm yellow
  function glow(lamps) {
    let lum = 0; const rgb = [0, 0, 0];
    for (const {attributes: a} of lamps) { lum += a.brightness != null ? a.brightness / 255 : 1; (Array.isArray(a.rgb_color) ? a.rgb_color : [255, 204, 102]).forEach((v, i) => { rgb[i] += Number(v) || 0; }); }
    return {pct: Math.max(1, Math.round(lum / lamps.length * 100)), rgb: `rgb(${rgb.map(v => Math.round(v / lamps.length)).join(', ')})`};
  }

  const CSS = `
:host { display:block; container-type:inline-size; }
ha-card { display:block; padding:14px 16px var(--area-tiles-padding-bottom, 14px); line-height:normal; -webkit-backdrop-filter:var(--ha-card-backdrop-filter, none); backdrop-filter:var(--ha-card-backdrop-filter, none); }
ha-card.in-box { padding-top:10px; }   /* the header is the box's */
.hdr { display:flex; align-items:center; gap:10px; margin-bottom:10px; min-height:32px; }
.hdr ha-icon { flex:none; --mdc-icon-size:22px; color:var(--secondary-text-color); }
.hdr .t { flex:1 0 auto; max-width:75%; font-size:18px; color:var(--primary-text-color); }
.hdr .m { flex:0 1 auto; min-width:0; font-size:12px; color:var(--secondary-text-color); text-align:right; }
.none { font-size:13px; color:var(--secondary-text-color); }
.fl { display:flex; align-items:center; gap:8px; margin:0 0 3px; font-size:11px; font-weight:700; letter-spacing:.1em; line-height:13px; text-transform:uppercase; color:color-mix(in srgb, var(--primary-text-color) 78%, transparent); }
.ag + .fl { margin-top:6px; }
.fl i { flex:1; border-top:1px solid color-mix(in srgb, var(--primary-text-color, #fff) 15%, transparent); }
.fl span { text-transform:none; font-weight:400; color:var(--secondary-text-color); }
.ag { display:grid; grid-template-columns:repeat(var(--cols, 2), minmax(0, 1fr)); gap:2px 6px; }
.ag + .ag { margin-top:6px; }
/* a tile has two lines: name and temperature, then the chips and the humidity */
.ar { display:grid; grid-template-columns:minmax(0, 1fr) auto; grid-template-rows:17px 15px; align-items:center; column-gap:6px; padding:1.5px 7px; font-size:13px; border-radius:7px;
  color:var(--secondary-text-color); background:var(--area-tiles-background, color-mix(in srgb, var(--primary-text-color) 5%, var(--card-background-color))); }
.ar[data-a], .m[data-a] { cursor:pointer; }
.ar .n { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ar.act .n { color:var(--primary-text-color); }
.ar .tp { text-align:right; color:var(--primary-text-color); font-variant-numeric:tabular-nums; }
.ar .hu { text-align:right; font-size:11px; font-variant-numeric:tabular-nums; }
.mks { display:flex; flex-wrap:wrap; align-items:center; gap:3px; min-width:0; height:13px; overflow:hidden; }   /* a chip without room is left out, never cut */
.mk { display:inline-flex; flex:none; align-items:center; gap:2px; box-sizing:border-box; height:13px; padding:0 4px; border-radius:7px; color:var(--c); background:color-mix(in srgb, var(--c) 20%, transparent); }
.mk:has(b) { padding-right:6px; }
.mk ha-icon { display:flex; flex:none; --mdc-icon-size:11px; width:11px; height:11px; }
.mk b { font-weight:400; font-size:11px; line-height:1; font-variant-numeric:tabular-nums; }
/* icon and count are mixed with the text colour, so they stay readable on a pale, a saturated and a dark fill; the empty part is
   as light as the other chips' background, also for a deep blue. Fixed width: a bar needs one */
.mk.li, .mk.li:has(b) { justify-content:center; min-width:28px; padding:0 4px; color:color-mix(in srgb, var(--c) 35%, var(--primary-text-color));
  --full:color-mix(in srgb, color-mix(in srgb, var(--c) 80%, var(--primary-text-color)) 65%, transparent); --rest:color-mix(in srgb, color-mix(in srgb, var(--c) 60%, var(--primary-text-color)) 24%, transparent);
  background:linear-gradient(90deg, var(--full) var(--p), var(--rest) var(--p)); }
[data-a]:focus-visible { outline:2px solid var(--primary-color, #03a9f4); outline-offset:1px; }
@media (hover:hover) {
  .ar[data-a]:hover { background:var(--area-tiles-hover-background, color-mix(in srgb, var(--primary-text-color) 9%, var(--card-background-color))); }
  .m[data-a]:hover { color:var(--primary-text-color); }
}
@container (max-width: 239px) { .ag { grid-template-columns:minmax(0, 1fr); } }
`;

  class AreaTilesCard extends HTMLElement {
    static getConfigElement() { return editor(); }
    constructor() {
      super();
      this.attachShadow({mode: 'open'});
      const act = ev => {
        const t = ev.target.closest?.('[data-a]'), tap = t && this._taps?.[+t.dataset.a];
        if (!tap) return;
        ev.stopPropagation(); ev.preventDefault();
        this.dispatchEvent(new CustomEvent('hass-action', {bubbles: true, composed: true, detail: {action: 'tap', config: {tap_action: tap}}}));
      };
      this.shadowRoot.addEventListener('click', act);
      this.shadowRoot.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') act(ev); });
    }

    setConfig(c = {}) {
      for (const k of ['areas_display', 'floors_display', 'areas_options']) if (c[k] != null && !isMap(c[k])) fail('cfgMap', {k});
      for (const [a, o] of Object.entries(c.areas_options || {})) if (o != null && !isMap(o)) fail('cfgMap', {k: `areas_options: ${a}`});
      if (c.chips != null && !Array.isArray(c.chips)) fail('cfgList', {k: 'chips'});
      const columns = c.columns ?? 2;
      if (!Number.isInteger(columns) || columns < 1 || columns > 6) fail('cfgColumns');
      const display = d => ({order: list(d?.order), hidden: list(d?.hidden)});
      this._cfg = {title: c.title === false ? false : c.title != null ? String(c.title) : null, icon: str(c.icon), columns,
        areas: display(c.areas_display), floors: display(c.floors_display), options: c.areas_options || {},
        chips: (c.chips || Object.keys(TYPES)).map(chipOf), exclude: matcher(c.exclude),
        tap: c.tap_action || {action: 'navigate', navigation_path: '/config/areas/area/{area}'}, headerTap: c.header_tap_action || null};
      this._seen = this._ix = null;
      if (this._hass) this.hass = this._hass;
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._cfg || !hass) return;
      const h = hass, reg = [h.entities, h.devices, h.areas, h.floors];
      // the index looks at device classes too, which come with the states: renewed once a minute
      if (!this._ix || Date.now() - this._ix.at > 6e4 || reg.some((x, i) => x !== this._reg[i])) { this._reg = reg; this._ix = this._index(); this._ix.key = JSON.stringify([this._ix.of, this._ix.groups]); }
      // HA hands over a new hass with every state change of the house: draw only when something shown here is new
      const seen = [this._ix.key, h.locale, h.config, h.themes?.darkMode, ...this._ix.ids.map(id => h.states[id])];
      if (!this._seen || seen.length !== this._seen.length || seen.some((x, i) => x !== this._seen[i])) { this._seen = seen; this._render(); }
    }
    get hass() { return this._hass; }

    connectedCallback() {
      this._render();
      // the graph card, which knows the colours of the values, can be loaded later than this one
      if (!window.SparkGraphCard) customElements.whenDefined('spark-graph-card').then(() => { if (this.isConnected) this._render(); });
    }

    // the areas to show with their entities: {groups: [{name, areas}], of: {area id: {chips, humidity}}, ids}
    _index() {
      const h = this._hass, c = this._cfg, of = {};
      for (const [id, e] of Object.entries(h.entities || {})) {
        const area = e.area_id || h.devices?.[e.device_id]?.area_id;
        if (!area || e.hidden || c.exclude(id)) continue;
        const r = of[area] || (of[area] = {chips: c.chips.map(() => []), humidity: []});
        const d = id.slice(0, id.indexOf('.')), dc = h.states[id]?.attributes?.device_class;
        c.chips.forEach((k, i) => { if (k.domain.includes(d) && (!k.device_class || k.device_class.includes(dc)) && (!k.include || k.include(id)) && !k.exclude(id)) r.chips[i].push(id); });
        if (d === 'sensor' && dc === 'humidity') r.humidity.push(id);
      }
      // listed ones first, in that order; the others keep Home Assistant's
      const sorted = (l, key, {order, hidden}) => { const at = x => { const i = order.indexOf(x[key]); return i < 0 ? order.length : i; };
        return l.filter(x => !hidden.includes(x[key])).sort((a, b) => at(a) - at(b)); };
      const areas = sorted(Object.values(h.areas || {}).filter(a => of[a.area_id]), 'area_id', c.areas).map(a => {
        const o = c.options[a.area_id] || {};
        return {id: a.area_id, floor: h.floors?.[a.floor_id] ? a.floor_id : null, name: o.name != null ? String(o.name) : a.name, tap: o.tap_action || c.tap,
          t: str(o.temperature) || a.temperature_entity_id || null, hu: str(o.humidity) || a.humidity_entity_id || null}; });
      const groups = sorted(Object.values(h.floors || {}), 'floor_id', c.floors).map(f => ({name: f.name, areas: areas.filter(a => a.floor === f.floor_id)}));
      groups.push({name: null, areas: areas.filter(a => a.floor === null)});
      const shown = groups.filter(g => g.areas.length);
      return {at: Date.now(), of, groups: shown, ids: [...new Set(shown.flatMap(g => g.areas).flatMap(a => [a.t, a.hu, ...of[a.id].chips.flat(), ...(a.hu ? [] : of[a.id].humidity)]).filter(Boolean))]};
    }

    // one area as it is now
    _area(a) {
      const h = this._hass, S = id => h.states[id], r = this._ix.of[a.id];
      const chips = this._cfg.chips.map((k, i) => ({k, on: r.chips[i].map(S).filter(s => s && k.on(s))})).filter(x => x.on.length);
      const hu = a.hu || r.humidity.find(id => toNum(S(id)?.state) !== null);
      const read = id => { const s = id && S(id); return id ? {s, v: gone(s) ? null : toNum(s.state)} : null; };
      return {...a, chips, active: chips.some(x => x.k.active), temp: read(a.t), hum: read(hu)};
    }

    _render() {
      if (!this._cfg || !this._hass || !this._ix || !this.isConnected) return;
      const root = this.shadowRoot;
      if (!root.firstChild) root.innerHTML = `<style>${CSS}</style><ha-card></ha-card>`;
      const t = document.createElement('template');
      t.innerHTML = this._html();
      morph(root.querySelector('ha-card'), t.content);
    }

    // a click target: its action is kept in _taps, {area} in the action's paths stands for the area's id
    _tap(action, area) {
      if (!action || action.action === 'none') return '';
      const fill = v => (typeof v === 'string' ? v.replaceAll('{area}', area) : Array.isArray(v) ? v.map(fill) : isMap(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);
      this._taps.push(area == null ? action : fill(action));
      return ` data-a="${this._taps.length - 1}" role="button" tabindex="0"`;
    }

    // the header. Inside a box with a header of its own (custom:dash-stack, https://github.com/Cataclysm/dash-popup) the box
    // shows it: it answers the event with preventDefault(). Without a box nobody answers, and the card draws it itself
    _header(text) {
      const c = this._cfg, own = c.title === false, name = c.title ?? tr(langOf(this._hass), 'title'), icon = c.icon || 'mdi:floor-plan';
      const boxed = !this.dispatchEvent(new CustomEvent('dash-header', {bubbles: true, composed: true, cancelable: true, detail: {
        ...(own ? {} : {name, icon}), ...(c.headerTap ? {items: [{text, tap_action: c.headerTap}]} : {text})}}));
      this.shadowRoot.querySelector('ha-card').classList.toggle('in-box', boxed);
      if (boxed || (own && !text)) return '';
      const tap = this._tap(c.headerTap);
      return `<div class="hdr">${own ? '<span class="t"></span>' : `<ha-icon icon="${esc(icon)}"></ha-icon><span class="t">${esc(name)}</span>`}<span class="m"${tap}>${esc(text)}${tap ? ' ›' : ''}</span></div>`;
    }

    _chip({k, on}) {
      const h = this._hass, lang = langOf(h), n = on.length, label = k.label?.(on, h) || (k.count && n > 1 ? String(n) : '');
      const name = k.name || (k.type ? tr(lang, k.type) : on.map(s => s.attributes.friendly_name || s.entity_id).join(', '));
      const icon = `<ha-icon icon="${esc(k.icon)}"></ha-icon>${label ? `<b>${esc(label)}</b>` : ''}`;
      if (k.type !== 'lights') return `<span class="mk" title="${esc(name)}" style="--c:${esc(k.color)}">${icon}</span>`;
      const g = glow(on);
      return `<span class="mk li" title="${esc(`${name} ${g.pct} %`)}" style="--c:${esc(k.color || g.rgb)};--p:${g.pct}%">${icon}</span>`;
    }

    _html() {
      const c = this._cfg, h = this._hass, lang = langOf(h), T = (k, v) => tr(lang, k, v), sys = h.config?.unit_system?.temperature || '°C';
      this._taps = [];
      const groups = this._ix.groups.map(g => ({...g, areas: g.areas.map(a => this._area(a))})), all = groups.flatMap(g => g.areas);
      const sum = type => all.reduce((n, a) => n + (a.chips.find(x => x.k.type === type)?.on.length || 0), 0), rooms = type => all.filter(a => a.chips.some(x => x.k.type === type)).length;
      const has = type => c.chips.some(k => k.type === type), nl = sum('lights'), nh = rooms('heating'), nc = rooms('cooling');
      const lost = this._ix.ids.length && this._ix.ids.every(id => gone(h.states[id]));      // nothing answers: that is not "0 active"
      const head = this._header(!all.length ? '' : lost ? T('offline') : [c.chips.some(k => k.active) ? T('active', {n: all.filter(a => a.active).length}) : '',
        has('lights') ? T(nl === 1 ? 'light1' : 'lightN', {n: nl}) : '', nh ? T(nh === 1 ? 'heat1' : 'heatN', {n: nh}) : '', nc ? T(nc === 1 ? 'cool1' : 'coolN', {n: nc}) : ''].filter(Boolean).join(' · '));
      if (!all.length) return `${head}<div class="none">${esc(T('none'))}</div>`;

      // the values' colours: the scales of the graph card. Humidity stays quiet between 40 and 60 %
      const paint = (r, scale) => { const f = r.v !== null && window.SparkGraphCard?.colorOf?.(r.s, scale, h.themes?.darkMode !== false), x = f && f(r.v); return x ? ` style="color:${esc(x)}"` : ''; };
      // an average is in Home Assistant's unit, whatever a single sensor uses
      const conv = r => { const u = r.s.attributes.unit_of_measurement || sys; return u === sys ? r.v : sys === '°F' ? r.v * 1.8 + 32 : (r.v - 32) / 1.8; };
      const tile = a => { const t = a.temp, u = a.hum;
        return `<div class="ar${a.active ? ' act' : ''}" title="${esc(a.name)}"${this._tap(a.tap, a.id)}><span class="n">${esc(a.name)}</span>`
          + `<span class="tp"${t ? paint(t, 'temperature') : ''}>${!t ? '' : t.v === null ? '–' : `${esc(fmtNum(h, t.v, 1))}°`}</span>`
          + `<span class="mks">${a.chips.map(x => this._chip(x)).join('')}</span><span class="hu"${u && (u.v < 40 || u.v > 60) ? paint(u, 'humidity') : ''}>${!u ? '' : u.v === null ? '–' : `${esc(fmtNum(h, u.v, 0))} %`}</span></div>`; };
      return head + groups.map(g => { const v = g.areas.map(a => a.temp).filter(t => t && t.v !== null).map(conv), avg = v.length ? v.reduce((x, y) => x + y, 0) / v.length : null;
        const label = g.name ?? (groups.length > 1 ? T('other') : null);
        return `${label !== null ? `<div class="fl">${esc(label)}<i></i>${avg !== null ? `<span>Ø ${esc(fmtNum(h, avg, 1))}°</span>` : ''}</div>` : ''}<div class="ag" style="--cols:${c.columns}">${g.areas.map(tile).join('')}</div>`; }).join('');
    }

    getCardSize() { const g = this._ix?.groups || []; return Math.ceil((54 + g.reduce((n, x) => n + 22 + 37 * Math.ceil(x.areas.length / (this._cfg?.columns || 2)), 0)) / 50) || 6; }
    getGridOptions() { return {columns: 12, min_columns: 6}; }

    static getStubConfig() { return {type: `custom:${TAG}`}; }
  }

  if (!customElements.get(TAG)) customElements.define(TAG, AreaTilesCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some(c => c.type === TAG))
    window.customCards.push({type: TAG, name: 'Area Tiles Card', description: 'Every area at a glance: a small tile with temperature, humidity and mini chips, grouped by floor.', preview: true, documentationURL: REPO});
  window.AreaTilesCard = {VERSION, TEXT, activity, glow};      // exported for the tests
  console.info(`%c AREA-TILES-CARD %c ${VERSION} `, 'background:#e6b84a;color:#000;font-weight:700', 'background:#333;color:#fff');
})();
