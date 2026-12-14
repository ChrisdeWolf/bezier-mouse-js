import { Bezier } from "bezier-js";
import utils from "./utils.js";
import type {
  Point,
  BezierMouseOptions,
  ClickType,
  Easing,
  EasingFunction,
  TimedPathOptions,
  TimedPoint,
} from "./types.js";

const { abs, ceil, hypot, log2, max, min } = Math;

/**
 * The slice of the nut-js API this library uses. Declared structurally so
 * that any compatible build works (`@nut-tree-fork/nut-js`, or the original
 * `@nut-tree/nut-js`) without either being a compile-time dependency.
 */
interface NutJsModule {
  mouse: {
    config: { mouseSpeed: number };
    move(path: Point[] | Promise<Point[]>): Promise<unknown>;
    click(button: number): Promise<unknown>;
    doubleClick(button: number): Promise<unknown>;
  };
  Button: Record<ClickType, number>;
  Point: new (x: number, y: number) => Point;
  Region: new (left: number, top: number, width: number, height: number) => object;
  randomPointIn(region: any): Promise<Point>;
}

// `@nut-tree/nut-js` was removed from the public npm registry, so the
// community fork is tried first. The original is still honoured for anyone
// who has it installed (older lockfiles, the private nut-tree registry).
const NUT_JS_LOADERS: Array<() => Promise<unknown>> = [
  // @ts-ignore -- optional peer dependency, may not be installed
  () => import("@nut-tree-fork/nut-js"),
  // @ts-ignore -- optional peer dependency, may not be installed
  () => import("@nut-tree/nut-js"),
];

function isModuleNotFound(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === "ERR_MODULE_NOT_FOUND" || code === "MODULE_NOT_FOUND";
}

async function loadNutJs(): Promise<NutJsModule> {
  for (const load of NUT_JS_LOADERS) {
    try {
      const mod = (await load()) as NutJsModule & { default?: NutJsModule };
      return mod.mouse ? mod : (mod.default ?? mod);
    } catch (err) {
      // Only "not installed" falls through to the next candidate. If nut-js
      // is installed but failed to load (e.g. a native binding error), hiding
      // that behind an "install it" message would be misleading.
      if (!isModuleNotFound(err)) throw err;
    }
  }
  throw new Error(
    "bezier-mouse-js: @nut-tree/nut-js is required for mouse control methods. " +
      "Install it with: npm install @nut-tree-fork/nut-js"
  );
}

const EASINGS: Record<Exclude<Easing, EasingFunction>, EasingFunction> = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => 1 - (1 - t) * (1 - t),
  // Minimum-jerk profile, the standard model of point-to-point hand movement.
  easeInOut: (t) => t * t * t * (10 + t * (6 * t - 15)),
};

function resolveEasing(easing: Easing = "linear"): EasingFunction {
  if (typeof easing === "function") return easing;
  const fn = EASINGS[easing];
  if (!fn) {
    throw new Error(
      `bezier-mouse-js: unknown easing "${easing}". ` +
        `Use one of ${Object.keys(EASINGS).join(", ")}, or a function.`
    );
  }
  return fn;
}

/**
 * Rough duration of a human pointing movement over `distance` pixels, in ms.
 * Shaped like Fitts's law: time grows with the log of the distance, so a move
 * across the screen takes longer than a nudge, but nowhere near
 * proportionally. Roughly 0.5s for 100px and 0.85s for 800px.
 */
function estimateDuration(distance: number): number {
  return 150 + 110 * log2(distance / 10 + 1);
}

// Each step's share of the total time varies by up to this much either way.
const DELAY_JITTER_PERCENT = 25;

// Minimum share of one axis' travel that the other axis may deviate by.
const MIN_CROSS_AXIS_SPREAD = 0.25;

/**
 * Generates human-like mouse paths along cubic Bezier curves.
 *
 * The curve methods ({@link BezierMouse.bezierCurveTo},
 * {@link BezierMouse.cubicBezierCurve}, {@link BezierMouse.getBezierControlPoint})
 * are pure math and work anywhere. The mouse-control methods
 * ({@link BezierMouse.move}, {@link BezierMouse.moveAndClick},
 * {@link BezierMouse.moveAndDoubleClick}) drive the real cursor and need
 * nut-js installed.
 *
 * @example
 * ```ts
 * const bezMouse = new BezierMouse();
 * const points = bezMouse.bezierCurveTo({ x: 100, y: 100 }, { x: 700, y: 700 });
 * ```
 */
export class BezierMouse {
  private mouseSpeed: number;
  private nutJsModule: NutJsModule | null = null;

  /**
   * @param mouseSpeed - Cursor speed used by the mouse-control methods.
   */
  constructor(mouseSpeed: number = 100) {
    this.mouseSpeed = mouseSpeed;
  }

  private async getNutJs(): Promise<NutJsModule> {
    if (!this.nutJsModule) {
      const nut = await loadNutJs();
      nut.mouse.config.mouseSpeed = this.mouseSpeed;
      this.nutJsModule = nut;
    }
    return this.nutJsModule;
  }

  /**
   * Move the cursor along a Bezier curve, then click. Requires nut-js.
   *
   * @param initPos - Where the cursor currently is.
   * @param finPos - Where to click.
   * @param clickType - Which button to click.
   * @param opts - Curve options.
   */
  async moveAndClick(
    initPos: Point,
    finPos: Point,
    clickType: ClickType = "LEFT",
    opts: BezierMouseOptions = {}
  ): Promise<void> {
    const nut = await this.getNutJs();
    await this.move(initPos, finPos, opts);
    await nut.mouse.click(nut.Button[clickType]);
  }

  /**
   * Move the cursor along a Bezier curve, then double-click. Requires nut-js.
   *
   * @param initPos - Where the cursor currently is.
   * @param finPos - Where to double-click.
   * @param clickType - Which button to click.
   * @param opts - Curve options.
   */
  async moveAndDoubleClick(
    initPos: Point,
    finPos: Point,
    clickType: ClickType = "LEFT",
    opts: BezierMouseOptions = {}
  ): Promise<void> {
    const nut = await this.getNutJs();
    await this.move(initPos, finPos, opts);
    await nut.mouse.doubleClick(nut.Button[clickType]);
  }

  /**
   * Move the cursor along a Bezier curve without clicking. Requires nut-js.
   *
   * Unless `opts.preciseClick` is set, the cursor lands a few pixels off
   * `finPos`.
   *
   * @param initPos - Where the cursor currently is.
   * @param finPos - Where to move to.
   * @param opts - Curve options.
   */
  async move(
    initPos: Point,
    finPos: Point,
    opts: BezierMouseOptions = {}
  ): Promise<void> {
    const nut = await this.getNutJs();
    let finishPosition = finPos;
    if (!opts.preciseClick) {
      const deviation = 5;
      const randDeviation = () => utils.randint(deviation / 2, deviation);
      const region = new nut.Region(
        finPos.x,
        finPos.y,
        randDeviation(),
        randDeviation()
      );
      finishPosition = await nut.randomPointIn(region);
    }
    const path = this.bezierCurveTo(initPos, finishPosition, opts);
    const nutPoints = path.map((p) => new nut.Point(p.x, p.y));
    await nut.mouse.move(nutPoints);
  }

  /**
   * Generate the points of a human-like path between two positions.
   *
   * The path always starts exactly on `initPos` and ends exactly on `finPos`.
   * Each call produces a different curve.
   *
   * @param initPos - Start of the path.
   * @param finPos - End of the path.
   * @param opts - Curve options.
   * @returns `opts.steps + 1` points (101 by default).
   */
  bezierCurveTo(
    initPos: Point,
    finPos: Point,
    opts: BezierMouseOptions = {}
  ): Point[] {
    const curve = this.cubicBezierCurve(initPos, finPos, opts);
    const steps = opts.steps || 100;
    const ease = resolveEasing(opts.easing);
    const points: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      // Pin the ends so the path starts and finishes exactly on target even
      // if a custom easing function doesn't quite return 0 and 1.
      const t = i === 0 ? 0 : i === steps ? 1 : min(1, max(0, ease(i / steps)));
      const { x, y } = curve.get(t);
      points.push({ x, y });
    }
    return points;
  }

  /**
   * Generate a human-like path with timing: each point carries the delay to
   * wait before moving to it. Use this when you drive the mouse yourself
   * (Playwright, Puppeteer, ...) and need the pacing as well as the shape.
   *
   * Points are spaced with `"easeInOut"` easing unless `opts.easing` says
   * otherwise, so the cursor accelerates and then slows into the target. The
   * delays vary slightly from step to step and add up to `opts.duration`.
   *
   * @example
   * ```ts
   * import { setTimeout as sleep } from "node:timers/promises";
   *
   * for (const point of bezMouse.timedCurveTo(from, to)) {
   *   await sleep(point.delay);
   *   await page.mouse.move(point.x, point.y);
   * }
   * ```
   *
   * @param initPos - Start of the path.
   * @param finPos - End of the path.
   * @param opts - Curve and timing options.
   * @returns `opts.steps + 1` timed points (101 by default).
   */
  timedCurveTo(
    initPos: Point,
    finPos: Point,
    opts: TimedPathOptions = {}
  ): TimedPoint[] {
    const points = this.bezierCurveTo(initPos, finPos, {
      ...opts,
      easing: opts.easing ?? "easeInOut",
    });
    const distance = hypot(finPos.x - initPos.x, finPos.y - initPos.y);
    const duration = max(0, opts.duration ?? estimateDuration(distance));

    // One weight per step (the first point has nothing to wait for), scaled
    // so that the delays add up to exactly `duration`.
    const weights = points
      .slice(1)
      .map(() =>
        utils.randint(100 - DELAY_JITTER_PERCENT, 100 + DELAY_JITTER_PERCENT)
      );
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    return points.map((point, i) => ({
      ...point,
      delay: i === 0 ? 0 : (weights[i - 1] / totalWeight) * duration,
    }));
  }

  /**
   * Build the underlying random cubic Bezier curve between two positions, as
   * a {@link https://pomax.github.io/bezierjs/ | bezier-js} `Bezier` object.
   * Useful if you want to sample or measure the curve yourself.
   *
   * @param initPos - Start of the curve.
   * @param finPos - End of the curve.
   * @param opts - Curve options.
   */
  cubicBezierCurve(
    initPos: Point,
    finPos: Point,
    opts: BezierMouseOptions = {}
  ): Bezier {
    const cntlPt1 = this.getBezierControlPoint(initPos, finPos, opts);
    const cntlPt2 = this.getBezierControlPoint(initPos, finPos, opts);
    return new Bezier([initPos, cntlPt1, cntlPt2, finPos]);
  }

  /**
   * Compute one pseudo-random control point for a curve between two
   * positions. A cubic curve uses two of these.
   *
   * @param initPos - Start of the curve.
   * @param finPos - End of the curve.
   * @param opts - Curve options (`deviation` and `flip` apply).
   */
  getBezierControlPoint(
    initPos: Point,
    finPos: Point,
    opts: BezierMouseOptions = {}
  ): Point {
    const { deviation = 20, flip = false } = opts;
    const deltaX = abs(ceil(finPos.x) - ceil(initPos.x));
    const deltaY = abs(ceil(finPos.y) - ceil(initPos.y));
    // Deviation scales with the distance travelled on each axis. Floor each
    // axis at a fraction of the other so that horizontal and vertical moves
    // (where one delta is 0) still curve instead of being a straight line.
    const spreadX = max(deltaX, deltaY * MIN_CROSS_AXIS_SPREAD);
    const spreadY = max(deltaY, deltaX * MIN_CROSS_AXIS_SPREAD);
    const randDeviation = () => utils.randint(deviation / 2, deviation);
    const refPointX = flip ? initPos.x : finPos.x;
    const refPointY = flip ? initPos.y : finPos.y;
    return {
      x: refPointX + utils.choice([-1, 1]) * spreadX * 0.01 * randDeviation(),
      y: refPointY + utils.choice([-1, 1]) * spreadY * 0.01 * randDeviation(),
    };
  }
}
