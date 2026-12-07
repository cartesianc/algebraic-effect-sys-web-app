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

export const handlerRoles = ["handler", "parser", "open", "close", "detect", "resolve"] as const;
export type Effect = {
  name: string;
  input: string;
  typing: {
    kind: string;
    stream?: boolean;
    require?: boolean;
    handler?: string | null;
    parser?: string | null;
    open?: string | null;
    close?: string | null;
    detect?: string | null;
    resolve?: string | null;
    intercept?: string[];
    handles?: { kind: string; target: string }[];
    asset?: { type: string; contract: string };
  };
  demands: { access: string; contract: string }[];
};
// A representation type of Types.hs in the SDK's fixed form: one constructor, fields that
// are base fields or other types of the module. Field types are normalized (FilePath is String).
export type AssetType = {
  name: string;
  constructor: string;
  newtype: boolean;
  record: boolean;
  fields: { name: string | null; type: string }[];
  line: number;
  endLine: number;
};
export type Workflow = {
  path: number[];
  kind: "Node" | "Chain" | "Parallel" | "Alternative" | "Lifelong";
  effect?: string;
  selector?: string;
  branchNames?: string[];
  hanging?: { hook: string; target: string }[];
  children: Workflow[];
};
export const workflowKindLabels = {
  Node: "节点",
  Chain: "串行",
  Parallel: "并行",
  Alternative: "条件分支",
  Lifelong: "持续监听",
} satisfies Record<Workflow["kind"], string>;
export type EntryStep = {
  kind: "requests" | "input" | "session" | "anchor";
  for?: string[];
  method: string;
  effect: string | null;
};
export type RawStep = {
  kind: "rawinput" | "rawstream";
  method: string;
  effect: string | null;
};
export type AssetRelation = {
  asset: string;
  reader: string;
  access: "streams" | "requests" | "requires" | "derive" | "callback";
  mode: "onPublish" | "onChange" | "collect" | "history" | "latest" | "delivered" | "await";
  path: number[];
  scope: number[] | null;
};
export type Snapshot = {
  source?: "prototype";
  assetRelations?: AssetRelation[];
  assetSources?: Record<string, { anchor: string | null; steps: string[] }>;
  chains?: ConsumerChain[];
  types?: AssetType[];
  namespace: string;
  analyzedAt: string;
  registrations: { effect: Effect }[];
  bindings: {
    effect: string;
    method: string;
    handler: string | null;
    source: string | null;
    shape?: string;
    reachable?: string[] | null;
    before?: EntryStep[];
    raw?: RawStep | null;
  }[];
  references: { from: string; to: string; caller: string; callee: string }[];
  workflow: Workflow;
};
export type ConsumerChain = {
  effect: string;
  kind: "Excu" | "Scoped";
  parents: {
    effect: string;
    via: "input" | "anchor" | "select";
    for?: string[];
    through?: string;
  }[];
  branches: {
    asset: string;
    context: string;
    anchor: string | null;
    steps: string[];
    feeds: string | null;
    via: "requests" | "select";
    session: boolean;
  }[];
};
export type Facade = {
  namespace: string;
  revision: string;
  editable: boolean;
  files: string[];
  error?: string;
  registrations: { effect: Effect; range?: number[] }[];
  types?: AssetType[];
  typesRevision?: string;
  graph?: FacadeGraph;
};
export type SourceLocation = {
  file: string;
  line: number;
  endLine: number;
  revision: string;
};
export type RegistrationCard = {
  category: "effect";
  productionOnly?: boolean;
  id: string;
  label: string;
  kind: string;
  bindings: { role: string; name: string }[];
  location?: SourceLocation;
};
export type FacadeAsset = Extract<
  FacadeGraph["cards"][number],
  { category: "asset" }
>;
export type FacadeGraph = {
  cards: (
    | RegistrationCard
    | { category: "root"; id: string; label: string; kind: string }
    | {
        category: "asset";
        id: string;
        label: string;
        kind: string;
        representation: string | null;
        producerChain: string[];
      }
  )[];
  edges: { from: string; to: string; access: string }[];
  handlers: Record<
    string,
    { effects: string[]; definitions: (SourceLocation & { source: string })[] }
  >;
};
export function declaredHandlers(effect: Effect) {
  const t = effect.typing;
  return [t.handler, t.parser, t.open, t.close, t.detect, t.resolve].filter(
    (name): name is string => typeof name === "string",
  );
}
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
