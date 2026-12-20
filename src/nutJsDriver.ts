import type { ClickType, MouseDriver, Point } from "./types.js";

export interface NutJsLike {
  mouse: {
    config: { mouseSpeed: number };
    move(path: Point[] | Promise<Point[]>): Promise<unknown>;
    click(button: any): Promise<unknown>;
    doubleClick(button: any): Promise<unknown>;
  };
  Button: Record<ClickType, any>;
  Point: new (x: number, y: number) => Point;
}

const NUT_JS_LOADERS: Array<() => Promise<unknown>> = [
  // @ts-ignore optional peer dependency
  () => import("@nut-tree-fork/nut-js"),
  // @ts-ignore optional peer dependency
  () => import("@nut-tree/nut-js"),
];

function isModuleNotFound(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === "ERR_MODULE_NOT_FOUND" || code === "MODULE_NOT_FOUND";
}

async function loadNutJs(): Promise<NutJsLike> {
  for (const load of NUT_JS_LOADERS) {
    try {
      const mod = (await load()) as NutJsLike & { default?: NutJsLike };
      return mod.mouse ? mod : (mod.default ?? mod);
    } catch (err) {
      if (!isModuleNotFound(err)) throw err;
    }
  }
  throw new Error(
    "bezier-mouse-js: @nut-tree/nut-js is required for mouse control methods. " +
      "Install it with: npm install @nut-tree-fork/nut-js " +
      "(or pass your own `driver` to the BezierMouse constructor)"
  );
}

/** Wrap a nut-js module as a {@link MouseDriver}. */
export function createNutJsDriver(
  nut: NutJsLike,
  mouseSpeed?: number
): MouseDriver {
  if (mouseSpeed !== undefined) nut.mouse.config.mouseSpeed = mouseSpeed;
  return {
    move: (path) => nut.mouse.move(path.map((p) => new nut.Point(p.x, p.y))),
    click: (button) => nut.mouse.click(nut.Button[button]),
    doubleClick: (button) => nut.mouse.doubleClick(nut.Button[button]),
  };
}

export async function loadNutJsDriver(mouseSpeed: number): Promise<MouseDriver> {
  return createNutJsDriver(await loadNutJs(), mouseSpeed);
}
