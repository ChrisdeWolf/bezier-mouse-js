# bezier-mouse-js

Lightweight library to generate human-like mouse movements with [Bezier curves](https://en.wikipedia.org/wiki/B%C3%A9zier_curve).

Straight-line, constant-speed mouse movements are a dead giveaway for automation. This library generates curved paths with per-point timing. Plug the points into Playwright, Puppeteer, or anything that takes `{x, y}` coordinates, or have it move and click for you through nut-js or your own driver.

<img src="https://github.com/ChrisdeWolf/bezier-mouse-js/assets/30628193/d846f51b-a004-4e5d-8805-db1263565bb2" width="500" />

### Use cases

- **Browser automation** — Natural mouse paths for Playwright, Puppeteer, or Selenium scripts
- **Desktop automation** — Control the real mouse with human-like movement via nut-js
- **AI computer-use agents** — Realistic cursor behavior for screen-controlling agents, via a [custom driver](#custom-drivers)

## Getting Started

```bash
# Core library (curve generation only — works everywhere)
npm install bezier-mouse-js

# With mouse control (requires nut-js)
npm install bezier-mouse-js @nut-tree-fork/nut-js
```

> **Which nut-js?** `@nut-tree/nut-js` was removed from the public npm registry, so the community fork [`@nut-tree-fork/nut-js`](https://www.npmjs.com/package/@nut-tree-fork/nut-js) is the one to install. If you already have the original `@nut-tree/nut-js` (e.g. from the nut-tree private registry), that works too — whichever is installed gets picked up automatically.

### ESM

```js
import { BezierMouse } from "bezier-mouse-js";

const bezMouse = new BezierMouse();

// Generate curve points (no dependencies required)
const points = bezMouse.bezierCurveTo({ x: 100, y: 100 }, { x: 700, y: 700 });

// Same path, with a delay (ms) per point for human pacing
const timed = bezMouse.timedCurveTo({ x: 100, y: 100 }, { x: 700, y: 700 });

// Move and click (requires nut-js or a custom driver)
await bezMouse.moveAndClick({ x: 100, y: 100 }, { x: 700, y: 700 });
```

### CommonJS

```js
const { BezierMouse } = require("bezier-mouse-js");

const bezMouse = new BezierMouse();
const points = bezMouse.bezierCurveTo({ x: 100, y: 100 }, { x: 700, y: 700 });
```

## API

Full generated reference: **[API docs](https://chrisdewolf.github.io/bezier-mouse-js/)**.

### `new BezierMouse(config?)`

Pass a config object, or just a number as shorthand for `mouseSpeed`.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `config.mouseSpeed` | `number` | `100` | Mouse movement speed in pixels per second (used with nut-js) |
| `config.driver` | `MouseDriver` | nut-js | What moves and clicks the mouse. See [Custom drivers](#custom-drivers) |

-------|------|---------|-------------|
| `mouseSpeed` | `number` | `100` | Mouse movement speed in pixels per second (used with nut-js) |

---

### `bezierCurveTo(initPos, finPos, opts?)` → `Point[]`

Generate an array of `{x, y}` points along a human-like Bezier curve. Pure math — no dependencies required.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `initPos` | `{x, y}` | — | Starting position |
| `finPos` | `{x, y}` | — | Target position |
| `opts.deviation` | `number` | `20` | Curve deviation magnitude. Larger = more curve |
| `opts.flip` | `boolean` | `false` | Anchor control points from `initPos` instead of `finPos` |
| `opts.steps` | `number` | `100` | Number of points on the curve |
| `opts.easing` | `string \| function` | `"linear"` | Point spacing: `"linear"`, `"easeIn"`, `"easeOut"`, `"easeInOut"`, or a custom `(t) => number` |

---

### `timedCurveTo(initPos, finPos, opts?)` → `TimedPoint[]`

Like `bezierCurveTo`, but each point also has a `delay`: the milliseconds to wait before moving to it. Pure math — no dependencies required.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `initPos` | `{x, y}` | — | Starting position |
| `finPos` | `{x, y}` | — | Target position |
| `opts.duration` | `number` | based on distance | Total time for the move, in ms. By default roughly 0.5s for 100px and 0.85s for 800px |
| `opts.easing` | `string \| function` | `"easeInOut"` | Point spacing (see `bezierCurveTo`) |
| `opts.deviation`, `opts.flip`, `opts.steps` | | | Same as `bezierCurveTo` |

---

### `cubicBezierCurve(initPos, finPos, opts?)` → `Bezier`

Returns the raw [bezier-js](https://github.com/Pomax/bezierjs) `Bezier` object for a cubic curve. Pure math.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `initPos` | `{x, y}` | — | Starting position |
| `finPos` | `{x, y}` | — | Target position |
| `opts.deviation` | `number` | `20` | Curve deviation magnitude |
| `opts.flip` | `boolean` | `false` | Anchor control points from `initPos` |

---

### `getBezierControlPoint(initPos, finPos, opts?)` → `Point`

Compute a single pseudo-random Bezier control point. Pure math.

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `initPos` | `{x, y}` | — | Starting position |
| `finPos` | `{x, y}` | — | Target position |
| `opts.deviation` | `number` | `20` | Curve deviation magnitude |
| `opts.flip` | `boolean` | `false` | Anchor control points from `initPos` |

---

### `moveAndClick(initPos, finPos, clickType?, opts?)` → `Promise<void>`

Move the mouse along a Bezier curve and click. Uses nut-js unless you pass a [driver](#custom-drivers).

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `initPos` | `{x, y}` | — | Starting position |
| `finPos` | `{x, y}` | — | Target position |
| `clickType` | `"LEFT" \| "MIDDLE" \| "RIGHT"` | `"LEFT"` | Mouse button |
| `opts.preciseClick` | `boolean` | `false` | Click exact coordinates (no random deviation) |
| `opts.deviation` | `number` | `20` | Curve deviation magnitude |
| `opts.flip` | `boolean` | `false` | Anchor control points from `initPos` |
| `opts.steps` | `number` | `100` | Number of points on the curve |
| `opts.easing` | `string \| function` | `"easeInOut"` | Point spacing (see `bezierCurveTo`) |
| `opts.duration` | `number` | based on distance | Total time for the move, in ms (custom drivers only; nut-js uses `mouseSpeed`) |

---

### `moveAndDoubleClick(initPos, finPos, clickType?, opts?)` → `Promise<void>`

Same as `moveAndClick` but double-clicks. Uses nut-js unless you pass a [driver](#custom-drivers).

---

### `move(initPos, finPos, opts?)` → `Promise<void>`

Move the mouse along a Bezier curve without clicking. Uses nut-js unless you pass a [driver](#custom-drivers).

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `initPos` | `{x, y}` | — | Starting position |
| `finPos` | `{x, y}` | — | Target position |
| `opts.preciseClick` | `boolean` | `false` | Move to exact coordinates (no random deviation) |
| `opts.deviation` | `number` | `20` | Curve deviation magnitude |
| `opts.flip` | `boolean` | `false` | Anchor control points from `initPos` |
| `opts.steps` | `number` | `100` | Number of points on the curve |
| `opts.easing` | `string \| function` | `"easeInOut"` | Point spacing (see `bezierCurveTo`) |
| `opts.duration` | `number` | based on distance | Total time for the move, in ms (custom drivers only; nut-js uses `mouseSpeed`) |

## Using with Playwright

```js
import { setTimeout as sleep } from "node:timers/promises";
import { BezierMouse } from "bezier-mouse-js";
import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto("https://example.com");

const bezMouse = new BezierMouse();
const path = bezMouse.timedCurveTo({ x: 100, y: 100 }, { x: 500, y: 300 });

// Each point says how long to wait before moving to it
for (const point of path) {
  await sleep(point.delay);
  await page.mouse.move(point.x, point.y);
}
await page.mouse.click(500, 300);
```

Puppeteer is the same: its `page.mouse.move` and `page.mouse.click` take the same arguments.

## Custom drivers

`move`, `moveAndClick` and `moveAndDoubleClick` use nut-js by default. To use something else, pass a driver with these three methods. `move` receives the output of `timedCurveTo`, so each point has a `delay`.

```ts
interface MouseDriver {
  move(path: { x: number; y: number; delay: number }[]): Promise<unknown>;
  click(button: "LEFT" | "MIDDLE" | "RIGHT"): Promise<unknown>;
  doubleClick(button: "LEFT" | "MIDDLE" | "RIGHT"): Promise<unknown>;
}
```

Example: a Playwright driver.

```js
import { setTimeout as sleep } from "node:timers/promises";
import { BezierMouse } from "bezier-mouse-js";

const press = async (button, clickCount) => {
  await page.mouse.down({ button: button.toLowerCase(), clickCount });
  await page.mouse.up({ button: button.toLowerCase(), clickCount });
};

const bezMouse = new BezierMouse({
  driver: {
    async move(path) {
      for (const point of path) {
        await sleep(point.delay);
        await page.mouse.move(point.x, point.y);
      }
    },
    click: (button) => press(button, 1),
    doubleClick: async (button) => {
      await press(button, 1);
      await press(button, 2);
    },
  },
});

await bezMouse.moveAndClick({ x: 100, y: 100 }, { x: 500, y: 300 });
```

To choose the nut-js build yourself, wrap it with `createNutJsDriver`:

```js
import * as nut from "@nut-tree-fork/nut-js";
import { BezierMouse, createNutJsDriver } from "bezier-mouse-js";

const bezMouse = new BezierMouse({ driver: createNutJsDriver(nut, 200) });
```

## Demo

**[Live Demo](https://chrisdewolf.github.io/bezier-mouse-js-docs/)**

<p float="left">
  <img src="https://github.com/ChrisdeWolf/bezier-mouse-js/assets/30628193/a5288b6f-260f-47d7-b836-cb618826f0ac" width="220" />
  <img src="https://github.com/ChrisdeWolf/bezier-mouse-js/assets/30628193/d33416a5-644e-4da8-89d6-9baa3354a0a7" width="220" />
  <img src="https://github.com/ChrisdeWolf/bezier-mouse-js/assets/30628193/c6d7b4fb-d450-42eb-b3f0-b932de8069f5" width="220" />
</p>

## License

MIT
