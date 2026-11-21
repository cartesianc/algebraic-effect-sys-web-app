import {
  Activity,
  Braces,
  Boxes,
  CircleAlert,
  GitBranch,
  GitFork,
  Layers3,
  Radio,
  Repeat2,
  Shield,
  Waypoints,
  Zap,
} from "lucide-react";

export type Effect = {
  name: string;
  input: string;
  typing: {
    kind: string;
    stream?: boolean;
    require?: boolean;
    asset?: { type: string; contract: string };
  };
  demands: { access: string; contract: string }[];
};
export type Workflow = {
  path: number[];
  kind: "Node" | "Chain" | "Parallel" | "Alternative" | "Lifelong";
  effect?: string;
  selector?: string;
  children: Workflow[];
};
export type EntryStep = {
  kind: "requests" | "input" | "session";
  method: string;
  effect: string | null;
};
export type RawStep = {
  kind: "rawinput" | "rawstream";
  method: string;
  effect: string | null;
};
export type Snapshot = {
  namespace: string;
  analyzedAt: string;
  registrations: { effect: Effect }[];
  bindings: {
    effect: string;
    method: string;
    handler: string;
    source: string | null;
    before?: EntryStep[];
    raw?: RawStep | null;
  }[];
  references: { from: string; to: string; caller: string; callee: string }[];
  workflow: Workflow;
};
export const styles = {
  Asset: [Layers3, "#285d75", "#dbedf4"],
  Pure: [Braces, "#4864b0", "#ebeffb"],
  Excu: [Zap, "#a26820", "#fcf1d9"],
  Scoped: [Boxes, "#8455ac", "#f2eafa"],
  Error: [CircleAlert, "#ae5159", "#fdeeee"],
  Context: [Layers3, "#087b69", "#def4ec"],
  Stream: [Radio, "#2379a8", "#e1f2fa"],
  Middleware: [Shield, "#95634e", "#f7ebe3"],
  Chain: [Waypoints, "#44718e", "#e7f1f8"],
  Parallel: [GitFork, "#8758a9", "#f3eafa"],
  Alternative: [GitBranch, "#a26820", "#fcf1d9"],
  Lifelong: [Repeat2, "#087b69", "#def4ec"],
  Node: [Activity, "#44718e", "#e7f1f8"],
} as const;
export function styleOf(kind: string) {
  return styles[kind as keyof typeof styles] ?? styles.Node;
}
export function flatten(root: Workflow): Workflow[] {
  return [root, ...root.children.flatMap(flatten)];
}
