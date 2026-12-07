import { useContext, useState, type ReactNode } from "react";
import { styleOf, type Snapshot } from "./console-model";
import { scriptSteps } from "./workbench-graph";
import { AliasContext } from "./node-aliases";
import { NodeMetadata } from "./node-metadata";

export function EffectDetailCard({
  effect,
  kind,
  highlighted,
  roleLabel,
  children,
}: {
  effect: string;
  kind: string;
  highlighted?: boolean;
  roleLabel?: string;
  children: ReactNode;
}) {
  const [Icon, color, background] = styleOf(kind);
  const { nameFor, namespace, cards } = useContext(AliasContext);
  const [showTranslation, setShowTranslation] = useState(false);
  return (
    <article className="effect-detail-card" data-highlighted={highlighted}>
      <header>
        <span className="type-icon" style={{ color, background }}>
          <Icon size={16} />
        </span>
        <div>
          <small>{kind}</small>
          <strong title={effect}>{nameFor(effect)}</strong>
        </div>
        {roleLabel && <span className="consumer-role">{roleLabel}</span>}
      </header>
      {children}
      {cards.has(effect) && <details onToggle={event => setShowTranslation(event.currentTarget.open)}>
        <summary>卡片翻译</summary>
        {showTranslation && <NodeMetadata namespace={namespace} name={effect} />}
      </details>}
    </article>
  );
}

export function MethodCards({
  data,
  entry,
  openSource,
}: {
  data: Snapshot;
  entry: string;
  openSource: (method: string) => void;
}) {
  const steps = scriptSteps(data, entry);
  const kinds = new Map(
    data.registrations.map(({ effect }) => [effect.name, effect.typing.kind]),
  );
  const groups = new Map<string, (typeof steps)[number][]>();
  for (const step of steps) {
    const methods = groups.get(step.effect) ?? [];
    methods.push(step);
    groups.set(step.effect, methods);
  }
  return (
    <div className="effect-method-cards">
      {[...groups].map(([effect, methods]) => (
        <EffectDetailCard
          key={effect}
          effect={effect}
          kind={kinds.get(effect) ?? "Effect"}
          highlighted={methods.some((m) => m.method === entry)}
        >
          <ul aria-label={`${effect} 的方法`}>
            {methods.map(({ via, method, handler }) => (
              <li key={method}>
                <span>{via}</span>
                {method ? (
                  <a href="#gened" onClick={() => openSource(method)}>
                    {method}
                  </a>
                ) : (
                  "资产交付"
                )}
                {handler && (
                  <small>
                    Handler · <code>{handler}</code>
                  </small>
                )}
              </li>
            ))}
          </ul>
        </EffectDetailCard>
      ))}
    </div>
  );
}
