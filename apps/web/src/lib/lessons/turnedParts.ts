import { fail, inches, pass, solids, type Part } from "@/lib/lessons/sceneChecks";
import type { CheckResult, FigurePart, LessonScene, LessonStep, StepFigure } from "@/lib/lessons/types";

/**
 * "Start from a shape": turned parts, made like wood on a lathe. The student drags a Vase onto the
 * workplane and draws half its side in the vase's drawing window (Draw the vase, Body form tab),
 * dot by dot, from a template the lesson shows. The template is only a picture and a list of dots:
 * the student places every dot, so they still build the part themselves, then change it to make it
 * their own. Any lesson can use these steps (Nutcracker first; Kokeshi can share them).
 */

/** One dot of a template, in inches: its radius (half the width) and its height above the part's bottom. */
export type TurnedDot = { r: number; h: number; corner?: boolean };

export type TurnedTemplate = {
  id: string;
  label: string;
  blurb: string;
  /** Dots from the bottom (dot 1) to the top. */
  dots: TurnedDot[];
};

const MM = 25.4;
const mm = (value: number) => Math.round(value * MM);

export const templateHeight = (t: TurnedTemplate) => Math.max(...t.dots.map((dot) => dot.h));
export const templateWidth = (t: TurnedTemplate) => 2 * Math.max(...t.dots.map((dot) => dot.r));

/** The template as a front-view picture part (inches), its bottom centre at x, y. */
export function turnedFigure(t: TurnedTemplate, x: number, y: number, state: FigurePart["state"] = "new", dots = false): FigurePart {
  return { shape: "profile", x, y, w: templateWidth(t), h: templateHeight(t), state, profile: t.dots.map((dot) => [dot.r, dot.h]), dots };
}

/** The dots to type, one line each, in the drawing window's millimetres. */
export function dotList(t: TurnedTemplate) {
  return t.dots.map((dot, index) => {
    const name = index === 0 ? "Dot 1 (bottom)" : index === t.dots.length - 1 ? `Dot ${index + 1} (top)` : `Dot ${index + 1}`;
    return `${name}: Radius ${mm(dot.r)} mm, Height ${mm(dot.h)} mm${dot.corner ? ", then click Corner" : ""}`;
  }).join("\n");
}

/* ---------- reading a turned part from the scene ---------- */

type VaseLike = { profile?: string; profilePoints?: number[][] | null; body?: string };

export const vases = (scene: LessonScene) => solids(scene).filter((part) => part.kind === "vase");
const vaseOf = (part: Part) => (part.shape.vase ?? {}) as VaseLike;
export const isDrawn = (part: Part) => vaseOf(part).profile === "gezeichnet" && (vaseOf(part).profilePoints?.length ?? 0) >= 3;
export const isSolid = (part: Part) => (vaseOf(part).body ?? "voll") === "voll";

/** The drawn dots in millimetres, bottom first: [radius, height]. */
export function drawnDots(part: Part): [number, number][] {
  const points = vaseOf(part).profilePoints ?? [];
  const widest = Math.max(0.001, ...points.map((point) => point[1]));
  return points.map((point) => [(point[1] / widest) * (part.w / 2), point[0] * part.h]);
}

/** The vase that best matches a template: drawn ones first, then the closest in size. */
export function findTurned(scene: LessonScene, t: TurnedTemplate, keep: (part: Part) => boolean = () => true) {
  const height = inches(templateHeight(t));
  const width = inches(templateWidth(t));
  return vases(scene).filter(keep).sort((a, b) => {
    const score = (part: Part) => (isDrawn(part) ? 0 : 1000) + Math.abs(part.h - height) + Math.abs(part.w - width);
    return score(a) - score(b);
  })[0] ?? null;
}

/** Where the side widens faster than 45° going up (the printer would print in mid-air), in mm up, or null. */
export function overhangAt(part: Part) {
  const dots = drawnDots(part);
  for (let i = 0; i + 1 < dots.length; i += 1) {
    const [r0, h0] = dots[i];
    const [r1, h1] = dots[i + 1];
    if (r1 - r0 > Math.max(0, h1 - h0) + 0.5) return h0 + part.box.minY;
  }
  return null;
}

const inchText = (mmValue: number) => `${(mmValue / MM).toFixed(2)} in`;

/** Is the turned part drawn, about the template's size, solid and printable? */
export function turnedProblem(part: Part, t: TurnedTemplate, what: string): CheckResult | null {
  const height = inches(templateHeight(t));
  const width = inches(templateWidth(t));
  if (!isSolid(part)) return fail(`In the ${what}'s card, open Form and pattern and set Build to Solid, so it prints as one solid part.`);
  if (!isDrawn(part)) return fail(`Click Draw the vase in the ${what}'s card, then on the Body form tab click Reset and place the dots.`);
  const dots = vaseOf(part).profilePoints?.length ?? 0;
  if (dots < Math.min(4, t.dots.length)) return fail(`Your ${what} has ${dots} dots. Click a dot and press Add point until you have ${t.dots.length}.`);
  if (Math.abs(part.h - height) > Math.max(inches(0.3), height * 0.2)) return fail(`Your ${what} is ${inchText(part.h)} tall. Aim for about ${inchText(height)}: drag the top dot up or down, or type its Height (${mm(templateHeight(t))} mm).`);
  if (Math.abs(part.w - width) > Math.max(inches(0.3), width * 0.2)) return fail(`Your ${what} is ${inchText(part.w)} wide. Aim for about ${inchText(width)}: the widest dot sets the width, so drag it in or out.`);
  const over = overhangAt(part);
  if (over !== null) return fail(`Around ${inchText(over)} up, your ${what} gets wider too fast going up, so the printer would print in mid-air. Move the dot above it inward, or add a dot in between so the side climbs more gently.`);
  return null;
}

/* ---------- the two steps every turned part starts with ---------- */

export type TurnedStepOptions = {
  /** Step ids start with this. */
  id: string;
  /** "base", "leg", "jacket", ...: how the text names the part. */
  what: string;
  template: TurnedTemplate;
  /** The picture: the parts already built (inches), and where this one goes. */
  context: FigurePart[];
  at: { x: number; y: number };
  /** Which vases can be this part (to tell a leg from the body, say). */
  keep?: (part: Part, scene: LessonScene) => boolean;
  /** One more check for this part once it is drawn, e.g. "covers both legs". */
  extra?: (part: Part, scene: LessonScene) => CheckResult | null;
  success?: string;
};

export function turnedSteps(o: TurnedStepOptions): LessonStep[] {
  const t = o.template;
  // The part this step is about; a vase just dragged in (still the library's size) counts too.
  const find = (scene: LessonScene) => findTurned(scene, t, (part) => !o.keep || o.keep(part, scene))
    ?? findTurned(scene, t, (part) => !isDrawn(part))
    ?? findTurned(scene, t);
  const caption = `${t.label}: ${templateWidth(t)} in wide, ${templateHeight(t)} in tall.`;
  // Where it goes on the nutcracker; then the part alone and large, with its dots numbered from the bottom.
  const figure = (dots: boolean): StepFigure => (dots
    ? { parts: [turnedFigure(t, 0, 0, "new", true)], height: templateHeight(t) + 0.3, caption: `${caption} Dot 1 is at the bottom.` }
    : { parts: [...o.context, turnedFigure(t, o.at.x, o.at.y, "new")], caption });
  return [
    {
      id: `${o.id}-vase`,
      title: `Start the ${o.what}`,
      body: `A lathe spins wood while a blade shapes it. Layerling's Vase works the same way: you draw half of the side, and it spins all the way round.\n\nOpen the shape library's Vessels, tubes & transitions and drag a Vase onto an empty spot of the workplane. In its card, open Form and pattern and check that Build says Solid.`,
      skill: "Revolve a profile",
      figure: figure(false),
      check: (scene) => {
        const part = find(scene);
        if (!part) return fail("Drag a Vase from Vessels, tubes & transitions onto the workplane.");
        return isSolid(part) ? pass() : fail("In the vase's card, open Form and pattern and set Build to Solid.");
      },
      didYouKnow: "Nutcrackers and kokeshi dolls are really turned on a lathe, so their parts are round all the way round.",
    },
    {
      id: `${o.id}-draw`,
      title: `Draw the ${o.what}'s side`,
      body: `In the vase's card, click Draw the vase. A window opens over the workplane. On the Body form tab, click Reset: you get 4 dots, dot 1 at the bottom. The window works in millimetres.\n\n${t.dots.length > 4 ? `This shape has ${t.dots.length} dots: click a dot and press Add point to add one after it, until you have ${t.dots.length}.\n\n` : ""}Click each dot and type its Radius (half the width) and Height:\n${dotList(t)}\n\nNow it's yours to change: drag any dot to make the shape your own, and watch the 3D view follow.`,
      skill: "Revolve a profile",
      figure: figure(true),
      check: (scene) => {
        const part = find(scene);
        if (!part) return fail("Drag a Vase onto the workplane first.");
        return turnedProblem(part, t, o.what) ?? o.extra?.(part, scene) ?? pass();
      },
      hint: "Radius is half the width: a dot 24 mm out makes the shape 48 mm wide there. Height is measured up from the bottom of the shape.",
      success: o.success ?? `You turned your own ${o.what}. Every dot you placed is part of its shape.`,
    },
  ];
}

/** Templates as lesson menu entries: the label says it starts from a shape. */
export const turnedLabel = (t: TurnedTemplate) => `Turned: ${t.label}`;
