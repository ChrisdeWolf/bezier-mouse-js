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

export class BezierMouse {
  private mouseSpeed: number;
  private nutJsModule: NutJsModule | null = null;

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

  bezierCurveTo(
    initPos: Point,
    finPos: Point,
    opts: BezierMouseOptions = {}
  ): Point[] {
    const curve = this.cubicBezierCurve(initPos, finPos, opts);
    const LUT = curve.getLUT(opts.steps || 100);
    return LUT.map((point) => ({ x: point.x, y: point.y }));
  }

  cubicBezierCurve(
    initPos: Point,
    finPos: Point,
    opts: BezierMouseOptions = {}
  ): Bezier {
    const cntlPt1 = this.getBezierControlPoint(initPos, finPos, opts);
    const cntlPt2 = this.getBezierControlPoint(initPos, finPos, opts);
    return new Bezier([initPos, cntlPt1, cntlPt2, finPos]);
  }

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
