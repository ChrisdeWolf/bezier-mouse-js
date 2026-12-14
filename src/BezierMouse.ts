import { Bezier } from "bezier-js";
import utils from "./utils.js";
import { loadNutJsDriver } from "./nutJsDriver.js";
import type {
  Point,
  BezierMouseOptions,
  ClickType,
  Easing,
  EasingFunction,
  TimedPathOptions,
  TimedPoint,
  MouseDriver,
  BezierMouseConfig,
} from "./types.js";

const { abs, ceil, hypot, log2, max, min } = Math;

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

// Without preciseClick, land up to this many pixels off target on each axis.
const MAX_LANDING_OFFSET = 4;

// Minimum share of one axis' travel that the other axis may deviate by.
const MIN_CROSS_AXIS_SPREAD = 0.25;

/**
 * Generates human-like mouse paths along cubic Bezier curves.
 *
 * The curve methods ({@link BezierMouse.bezierCurveTo},
 * {@link BezierMouse.cubicBezierCurve}, {@link BezierMouse.getBezierControlPoint})
 * are pure math and work anywhere. The mouse-control methods
 * ({@link BezierMouse.move}, {@link BezierMouse.moveAndClick},
 * {@link BezierMouse.moveAndDoubleClick}) drive a real cursor: through nut-js
 * by default, or through any {@link MouseDriver} passed to the constructor.
 *
 * @example
 * ```ts
 * const bezMouse = new BezierMouse();
 * const points = bezMouse.bezierCurveTo({ x: 100, y: 100 }, { x: 700, y: 700 });
 * ```
 */
export class BezierMouse {
  private mouseSpeed: number;
  private driver: MouseDriver | null;

  /**
   * @param config - A {@link BezierMouseConfig}, or just the mouse speed.
   *
   * @example
   * ```ts
   * new BezierMouse();                 // nut-js, default speed
   * new BezierMouse(250);              // nut-js, custom speed
   * new BezierMouse({ driver });       // your own mouse driver
   * ```
   */
  constructor(config: number | BezierMouseConfig = {}) {
    const { mouseSpeed = 100, driver = null } =
      typeof config === "number" ? { mouseSpeed: config } : config;
    this.mouseSpeed = mouseSpeed;
    this.driver = driver;
  }

  private async getDriver(): Promise<MouseDriver> {
    if (!this.driver) {
      this.driver = await loadNutJsDriver(this.mouseSpeed);
    }
    return this.driver;
  }

  /**
   * Move the cursor along a Bezier curve, then click. Uses nut-js unless a driver was given.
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
    const driver = await this.getDriver();
    await this.move(initPos, finPos, opts);
    await driver.click(clickType);
  }

  /**
   * Move the cursor along a Bezier curve, then double-click. Uses nut-js unless a driver was given.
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
    const driver = await this.getDriver();
    await this.move(initPos, finPos, opts);
    await driver.doubleClick(clickType);
  }

  /**
   * Move the cursor along a Bezier curve without clicking. Uses nut-js unless a driver was given.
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
    const driver = await this.getDriver();
    let finishPosition = finPos;
    if (!opts.preciseClick) {
      finishPosition = {
        x: finPos.x + utils.randint(0, MAX_LANDING_OFFSET),
        y: finPos.y + utils.randint(0, MAX_LANDING_OFFSET),
      };
    }
    await driver.move(this.bezierCurveTo(initPos, finishPosition, opts));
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
