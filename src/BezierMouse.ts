import { Bezier } from "bezier-js";
import utils from "./utils.js";
import type { Point, BezierMouseOptions, ClickType } from "./types.js";

const { abs, ceil, max } = Math;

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
    const LUT = curve.getLUT(opts.steps || 100);
    return LUT.map((point) => ({ x: point.x, y: point.y }));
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
