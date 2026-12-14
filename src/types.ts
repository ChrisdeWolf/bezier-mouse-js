/** A screen coordinate, in pixels. */
export interface Point {
  x: number;
  y: number;
}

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
   * Finish exactly on the requested position. When `false`, mouse-control
   * methods land a few pixels off target, as a human would.
   * @defaultValue false
   */
  preciseClick?: boolean;
}

/** Which mouse button to press. */
export type ClickType = "LEFT" | "MIDDLE" | "RIGHT";
