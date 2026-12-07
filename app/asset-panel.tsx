import { Info, Layers3 } from "lucide-react";
import { assetUseLabels, type PlanAsset } from "./workbench-graph";
import { useEffectName } from "./node-aliases";
import { assetId } from "./chain-view";

function AssetButton({ id, name, representation, modes, pressed, onClick, inspect }: {
  id: string;
  name: string;
  representation?: string | null;
  modes: string[];
  pressed: boolean;
  onClick: () => void;
  inspect: () => void;
}) {
  const nameFor = useEffectName();
  return (
    <div className={`asset-toggle${modes.length ? " demanded" : ""}`}>
      <label className="asset-path-toggle">
        <input type="checkbox" checked={pressed} onChange={onClick} />
        <span className="asset-name">
          <strong title={name}>{nameFor(id)}</strong>
          {representation && <small>{representation}</small>}
          {!!modes.length && (
            <span className="access-modes">
              {[...new Set(modes)].map((mode) => <span key={mode}>{mode}</span>)}
            </span>
          )}
        </span>
      </label>
      <button type="button" className="asset-info-action" title="资产详情"
        aria-label={`查看 ${name} 的资产详情`} onClick={inspect}>
        <Info size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

export function PlanAssetPanel({ assets, ancestors, expanded, toggle, inspect }: {
  assets: PlanAsset[];
  ancestors: Set<string>;
  expanded: PlanAsset[];
  toggle: (asset: string) => void;
  inspect: (asset: string) => void;
}) {
  const included = new Set(expanded.map((asset) => asset.name));
  return (
    <section className="asset-panel" aria-label="生成图资产">
      <header className="asset-heading">
        <Layers3 size={16} aria-hidden="true" />
        <h2>资产</h2>
        <span>{assets.length}</span>
      </header>
      <div className="asset-list">
        {assets.map((asset) => (
          <AssetButton key={asset.name} id={assetId(asset.name)} name={asset.name}
            representation={asset.representation} pressed={included.has(asset.name)}
            modes={asset.uses.filter((use) => ancestors.has(use.reader) || use.owners.some((owner) => ancestors.has(owner)))
              .flatMap((use) => assetUseLabels(use.relations, use.accesses))}
            onClick={() => toggle(asset.name)} inspect={() => inspect(asset.name)} />
        ))}
        {!assets.length && <p className="asset-empty">当前剧本没有资产依赖。</p>}
      </div>
    </section>
  );
}
