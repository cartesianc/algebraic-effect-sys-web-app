import { Button } from "@mui/material";
import { ChevronDown } from "lucide-react";
import { HandlerCode } from "./handler-code";
import { CodexHandlerButton } from "./codex-handler";
import { NodeMetadata } from "./node-metadata";
import { useEffectName } from "./node-aliases";
import {
  styleOf,
  handlerRoles,
  type Facade,
  type FacadeGraph,
  type RegistrationCard,
  type Effect,
  type SourceLocation,
} from "./console-model";

type CardActions = { openFile: (target?: SourceLocation) => void; namespace: string; onSaved: () => void; busy: boolean };

export function DeclarationDetails({
  card,
  effect,
  graph,
  openFile,
  namespace, onSaved, busy,
}: {
  card: RegistrationCard;
  effect: Effect;
  graph: FacadeGraph;
} & CardActions) {
  const t = effect.typing;
  const nameFor = useEffectName();
  return (
    <div className="inspect-group facade-details">
      <NodeMetadata namespace={namespace} name={effect.name} />
      <dl>
        <dt>Input</dt>
        <dd title={effect.input}>{nameFor(effect.input)}</dd>
        {t.asset && (
          <>
            <dt>产出</dt>
            <dd title={t.asset.contract}>
              {nameFor("asset:" + t.asset.contract)} · {t.asset.type}
              {t.stream && " · 持续资产"}
            </dd>
          </>
        )}
        <dt>Demands</dt>
        <dd>
          {effect.demands.length
            ? effect.demands.map((d, i) => (
                <div key={i} title={d.contract}>
                  {d.access} {nameFor("asset:" + d.contract)}
                </div>
              ))
            : "—"}
        </dd>
        {t.intercept && (
          <>
            <dt>Intercept</dt>
            <dd>{t.intercept.join(" · ") || "—"}</dd>
          </>
        )}
        {t.handles && (
          <>
            <dt>Handles</dt>
            <dd>
              {t.handles.map((h) => h.kind + " " + (h.kind === "RaisedBy" ? h.target : nameFor(h.target))).join(" · ") || "—"}
            </dd>
          </>
        )}
      </dl>
      {handlerRoles.filter(role => role in t).map((role) => {
        const name = t[role];
        const handler = name ? graph.handlers[name] : undefined;
        return (
          <section className="facade-binding" key={role}>
            <div>
              <small>{role}</small> <b>{name || "未绑定"}</b>
              <CodexHandlerButton namespace={namespace} effect={effect.name} role={role} method={name} onSaved={onSaved} disabled={busy} />
            </div>
            {handler && handler.effects.length > 1 && (
              <small>绑定于 {handler.effects.map(nameFor).join("、")}</small>
            )}
            {handler?.definitions.map((d) => (
              <details key={d.line} open>
                <summary>
                  Handlers.hs · L{d.line}–{d.endLine}
                </summary>
                <pre>
                  <HandlerCode source={d.source} />
                </pre>
                <Button size="small" href="#source" onClick={() => openFile(d)}>
                  打开实现
                </Button>
              </details>
            ))}
            {handler && !handler.definitions.length && (
              <small>Handlers.hs 中未定位到实现</small>
            )}
          </section>
        );
      })}
      <Button
        size="small"
        href="#source"
        onClick={() => openFile(card.location)}
      >
        {card.location
          ? `Effects.hs · L${card.location.line}`
          : "打开 Effects.hs"}
      </Button>
      {(t.kind === "Excu" || t.kind === "Scoped") && (
        <Button size="small" href="#plan">
          查看 gen 剧本
        </Button>
      )}
    </div>
  );
}

export function FacadeCards({
  registrations,
  graph,
  selected,
  select,
  search,
  openFile,
  namespace, onSaved, busy,
}: {
  registrations: Facade["registrations"];
  graph: FacadeGraph;
  selected: string;
  select: (id: string) => void;
  search: string;
} & CardActions) {
  const effects = new Map(
    registrations.map(({ effect }) => [effect.name, effect]),
  );
  const query = search.trim().toLowerCase();
  const nameFor = useEffectName();
  const cards = graph.cards
    .filter((c): c is RegistrationCard => c.category === "effect")
    .filter((c) =>
      [c.label, nameFor(c.id), c.kind, ...c.bindings.map((b) => b.name)].some((s) =>
        s.toLowerCase().includes(query),
      ),
    );
  return (
    <section className="facade-cards" aria-label="业务编辑注册卡片">
      {cards.map((c) => {
        const [Icon, color, background] = styleOf(c.kind);
        const effect = effects.get(c.id)!;
        const expanded = selected === c.id;
        return (
          <article className="facade-card" key={c.id}>
            <button
              className="facade-card-toggle"
              aria-expanded={expanded}
              onClick={() => select(c.id)}
            >
              <span className="type-icon" style={{ color, background }}>
                <Icon size={18} />
              </span>
              <span>
                <small>{c.kind}</small>
                <strong title={c.id}>{nameFor(c.id)}</strong>
              </span>
              <ChevronDown size={15} />
            </button>
            {expanded ? (
              <DeclarationDetails
                card={c}
                effect={effect}
                graph={graph}
                openFile={openFile}
                namespace={namespace} onSaved={onSaved} busy={busy}
              />
            ) : (
              <div className="facade-card-meta">
                {c.bindings.map((b) => b.name).join(" · ") || "无 Handler"}
              </div>
            )}
          </article>
        );
      })}
      {!cards.length && (
        <p>{query ? "没有匹配的注册。" : "此命名空间尚无注册。"}</p>
      )}
    </section>
  );
}
