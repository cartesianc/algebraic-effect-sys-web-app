import { useEffect, useRef } from "react";
import { Box, ChevronDown, GitBranch, Layers3 } from "lucide-react";
import { type ChainIndex } from "./chain-view";
import { styleOf } from "./console-model";

export function AssetPanel({
  index,
  selection,
  choices,
  demands,
  expanded,
  onExpand,
  onChain,
  onInspect,
}: {
  index: ChainIndex;
  selection: string | null;
  choices: string[];
  demands: Map<string, Set<string>>;
  expanded: string | null;
  onExpand: (id: string) => void;
  onChain: (name: string) => void;
  onInspect: (name: string) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selection && list.current) list.current.scrollTop = 0;
  }, [selection]);
  const assets = [...index.assets].sort(
    (a, b) => Number(demands.has(b.contract)) - Number(demands.has(a.contract)),
  );
  return (
    <aside className="asset-panel" aria-label="资产面板">
      <header className="asset-heading">
        <Layers3 size={17} />
        <h2>资产</h2>
        <span>{assets.length}</span>
      </header>
      {choices.length > 1 && (
        <label className="chain-choice">
          选择消费链
          <select
            aria-label="选择消费链终点"
            value=""
            onChange={(e) => onChain(e.target.value)}
          >
            <option value="" disabled>
              选择终点
            </option>
            {choices.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {selection && (
        <div className="asset-selection" role="status">
          <GitBranch size={14} />
          <b>
            {selection}
            {choices.length > 1 && " · 共用段"}
          </b>
          <span>{demands.size} 项依赖</span>
        </div>
      )}
      <div className="asset-list" ref={list}>
        {!assets.length && <p className="asset-empty">暂无资产</p>}
        {assets.map((asset) => {
          const modes = demands.get(asset.contract);
          const open = asset.id === expanded;
          return (
            <article
              key={asset.id}
              className={`asset-entry${modes ? " demanded" : ""}`}
            >
              <button
                type="button"
                className="asset-toggle"
                id={asset.id}
                aria-expanded={open}
                onClick={() => onExpand(asset.id)}
              >
                <Box size={17} className="asset-icon" />
                <span className="asset-name">
                  <strong>{asset.contract}</strong>
                  <small>{asset.type}</small>
                  {modes && (
                    <span className="access-modes">
                      {[...modes].map((mode) => (
                        <span key={mode}>{mode}</span>
                      ))}
                    </span>
                  )}
                </span>
                <ChevronDown size={16} className="asset-chevron" />
              </button>
              {open && (
                <div className="production">
                  <h3>生产链</h3>
                  <ol aria-label={asset.contract + " 的生产链"}>
                    {asset.chain.map((effect) => {
                      const shared = index.consumers.has(effect.name);
                      const [Icon, color] = styleOf(effect.typing.kind);
                      return (
                        <li
                          key={effect.name}
                          className={shared ? "shared-step" : ""}
                        >
                          <button
                            type="button"
                            onClick={() => onInspect(effect.name)}
                          >
                            <Icon size={15} style={{ color }} />
                            <span>
                              <small>
                                {effect.typing.kind}
                                {shared && " · 共线"}
                              </small>
                              <strong>{effect.name}</strong>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </aside>
  );
}
