import type { ClickType, MouseDriver, Point } from "./types.js";

/**
 * The slice of the nut-js API this library uses. Declared structurally so
 * that any compatible build works (`@nut-tree-fork/nut-js`, the original
 * `@nut-tree/nut-js`, or another fork) without any of them being a
 * compile-time dependency.
 */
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

async function loadNutJs(): Promise<NutJsLike> {
  for (const load of NUT_JS_LOADERS) {
    try {
      const mod = (await load()) as NutJsLike & { default?: NutJsLike };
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
      "Install it with: npm install @nut-tree-fork/nut-js " +
      "(or pass your own `driver` to the BezierMouse constructor)"
  );
}

/**
 * Wrap a nut-js module as a {@link MouseDriver}. Use this to choose the
 * nut-js build yourself rather than letting the library find one:
 *
 * @example
 * ```ts
 * import * as nut from "@nut-tree-fork/nut-js";
 *
 * const bezMouse = new BezierMouse({ driver: createNutJsDriver(nut, 200) });
 * ```
 *
 * @param nut - The imported nut-js module.
 * @param mouseSpeed - If given, sets nut-js's `mouse.config.mouseSpeed`.
 */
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

/** Find an installed nut-js build and wrap it as a driver. */
export async function loadNutJsDriver(mouseSpeed: number): Promise<MouseDriver> {
  return createNutJsDriver(await loadNutJs(), mouseSpeed);
}
