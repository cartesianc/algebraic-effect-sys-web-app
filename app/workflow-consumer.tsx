import type { ConsumerChain, Snapshot } from "./console-model";
import { EffectDetailCard } from "./effect-detail-card";
import { consumerLayers } from "./workbench-graph";
import { useWorkspace } from "./workspace-api";
import { useEffectName } from "./node-aliases";

export function ConsumerCards({
  chains,
  effect,
}: {
  chains: ConsumerChain[];
  effect: string;
}) {
  const layers = consumerLayers(chains, effect);
  const nameFor = useEffectName();
  if (!layers.length) return <p>生成图中没有 {nameFor(effect)} 的消费链。</p>;
  return (
    <ol
      className="consumer-layers"
      aria-label={`${effect} 的消费链，从入口到出口`}
    >
      {layers.map((nodes, depth) => (
        <li key={depth}>
          {nodes.map((node) => {
            const exit = node.effect === effect;
            return (
              <EffectDetailCard
                key={node.effect}
                effect={node.effect}
                kind={node.kind}
                highlighted={exit}
                roleLabel={[!node.parents.length && "入口", exit && "出口"]
                  .filter(Boolean)
                  .join(" / ")}
              >
                <ul aria-label={`${node.effect} 的输入`}>
                  {node.parents.length ? (
                    node.parents.map((p) => (
                      <li key={p.effect}>
                        <span>
                          {[p.via, ...(p.for ?? []).map(name => nameFor("asset:" + name)), p.through && nameFor(p.through)]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        <code>
                          {nameFor(p.effect)} → {nameFor(node.effect)}
                        </code>
                      </li>
                    ))
                  ) : (
                    <li>
                      <span>input</span>
                      <code>{nameFor("Root")} → {nameFor(node.effect)}</code>
                    </li>
                  )}
                </ul>
              </EffectDetailCard>
            );
          })}
        </li>
      ))}
    </ol>
  );
}

export function WorkflowConsumer({
  route,
  effect,
  revision,
}: {
  route: string;
  effect: string;
  revision: number;
}) {
  const { value, error } = useWorkspace<Snapshot | null>(
    route + "/plan",
    revision,
  );
  return (
    <section className="inspect-group">
      <h3>消费链</h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : value === undefined ? (
        <p role="status">正在读取消费链…</p>
      ) : value === null ? (
        <p>
          尚无 Prototype.hs。<a href="#plan">前往生成 Effect 图</a>
        </p>
      ) : (
        <ConsumerCards chains={value.chains ?? []} effect={effect} />
      )}
    </section>
  );
}
