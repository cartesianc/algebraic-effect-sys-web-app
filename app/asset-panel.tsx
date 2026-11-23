import { type ReactNode } from "react";
import { Box, Layers3 } from "lucide-react";
import { type FacadeGraph } from "./console-model";
import { type PlanAsset } from "./workbench-graph";
import { useEffectName } from "./node-aliases";
import { NodeMetadata } from "./node-metadata";
import { assetId } from "./chain-view";

function AssetBar({ label, count, children, details }: {
  label: string;
  count: number;
  children: ReactNode;
  details: ReactNode;
}) {
  return (
    <section className="asset-panel" aria-label={label}>
      <header className="asset-heading">
        <Layers3 size={16} aria-hidden="true" />
        <h2>资产</h2>
        <span>{count}</span>
      </header>
      <div className="asset-list">{children}</div>
      {details && <div className="production">{details}</div>}
    </section>
  );
}

function AssetButton({ id, name, representation, modes, open, pressed, onClick }: {
  id: string;
  name: string;
  representation?: string | null;
  modes: string[];
  open?: boolean;
  pressed?: boolean;
  onClick: () => void;
}) {
  const nameFor = useEffectName();
  const buttonClass = `asset-toggle${modes.length ? " demanded" : ""}`;
  const caption = (
    <span className="asset-name">
      <strong title={name}>{nameFor(id)}</strong>
      {representation && <small>{representation}</small>}
      {!!modes.length && (
        <span className="access-modes">
          {[...new Set(modes)].map((mode) => <span key={mode}>{mode}</span>)}
        </span>
      )}
    </span>
  );
  if (pressed !== undefined) return (
    <label className={buttonClass}>
      <input type="checkbox" checked={pressed} onChange={onClick} />
      {caption}
    </label>
  );
  return (
    <button type="button" className={buttonClass} aria-expanded={open} onClick={onClick}>
      <Box size={16} aria-hidden="true" />{caption}
    </button>
  );
}

export function PlanAssetPanel({ namespace, assets, ancestors, expanded, toggle }: {
  namespace: string;
  assets: PlanAsset[];
  ancestors: Set<string>;
  expanded: PlanAsset[];
  toggle: (asset: string) => void;
}) {
  const nameFor = useEffectName();
  const included = new Set(expanded.map((asset) => asset.name));
  return (
    <AssetBar label="生成图资产" count={assets.length} details={expanded.length > 0 && expanded.map((asset) => (
      <section className="plan-asset-detail" key={asset.name}>
        <h3 title={asset.name}>{nameFor(assetId(asset.name))}</h3>
        <NodeMetadata namespace={namespace} name={assetId(asset.name)} />
        {asset.continuous && <p>由会话交付</p>}
        <dl>
          {[...new Set(asset.uses.map((use) => use.access))].map((access) => (
            <div key={access}>
              <dt>{access}</dt>
              <dd>{[...new Set(asset.uses.filter((use) => use.access === access)
                .map((use) => use.reader))].map(nameFor).join("、")}</dd>
            </div>
          ))}
        </dl>
      </section>
    ))}>
      {assets.map((asset) => (
        <AssetButton key={asset.name} id={assetId(asset.name)} name={asset.name}
          representation={asset.representation} pressed={included.has(asset.name)}
          modes={asset.uses.filter((use) => ancestors.has(use.owner)).map((use) => use.access)}
          onClick={() => toggle(asset.name)} />
      ))}
      {!assets.length && <p className="asset-empty">当前剧本没有资产依赖。</p>}
    </AssetBar>
  );
}

export function AssetPanel({ namespace, graph, selected, expanded, select }: {
  namespace: string;
  graph: FacadeGraph;
  selected: string;
  expanded: string | null;
  select: (id: string) => void;
}) {
  const assets = graph.cards.filter((card) => card.category === "asset");
  const active = assets.find((asset) => asset.id === expanded);
  const uses = graph.edges.filter((edge) => edge.from === active?.id);
  const nameFor = useEffectName();
  return (
    <AssetBar label="声明资产" count={assets.length} details={active && <>
      <NodeMetadata namespace={namespace} name={active.id} />
      <div>
        <h3>声明的生产链</h3>
        <ol>
          {active.producerChain.map((name) => (
            <li key={name}>
              <button title={name} onClick={() => select(name)}>{nameFor(name)}</button>
            </li>
          ))}
        </ol>
      </div>
      <dl>
        {["requests", "requires", "streams"].map((access) => (
          <div key={access}>
            <dt>{access}</dt>
            <dd>{uses.filter((edge) => edge.access === access)
              .map((edge) => nameFor(edge.to)).join("、") || "—"}</dd>
          </div>
        ))}
      </dl>
    </>}>
      {assets.map((asset) => (
        <AssetButton key={asset.id} id={asset.id} name={asset.label}
          representation={asset.representation} open={asset === active}
          modes={graph.edges.filter((edge) => edge.from === asset.id && edge.to === selected)
            .map((edge) => edge.access)}
          onClick={() => select(asset.id)} />
      ))}
    </AssetBar>
  );
}
