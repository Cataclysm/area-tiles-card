/*! Area Tiles Card | MIT License | https://github.com/Cataclysm/area-tiles-card */
// A card for Home Assistant dashboards: a small tile per area, grouped by floor, with temperature, humidity and mini chips for
// what is going on there: lights, heating, presence, open windows and doors ... The colours of the values come from
// custom:spark-graph-card (https://github.com/Cataclysm/spark-graph-card) when it is installed.
// One file, no build step.
(() => {
  const VERSION = '1.0.0';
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
    return {type: T ? c.type : null, name: str(c.name), icon: str(c.icon) || T.icon, color: COLORS[color] || color || COLORS[T?.color] || T?.color || (T ? null : COLORS.info),
      domain: T ? T.domain : list(c.domain), device_class: T ? T.device_class : c.device_class == null ? null : list(c.device_class), on: T ? T.on : condition(c), label: T?.label,
      active: c.active != null ? !!c.active : !!T?.active, count: c.count != null ? !!c.count : T?.count !== false,
      include: c.include == null ? null : matcher(c.include), exclude: matcher(c.exclude)};
  }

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
    static getConfigForm() {
      return {schema: [
        {name: 'title', selector: {text: {}}}, {name: 'icon', selector: {icon: {}}},
        {name: 'areas_display', selector: {areas_display: {}}},
        {name: 'columns', default: 2, selector: {number: {min: 1, max: 6, mode: 'box'}}},
        {name: 'tap_action', selector: {ui_action: {}}}, {name: 'header_tap_action', selector: {ui_action: {}}},
      ], computeLabel: s => ({areas_display: 'Areas', header_tap_action: 'Header tap action'}[s.name])};
    }
  }

  if (!customElements.get(TAG)) customElements.define(TAG, AreaTilesCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some(c => c.type === TAG))
    window.customCards.push({type: TAG, name: 'Area Tiles Card', description: 'Every area at a glance: a small tile with temperature, humidity and mini chips, grouped by floor.', preview: true, documentationURL: REPO});
  window.AreaTilesCard = {VERSION, TEXT, activity, glow};      // exported for the tests
  console.info(`%c AREA-TILES-CARD %c ${VERSION} `, 'background:#e6b84a;color:#000;font-weight:700', 'background:#333;color:#fff');
})();
