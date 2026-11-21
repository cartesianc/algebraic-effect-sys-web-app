import { Box, Layers3 } from "lucide-react";
import { type FacadeGraph } from "./console-model";

export function AssetPanel({
  graph,
  selected,
  select,
}: {
  graph: FacadeGraph;
  selected: string;
  select: (id: string) => void;
}) {
  const assets = graph.cards.filter((c) => c.category === "asset");
  return (
    <aside className="asset-panel" aria-label="声明资产">
      <header className="asset-heading">
        <Layers3 size={16} />
        <h2>资产</h2>
        <span>{assets.length}</span>
      </header>
      <div className="asset-list">
        {assets.map((asset) => {
          const id = asset.id,
            open = selected === id;
          const uses = graph.edges.filter((e) => e.from === id);
          const modes = uses.filter((e) => e.to === selected);
          return (
            <article
              key={id}
              className={`asset-entry${modes.length ? " demanded" : ""}`}
            >
              <button
                className="asset-toggle"
                aria-expanded={open}
                onClick={() => select(id)}
              >
                <Box size={16} />
                <span className="asset-name">
                  <strong>{asset.label}</strong>
                  <small>{asset.representation}</small>
                  {!!modes.length && (
                    <span className="access-modes">
                      {modes.map((d) => (
                        <span key={d.access}>{d.access}</span>
                      ))}
                    </span>
                  )}
                </span>
              </button>
              {open && (
                <div className="production">
                  <h3>声明的生产链</h3>
                  <ol>
                    {asset.producerChain.map((name) => (
                      <li key={name}>
                        <button onClick={() => select(name)}>{name}</button>
                      </li>
                    ))}
                  </ol>
                  <dl>
                    {["requests", "requires", "streams"].map((access) => (
                      <div key={access}>
                        <dt>{access}</dt>
                        <dd>
                          {uses
                            .filter((e) => e.access === access)
                            .map((e) => e.to)
                            .join("、") || "—"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </aside>
  );
}
