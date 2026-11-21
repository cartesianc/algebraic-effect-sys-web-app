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
                  {asset.unrequested && (
                    <small
                      className={
                        asset.reading.length || asset.continuous ? "asset-error" : undefined
                      }
                    >
                      {asset.reading.length
                        ? "未被请求，生成会失败"
                        : asset.continuous ? "未被请求或订阅" : "未被请求"}
                    </small>
                  )}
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
                  <dl>
                    <dt>请求方</dt>
                    <dd>{asset.requesting.join("、") || "无"}</dd>
                    <dt>读取方</dt>
                    <dd>{asset.reading.join("、") || "无"}</dd>
                    {asset.continuous && (
                      <>
                        <dt>订阅方</dt>
                        <dd>{asset.streaming.join("、") || "无"}</dd>
                      </>
                    )}
                  </dl>
                  <h3>生产链</h3>
                  {!asset.continuous && asset.requesting.length > 0 && (
                    <p>每个请求方执行前，各调用一次资产的生产入口。</p>
                  )}
                  {asset.continuous && (
                    <p>由会话交付。requests 启动或加入会话并取得当前一条，requires 读取已有会话，lifelong 末端通过 streams 订阅。</p>
                  )}
                  {asset.deciding && <p>由 alternative 选择入口尝试解析。</p>}
                  <ol aria-label={asset.contract + " 的生产链"}>
                    {asset.chain.map((effect, i) => {
                      const shared =
                        (index.owners.get(effect.name)?.length ?? 0) > 1;
                      const [Icon, color] = styleOf(effect.typing.kind);
                      const inputStep = index.predecessors.get(effect.name)?.some(
                        (p) => !p.request && p.effect.name === asset.chain[i - 1]?.name,
                      );
                      return (
                        <li
                          key={effect.name}
                          className={`${shared ? "shared-step" : ""} ${inputStep ? "input-step" : ""}`}
                        >
                          <button
                            type="button"
                            onClick={() => onInspect(effect.name)}
                          >
                            <Icon size={15} style={{ color }} />
                            <span>
                              <small>
                                {effect.typing.kind}
                                {shared && " · 共用"}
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
