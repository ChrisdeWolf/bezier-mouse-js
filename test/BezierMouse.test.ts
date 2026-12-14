import { describe, it, beforeEach, afterEach } from "node:test";
import * as chai from "chai";
import sinon from "sinon";
import sinonChai from "sinon-chai";
import { BezierMouse } from "../src/BezierMouse.js";
import utils from "../src/utils.js";

const { expect } = chai;
chai.use(sinonChai);

function createNutJsMock() {
  return {
    mouse: {
      move: sinon.stub().resolves(),
      click: sinon.stub().resolves(),
      doubleClick: sinon.stub().resolves(),
      config: { mouseSpeed: 100 },
    },
    Button: { LEFT: 0, MIDDLE: 1, RIGHT: 2 } as Record<string, number>,
    Point: class {
      constructor(
        public x: number,
        public y: number,
      ) {}
    },
    Region: class {
      constructor(
        public left: number,
        public top: number,
        public width: number,
        public height: number,
      ) {}
    },
    randomPointIn: sinon.stub().resolves({ x: 605, y: 605 }),
  };
}

describe("BezierMouse", () => {
  let bezMouse: BezierMouse;
  let initPos: { x: number; y: number };
  let finPos: { x: number; y: number };

  beforeEach(() => {
    bezMouse = new BezierMouse();
    initPos = { x: 100, y: 100 };
    finPos = { x: 600, y: 600 };
  });

  describe("moveAndClick", () => {
    let mockNut: ReturnType<typeof createNutJsMock>;

    beforeEach(() => {
      mockNut = createNutJsMock();
      (bezMouse as any).getNutJs = sinon.stub().resolves(mockNut);
    });

    it("moves the mouse to position", async () => {
      await bezMouse.moveAndClick(initPos, finPos);
      expect(mockNut.mouse.move).to.have.been.calledOnce;
    });

    it("then clicks (default LEFT click)", async () => {
      await bezMouse.moveAndClick(initPos, finPos);
      expect(mockNut.mouse.click).to.have.been.calledWith(mockNut.Button.LEFT);
    });

    it("can use a different button to click", async () => {
      await bezMouse.moveAndClick(initPos, finPos, "RIGHT");
      expect(mockNut.mouse.click).to.have.been.calledWith(mockNut.Button.RIGHT);
    });
  });

  describe("moveAndDoubleClick", () => {
    let mockNut: ReturnType<typeof createNutJsMock>;

    beforeEach(() => {
      mockNut = createNutJsMock();
      (bezMouse as any).getNutJs = sinon.stub().resolves(mockNut);
    });

    it("moves the mouse to position", async () => {
      await bezMouse.moveAndDoubleClick(initPos, finPos);
      expect(mockNut.mouse.move).to.have.been.calledOnce;
    });

    it("then double-clicks (default LEFT click)", async () => {
      await bezMouse.moveAndDoubleClick(initPos, finPos);
      expect(mockNut.mouse.doubleClick).to.have.been.calledWith(
        mockNut.Button.LEFT,
      );
    });

    it("can use a different button to click", async () => {
      await bezMouse.moveAndDoubleClick(initPos, finPos, "RIGHT");
      expect(mockNut.mouse.doubleClick).to.have.been.calledWith(
        mockNut.Button.RIGHT,
      );
    });
  });

  describe("move", () => {
    let mockNut: ReturnType<typeof createNutJsMock>;
    let randintSpy: sinon.SinonStub;

    beforeEach(() => {
      mockNut = createNutJsMock();
      (bezMouse as any).getNutJs = sinon.stub().resolves(mockNut);
      randintSpy = sinon.stub(utils, "randint").returns(3);
    });

    afterEach(() => {
      randintSpy.restore();
    });

    it("uses nut-js mouse movement to move the mouse along the generated bezier curve", async () => {
      await bezMouse.move(initPos, finPos);
      expect(mockNut.mouse.move).to.have.been.calledOnce;
    });

    it("by default applies a slightly random deviation to the finish position", async () => {
      await bezMouse.move(initPos, finPos);
      expect(utils.randint).to.have.callCount(6);
    });

    it("can use exact finish position coordinates by passing opts.preciseClick", async () => {
      await bezMouse.move(initPos, finPos, { preciseClick: true });
      expect(utils.randint).to.have.callCount(4);
    });
  });

  describe("bezierCurveTo", () => {
    beforeEach(() => {
      sinon.stub(bezMouse, "getBezierControlPoint").returns({ x: 12, y: 12 });
    });

    afterEach(() => {
      (bezMouse.getBezierControlPoint as sinon.SinonStub).restore();
    });

    it("uses the generated bezier curve to create a Lookup Table (LUT) of Points on that curve (default is 100 points)", () => {
      const points = bezMouse.bezierCurveTo(initPos, finPos);
      expect(points).to.have.lengthOf(101);
    });

    it("if opts.steps provided, the LUT will contain steps+1 coordinates representing the coordinates from t=0 to t=1 at interval 1/steps", () => {
      const points = bezMouse.bezierCurveTo(initPos, finPos, { steps: 2 });
      expect(points).to.eql([
        { x: 100, y: 100 },
        { x: 96.5, y: 96.5 },
        { x: 600, y: 600 },
      ]);
    });
  });

  describe("easing", () => {
    // A straight diagonal, so distance along the path is easy to reason about.
    const straight = (opts = {}) => {
      const stub = sinon.stub(bezMouse, "getBezierControlPoint");
      stub.onFirstCall().returns({ x: 200, y: 200 });
      stub.onSecondCall().returns({ x: 300, y: 300 });
      try {
        return bezMouse.bezierCurveTo({ x: 0, y: 0 }, { x: 300, y: 300 }, opts);
      } finally {
        stub.restore();
      }
    };
    const gaps = (points: { x: number; y: number }[]) =>
      points.slice(1).map((p, i) => p.x - points[i].x);

    it("defaults to evenly spaced points (linear)", () => {
      expect(straight({ steps: 4 })).to.eql(straight({ steps: 4, easing: "linear" }));
    });

    it("easeInOut bunches points at both ends and spreads them in the middle", () => {
      const g = gaps(straight({ steps: 10, easing: "easeInOut" }));
      expect(g[0]).to.be.lessThan(g[5]);
      expect(g[9]).to.be.lessThan(g[5]);
    });

    it("easeIn starts slow, easeOut ends slow", () => {
      const easeIn = gaps(straight({ steps: 10, easing: "easeIn" }));
      const easeOut = gaps(straight({ steps: 10, easing: "easeOut" }));
      expect(easeIn[0]).to.be.lessThan(easeIn[9]);
      expect(easeOut[9]).to.be.lessThan(easeOut[0]);
    });

    it("accepts a custom easing function", () => {
      const points = straight({ steps: 2, easing: () => 0.25 });
      expect(points[1]).to.eql(straight({ steps: 4 })[1]);
    });

    it("always starts and ends exactly on target, whatever the easing returns", () => {
      for (const easing of ["easeIn", "easeOut", "easeInOut", () => 7] as const) {
        const points = straight({ steps: 5, easing });
        expect(points[0]).to.eql({ x: 0, y: 0 });
        expect(points[5]).to.eql({ x: 300, y: 300 });
      }
    });

    it("rejects an unknown easing name", () => {
      expect(() => straight({ easing: "bouncy" as any })).to.throw(/unknown easing "bouncy"/);
    });
  });

  describe("timedCurveTo", () => {
    const total = (points: { delay: number }[]) =>
      points.reduce((sum, p) => sum + p.delay, 0);

    it("returns steps+1 points, each with a delay", () => {
      const points = bezMouse.timedCurveTo(initPos, finPos, { steps: 20 });
      expect(points).to.have.lengthOf(21);
      for (const p of points) expect(p).to.have.all.keys("x", "y", "delay");
    });

    it("has no delay before the first point", () => {
      expect(bezMouse.timedCurveTo(initPos, finPos)[0].delay).to.equal(0);
    });

    it("delays add up to opts.duration", () => {
      const points = bezMouse.timedCurveTo(initPos, finPos, { duration: 1234 });
      expect(total(points)).to.be.closeTo(1234, 1e-6);
    });

    it("varies the delay from step to step", () => {
      const delays = bezMouse.timedCurveTo(initPos, finPos).slice(1).map((p) => p.delay);
      expect(new Set(delays).size).to.be.greaterThan(1);
    });

    it("by default takes longer for longer moves, but less than proportionally", () => {
      const short = total(bezMouse.timedCurveTo({ x: 0, y: 0 }, { x: 100, y: 0 }));
      const long = total(bezMouse.timedCurveTo({ x: 0, y: 0 }, { x: 1000, y: 0 }));
      expect(long).to.be.greaterThan(short);
      expect(long).to.be.lessThan(short * 10);
    });

    it("uses easeInOut spacing unless told otherwise", () => {
      const spy = sinon.spy(bezMouse, "bezierCurveTo");
      bezMouse.timedCurveTo(initPos, finPos);
      bezMouse.timedCurveTo(initPos, finPos, { easing: "linear" });
      expect(spy.firstCall.args[2]).to.include({ easing: "easeInOut" });
      expect(spy.secondCall.args[2]).to.include({ easing: "linear" });
      spy.restore();
    });

    it("starts and ends exactly on the requested points", () => {
      const points = bezMouse.timedCurveTo(initPos, finPos);
      expect(points[0]).to.include(initPos);
      expect(points[points.length - 1]).to.include(finPos);
    });
  });

  describe("cubicBezierCurve", () => {
    beforeEach(() => {
      sinon.stub(bezMouse, "getBezierControlPoint").returns({ x: 12, y: 12 });
    });

    afterEach(() => {
      (bezMouse.getBezierControlPoint as sinon.SinonStub).restore();
    });

    it("properly generates a random cubic bezier curve", () => {
      const curve = bezMouse.cubicBezierCurve(initPos, finPos);
      expect(curve.points).to.eql([
        initPos,
        { x: 12, y: 12 },
        { x: 12, y: 12 },
        finPos,
      ]);
    });
  });

  describe("getBezierControlPoint", () => {
    let choiceStub: sinon.SinonStub;
    let randintStub: sinon.SinonStub;

    beforeEach(() => {
      choiceStub = sinon.stub(utils, "choice").returns(0.6);
      randintStub = sinon.stub(utils, "randint").returns(16);
    });

    afterEach(() => {
      choiceStub.restore();
      randintStub.restore();
    });

    it("returns a pseudo-random bezier control point based on the initial/end positions and the deviation", () => {
      const point = bezMouse.getBezierControlPoint(initPos, finPos);
      expect(point).to.eql({ x: 648, y: 648 });
    });

    it("default deviation is 20", () => {
      bezMouse.getBezierControlPoint(initPos, finPos);
      expect(utils.randint).to.have.been.calledWithExactly(10, 20);
    });

    it("custom deviation can be passed in options", () => {
      bezMouse.getBezierControlPoint(initPos, finPos, { deviation: 100 });
      expect(utils.randint).to.have.been.calledWithExactly(50, 100);
    });

    it("can flip the reference point of the curve in options to use initPos (by default uses finPos)", () => {
      const point = bezMouse.getBezierControlPoint(initPos, finPos, {
        flip: true,
      });
      expect(point).to.eql({ x: 148, y: 148 });
    });
  });

  describe("axis-aligned moves", () => {
    const isStraight = (points: { x: number; y: number }[], axis: "x" | "y") =>
      points.every((p) => p[axis] === points[0][axis]);

    it("still curves a purely horizontal move", () => {
      const points = bezMouse.bezierCurveTo({ x: 100, y: 300 }, { x: 900, y: 300 });
      expect(isStraight(points, "y")).to.equal(false);
    });

    it("still curves a purely vertical move", () => {
      const points = bezMouse.bezierCurveTo({ x: 300, y: 100 }, { x: 300, y: 900 });
      expect(isStraight(points, "x")).to.equal(false);
    });

    it("starts and ends exactly on the requested points", () => {
      const points = bezMouse.bezierCurveTo({ x: 100, y: 300 }, { x: 900, y: 300 });
      expect(points[0]).to.eql({ x: 100, y: 300 });
      expect(points[points.length - 1]).to.eql({ x: 900, y: 300 });
    });
  });

  // Neither nut-js package is a dev dependency, so these exercise the real
  // loader rather than a stub.
  describe("when @nut-tree/nut-js is not installed", () => {
    it("moveAndClick throws a clear error", async () => {
      try {
        await bezMouse.moveAndClick(initPos, finPos);
        expect.fail("should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("@nut-tree/nut-js is required");
      }
    });

    it("moveAndDoubleClick throws a clear error", async () => {
      try {
        await bezMouse.moveAndDoubleClick(initPos, finPos);
        expect.fail("should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("@nut-tree/nut-js is required");
      }
    });

    it("move throws a clear error", async () => {
      try {
        await bezMouse.move(initPos, finPos);
        expect.fail("should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("@nut-tree/nut-js is required");
      }
    });

    it("pure math methods still work without nut-js", () => {
      const point = bezMouse.getBezierControlPoint(initPos, finPos);
      expect(point).to.have.property("x");
      expect(point).to.have.property("y");
    });
  });
});
