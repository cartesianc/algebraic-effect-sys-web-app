import { Box, Layers3 } from "lucide-react";
import { type Effect } from "./console-model";
import { assetId } from "./chain-view";

export function declaredProducer(effects: Effect[], selected: string) {
  const byName = new Map(effects.map((e) => [e.name, e]));
  const chain: Effect[] = [],
    seen = new Set<string>();
  let step = effects.find(
    (e) => e.typing.asset && assetId(e.typing.asset.contract) === selected,
  );
  while (step && !seen.has(step.name)) {
    chain.unshift(step);
    seen.add(step.name);
    step = byName.get(step.input);
  }
  return chain;
}

export function AssetPanel({
  effects,
  selected,
  select,
  producer,
}: {
  effects: Effect[];
  selected: string;
  select: (id: string) => void;
  producer: Effect[];
}) {
  const contexts = effects.filter((e) => e.typing.asset);
  const consumer = effects.find((e) => e.name === selected);
  return (
    <aside className="asset-panel" aria-label="声明资产">
      <header className="asset-heading">
        <Layers3 size={16} />
        <h2>资产</h2>
        <span>{contexts.length}</span>
      </header>
      <div className="asset-list">
        {contexts.map((context) => {
          const asset = context.typing.asset!;
          const id = assetId(asset.contract),
            open = selected === id;
          const modes =
            consumer?.demands.filter((d) => d.contract === asset.contract) ??
            [];
          return (
            <article
              key={context.name}
              className={`asset-entry${modes.length ? " demanded" : ""}`}
            >
              <button
                className="asset-toggle"
                aria-expanded={open}
                onClick={() => select(id)}
              >
                <Box size={16} />
                <span className="asset-name">
                  <strong>{asset.contract}</strong>
                  <small>{asset.type}</small>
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
                    {producer.map((e) => (
                      <li key={e.name}>
                        <button onClick={() => select(e.name)}>{e.name}</button>
                      </li>
                    ))}
                  </ol>
                  <dl>
                    {["requests", "requires", "streams"].map((access) => (
                      <div key={access}>
                        <dt>{access}</dt>
                        <dd>
                          {effects
                            .filter((e) =>
                              e.demands.some(
                                (d) =>
                                  d.contract === asset.contract &&
                                  d.access === access,
                              ),
                            )
                            .map((e) => e.name)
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
