/** A screen coordinate, in pixels. */
export interface Point {
  x: number;
  y: number;
}

/**
 * Maps progress through the move (`0` to `1`) to progress along the curve
 * (`0` to `1`). Must return `0` for `0` and `1` for `1`.
 */
export type EasingFunction = (t: number) => number;

/**
 * How points are spaced along the curve. When each point is given the same
 * amount of time, the spacing is the cursor's speed profile:
 *
 * - `"linear"` — evenly spaced: constant speed.
 * - `"easeIn"` — starts slow, ends fast.
 * - `"easeOut"` — starts fast, ends slow.
 * - `"easeInOut"` — accelerates away from the start and decelerates into the
 *   target, the way a hand does (a minimum-jerk profile).
 * - a custom {@link EasingFunction}.
 */
export type Easing =
  | "linear"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | EasingFunction;

/** Options controlling the shape of a generated curve. */
export interface BezierMouseOptions {
  /**
   * How far the curve may bow away from a straight line, as a percentage of
   * the distance travelled. Larger values give a more pronounced curve.
   * @defaultValue 20
   */
  deviation?: number;
  /**
   * Anchor the control points around the start position instead of the end
   * position, which moves the bend towards the start of the path.
   * @defaultValue false
   */
  flip?: boolean;
  /**
   * Number of segments in the path. The returned path has `steps + 1` points.
   * @defaultValue 100
   */
  steps?: number;
  /**
   * How points are spaced along the curve.
   * @defaultValue `"linear"` (`"easeInOut"` for {@link BezierMouse.timedCurveTo})
   */
  easing?: Easing;
  /**
   * Finish exactly on the requested position. When `false`, mouse-control
   * methods land a few pixels off target, as a human would.
   * @defaultValue false
   */
  preciseClick?: boolean;
}

/** Options for {@link BezierMouse.timedCurveTo}. */
export interface TimedPathOptions extends BezierMouseOptions {
  /**
   * Total time the move should take, in milliseconds. Defaults to an estimate
   * based on the distance: longer moves take longer, but not proportionally.
   */
  duration?: number;
}

/** A point on a path, with how long to wait before moving to it. */
export interface TimedPoint extends Point {
  /** Milliseconds to wait before moving to this point. `0` for the first. */
  delay: number;
}

/** Which mouse button to press. */
export type ClickType = "LEFT" | "MIDDLE" | "RIGHT";
