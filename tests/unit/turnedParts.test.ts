import { describe, expect, it } from "vitest";
import nutcracker from "@/lib/lessons/nutcracker";
import { inches } from "@/lib/lessons/sceneChecks";
import { dotList, templateHeight, templateWidth, type TurnedDot } from "@/lib/lessons/turnedParts";
import type { LessonStep } from "@/lib/lessons/types";
import type { WorkplaneShape } from "@/types/layerling";

/*
 * "Start from a shape" in the Nutcracker lesson: turned parts drawn as a Vase, dot by dot.
 * The scenes hold vases the way the editor stores them: the frame (width, height) in mm and the
 * drawn profile as [height 0..1, radius 0..1] points from the bottom.
 */

let nextId = 0;
function vase(dots: TurnedDot[], at: { x?: number; y?: number } = {}, extra: Record<string, unknown> = {}): WorkplaneShape {
  nextId += 1;
  const H = Math.max(...dots.map((dot) => dot.h));
  const R = Math.max(...dots.map((dot) => dot.r));
  return {
    id: `v${nextId}`, name: `Vase ${nextId}`, kind: "vase", color: "#cccccc",
    x: inches(at.x ?? 0), z: 0, elevation: inches(at.y ?? 0),
    width: inches(2 * R), depth: inches(2 * R), size: inches(2 * R), height: inches(H), rotation: 0,
    vase: { profile: "gezeichnet", body: "voll", profilePoints: dots.map((dot) => [dot.h / H, dot.r / R]), ...extra } as WorkplaneShape["vase"],
  };
}
const fresh = (at: { x?: number; y?: number } = {}) => vase([{ r: 1, h: 0 }, { r: 1, h: 7 }], at, { profile: "flasche", profilePoints: null });

function step(id: string): LessonStep {
  for (const section of nutcracker.sections) {
    const steps = [...(section.steps ?? []), ...(section.choices ?? []).flatMap((choice) => choice.steps), ...(section.after ?? [])];
    const found = steps.find((entry) => entry.id === id);
    if (found) return found;
  }
  throw new Error(`no step ${id}`);
}
const run = (id: string, shapes: WorkplaneShape[]) => step(id).check!({ shapes });
const choice = (section: string, id: string) => nutcracker.sections.find((entry) => entry.id === section)!.choices!.find((entry) => entry.id === id)!;
const dotsOf = (section: string, id: string): TurnedDot[] => {
  // The draw step lists the dots in mm; read them back from the template through the figure.
  const draw = choice(section, id).steps.find((entry) => entry.id.endsWith("-draw"))!;
  const profile = draw.figure!.parts.at(-1)!.profile!;
  return profile.map(([r, h]) => ({ r, h }));
};

describe("Turned parts (start from a shape)", () => {
  it("offers turned choices for the base, legs, body, head, hair and hat", () => {
    const turned = (section: string) => nutcracker.sections.find((entry) => entry.id === section)!.choices!.filter((entry) => entry.label.startsWith("Turned:")).length;
    expect(turned("base")).toBe(2);
    expect(turned("legs")).toBe(3);
    expect(turned("body")).toBe(4);
    expect(turned("head")).toBe(3);
    expect(turned("hair")).toBe(2);
    expect(turned("hat")).toBe(4);
  });

  it("passes every template drawn exactly as listed (none overhangs or breaks its own rules)", () => {
    for (const section of nutcracker.sections) {
      for (const entry of section.choices ?? []) {
        if (!entry.label.startsWith("Turned:")) continue;
        const draw = entry.steps.find((candidate) => candidate.id.endsWith("-draw"))!;
        const result = draw.check!({ shapes: [vase(dotsOf(section.id, entry.id))] });
        expect(result, `${section.id} ${entry.id}: ${result.message}`).toEqual({ ok: true, message: undefined });
      }
    }
  });

  it("lists every dot to type, bottom first, in millimetres", () => {
    const lines = dotList({ id: "t", label: "T", blurb: "", dots: [{ r: 2, h: 0 }, { r: 1.5, h: 0.5, corner: true }, { r: 1.7, h: 1 }] }).split("\n");
    expect(lines).toEqual(["Dot 1 (bottom): Radius 51 mm, Height 0 mm", "Dot 2: Radius 38 mm, Height 13 mm, then click Corner", "Dot 3 (top): Radius 43 mm, Height 25 mm"]);
    expect(templateHeight({ id: "t", label: "T", blurb: "", dots: [{ r: 2, h: 0 }, { r: 1, h: 1 }] })).toBe(1);
    expect(templateWidth({ id: "t", label: "T", blurb: "", dots: [{ r: 2, h: 0 }, { r: 1, h: 1 }] })).toBe(4);
  });

  it("asks for a vase, then for the drawing, then passes the drawn base", () => {
    expect(run("base-pedestal-vase", []).ok).toBe(false);
    expect(run("base-pedestal-vase", [fresh()]).ok).toBe(true);
    expect(run("base-pedestal-vase", [vase(dotsOf("base", "turned-pedestal"), {}, { body: "hohl" })]).message).toMatch(/Solid/);
    expect(run("base-pedestal-draw", [fresh()]).message).toMatch(/Draw the vase/);
    expect(run("base-pedestal-draw", [vase(dotsOf("base", "turned-pedestal"))]).ok).toBe(true);
  });

  it("lets the student change the shape, within reach of the template's size", () => {
    const mine = dotsOf("base", "turned-pedestal").map((dot, index) => (index === 2 ? { ...dot, r: dot.r - 0.15 } : dot));
    expect(run("base-pedestal-draw", [vase(mine)]).ok).toBe(true);
    const tooTall = dotsOf("base", "turned-pedestal").map((dot) => ({ ...dot, h: dot.h * 2.5 }));
    expect(run("base-pedestal-draw", [vase(tooTall)]).message).toMatch(/tall/);
  });

  it("finds a side that widens too fast going up", () => {
    const overhang = [{ r: 1, h: 0 }, { r: 1, h: 1 }, { r: 0.9, h: 2 }, { r: 1.15, h: 2.1 }, { r: 0.7, h: 2.75 }];
    expect(run("body-jacket-draw", [vase(overhang)]).message).toMatch(/mid-air/);
  });

  it("stands turned legs on the base and pairs them as mirror images", () => {
    const base = vase(dotsOf("base", "turned-domed"));
    const top = inches(Math.max(...dotsOf("base", "turned-domed").map((dot) => dot.h))) / 25.4;
    const leg = dotsOf("legs", "turned-riding");
    expect(run("leg-riding-place", [base, vase(leg, { x: -0.5 })]).ok).toBe(false);
    expect(run("leg-riding-place", [base, vase(leg, { x: -0.5, y: top })]).ok).toBe(true);
    expect(run("leg-riding-mirror", [base, vase(leg, { x: -0.5, y: top })]).ok).toBe(false);
    expect(run("leg-riding-mirror", [base, vase(leg, { x: -0.5, y: top }), vase(leg, { x: 0.5, y: top })]).ok).toBe(true);
  });

  it("makes the jacket cover both legs", () => {
    const base = vase(dotsOf("base", "turned-domed"));
    const leg = dotsOf("legs", "turned-riding");
    const legs = [vase(leg, { x: -0.5, y: 0.9 }), vase(leg, { x: 0.5, y: 0.9 })];
    const narrow = dotsOf("body", "turned-jacket").map((dot, index) => (index === 0 ? { ...dot, r: 0.6 } : dot));
    expect(run("body-jacket-draw", [base, ...legs, vase(narrow, { y: 3.65 })]).message).toMatch(/cover the tops of both legs/);
    expect(run("body-jacket-draw", [base, ...legs, vase(dotsOf("body", "turned-jacket"), { y: 3.65 })]).ok).toBe(true);
  });
});
