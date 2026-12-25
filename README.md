# Area Tiles Card

Every room at a glance: a Home Assistant dashboard card with a small tile per area, grouped by floor. A tile shows the
temperature, the humidity and mini chips for what is going on there: lamps that are on, heating, someone in the room,
an open window.

<img src="images/areas-dark.png" alt="Area Tiles Card, dark theme: three floors with small room tiles, each with temperature, humidity and coloured mini chips" width="440">

<details><summary>Light theme</summary>

<img src="images/areas-light.png" alt="Area Tiles Card in a light theme" width="440">
</details>

<sub>The previews use made-up data.</sub>

- Works without configuration: it shows your areas and floors and finds lamps, sensors, thermostats and locks by itself.
- Chips appear only while they matter. The chip for the lamps is filled as far as they are bright, in their mean colour.
- Your own chips for anything else in an area, such as fans, covers or bad air.
- When nothing in any area answers, the header says offline, not that everything is off.
- A click on a tile runs an action of your choice, for example opens the room's view or pop-up.
- Visual editor for every option. English and German texts built in, other languages use English.
- One JavaScript file, no build step.

<!-- ha-marketplace:exclude-start -->
## Installation

[![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Cataclysm&repository=area-tiles-card&category=plugin)

### Marketplace (Home Assistant 2026.11 and later)

1. Click the button above, or go to **Settings** → **Marketplace** → **Add from link**, enter
   `Cataclysm/area-tiles-card` and select **Add**.
2. Install **Area Tiles Card**, then reload the browser.

The Marketplace adds the dashboard resource for you. On older Home Assistant versions with HACS, add the repository
under HACS → ⋮ → **Custom repositories** with type **Dashboard**.

### Manual

1. Copy `area-tiles-card.js` to `/config/www/area-tiles-card.js`.
2. Settings → Dashboards → ⋮ → **Resources** → add `/local/area-tiles-card.js` as **JavaScript module**.
3. Reload the browser.
<!-- ha-marketplace:exclude-end -->

Temperatures and unusual humidity are coloured when
[Spark Graph Card](https://github.com/Cataclysm/spark-graph-card) is installed too. Without it they are plain numbers.

## Configuration

```yaml
type: custom:area-tiles-card
```

The card shows every area that has entities. Pick the temperature and humidity sensor of an area under **Settings** →
**Areas** → the area → ✏️. If no humidity sensor is picked, the card uses one it finds in the area.

```yaml
type: custom:area-tiles-card
tap_action:
  action: navigate
  navigation_path: /lovelace/{area}     # {area} is the area's id
header_tap_action:
  action: navigate
  navigation_path: /lovelace/rooms
floors_display:
  order: [upstairs, downstairs, cellar, garden]
areas_display:
  hidden: [server_rack]
areas_options:
  hall:
    name: Entrance hall
    temperature: sensor.hall_thermostat_temperature
```

| Option | Default | Description |
| --- | --- | --- |
| `title` | "Areas" | Header text. `false` hides the title and the icon. |
| `icon` | `mdi:floor-plan` | Header icon. |
| `columns` | `2` | Tiles side by side (1 to 6). A very narrow card always uses one column. |
| `chips` | all | The mini chips and their order, see below. |
| `areas_display`, `floors_display` | | `order` and `hidden`, two lists of ids. What `order` leaves out follows in Home Assistant's order. |
| `areas_options` | | Settings of single areas by area id: `name`, `temperature`, `humidity`, `tap_action`. |
| `exclude` | | Entities no chip looks at. |
| `tap_action` | the area's settings page | [Action](https://www.home-assistant.io/dashboards/actions/) of the tiles. `{area}` stands for the area's id. |
| `header_tap_action` | | Action of the summary at the right of the header. |

Lists of entities take ids. `*` stands for any text, and `/…/` is a regular expression. Entities hidden in Home Assistant
are always left out.

## Mini chips

| Type | Shows while | |
| --- | --- | --- |
| `water` | a moisture sensor is wet | |
| `windows` | a window is open | number of windows |
| `doors` | a door, garage door or other opening is open | number |
| `locks` | a lock is unlocked, open or jammed | number |
| `heating`, `cooling` | a thermostat is heating or cooling | target temperature |
| `lights` | a lamp is on | number, mean brightness and colour. Light groups are not counted. |
| `motion` | a motion sensor is on | |
| `presence` | an occupancy or presence sensor is on | |
| `media` | a media player is playing or a television is on | |

A thermostat without `hvac_action` counts as heating while it is more than 0.2° below its target.

List the chips to choose them and their order. A map changes one:

```yaml
chips:
  - windows
  - type: doors
    include: ["*_contact"]              # not the door of the dishwasher
  - heating
  - lights
```

### Your own chips

```yaml
chips:
  - lights
  - domain: fan
    icon: mdi:fan
    active: true
  - domain: sensor
    device_class: carbon_dioxide
    above: 1200
    icon: mdi:molecule-co2
    color: warning
    name: Bad air
```

| Option | Default | Description |
| --- | --- | --- |
| `domain`, `device_class` | | Which entities of the area count, one value or a list. `domain` is required. |
| `state`, `state_not`, `above`, `below` | `state: "on"` | When the chip shows. |
| `icon` | | Required. |
| `color` | `info` | `error`, `warning`, `info`, `success` or any CSS colour. |
| `name` | the entities' names | Shown when the mouse is over the chip. |
| `count` | `true` | The number of entities, from two on. |
| `active` | `false` | `true`: the area counts as active, its name stands out. Lights, motion, presence and media do that. |
| `include`, `exclude` | | Only these entities, or all but these. |

`icon`, `color`, `name`, `active`, `count`, `include` and `exclude` also work for the types above.

## In a box

Inside a `custom:dash-stack` of [Dash Pop-up](https://github.com/Cataclysm/dash-popup) (1.2.0 or later) the box shows the
header, so this card and others can share one frame.

## Theme variables

| Variable | Default |
| --- | --- |
| `--area-tiles-background`, `--area-tiles-hover-background` | the card's background, a little towards the text colour |
| `--area-tiles-heat-color` | `--state-climate-heat-color` |
| `--area-tiles-cool-color` | `--state-climate-cool-color` |
| `--area-tiles-presence-color` | `--info-color` |
| `--area-tiles-media-color` | `--state-media_player-active-color` |
| `--area-tiles-padding-bottom` | `14px` |

## Development

```sh
npm install
npm test
```

The tests run the card in [jsdom](https://github.com/jsdom/jsdom) with a fake Home Assistant.

`tests/test-design.mjs` checks the design rules these cards share with the other Cataclysm cards: one type scale, colours from
the theme with a default, clickable things that light up under the pointer, nothing nudged into place by pixels.

## Licence

[MIT](LICENSE)
