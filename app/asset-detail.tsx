import { Fragment, type ReactNode } from "react";
import { Button } from "@mui/material";
import { Pencil } from "lucide-react";
import { AssetStructure } from "./asset-structure";
import { assetId } from "./chain-view";
import { type AssetRelation, type Effect, type Facade, type FacadeAsset, type Snapshot, type SourceLocation, workflowKindLabels } from "./console-model";
import { HandlerCode } from "./handler-code";
import { useEffectName } from "./node-aliases";
import { NodeMetadata } from "./node-metadata";
import { assetUseLabels, type AssetUse, type PlanAsset } from "./workbench-graph";

type EditAction = { onEdit?: () => void; editDisabled?: boolean };
type SelectEffect = (id: string) => void;

const accessNames: Record<string, string> = {
  requires: "读取已发布值", requests: "请求生产", streams: "持续读取", select: "选择分支",
};

function EffectName({ name, select }: { name: string; select?: SelectEffect }) {
  const label = useEffectName()(name);
  return select ? (
    <button type="button" className="link-button" title={name} onClick={() => select(name)}>{label}</button>
  ) : <span title={name}>{label}</span>;
}

function AssetHeading({ name, onEdit, editDisabled, editLabel = "编辑资产" }: { name: string; editLabel?: string } & EditAction) {
  const label = useEffectName()(assetId(name));
  return (
    <header className="inspect-head asset-detail-heading">
      <div>
        <small>资产</small>
        <h2 title={name}>{label}</h2>
        {name !== label && <code>{name}</code>}
      </div>
      {onEdit && (
        <Button size="small" variant="outlined" startIcon={<Pencil size={14} />} disabled={editDisabled} onClick={onEdit}>
          {editLabel}
        </Button>
      )}
    </header>
  );
}

function AssetProduction({ producer, steps, select, source, sourceLink }: {
  producer?: Effect;
  steps: string[];
  select?: SelectEffect;
  source?: string | null;
  sourceLink?: ReactNode;
}) {
  const nameFor = useEffectName();
  if (!producer && !steps.length) return null;
  const typing = producer?.typing;
  return (
    <section className="inspect-group">
      <h3>生产关系</h3>
      <dl>
        {producer && <><dt>Context</dt><dd><EffectName name={producer.name} select={select} /></dd></>}
        {typing?.parser && <><dt>解析方法</dt><dd><code>{typing.parser}</code></dd></>}
        {typing?.require !== undefined && <><dt>缓存最新值</dt><dd>{typing.require ? "是" : "否"}</dd></>}
        {typing?.stream !== undefined && <><dt>持续资产</dt><dd>{typing.stream ? "是" : "否"}</dd></>}
        {steps.length > 1 && (
          <><dt>生产链</dt><dd className="asset-production-chain">{steps.map((name, index) => (
            <Fragment key={name}>
              {index > 0 && <span aria-hidden="true">→</span>}
              <EffectName name={name} select={select} />
            </Fragment>
          ))}</dd></>
        )}
        {!!producer?.demands.length && (
          <><dt>所需资产</dt><dd>{producer.demands.map((d) => (
            <div key={d.contract + "/" + d.access} title={d.contract}>
              {nameFor(assetId(d.contract))} · {accessNames[d.access] ?? d.access}
            </div>
          ))}</dd></>
        )}
      </dl>
      {source && <details className="asset-parser-source">
        <summary>解析方法实现</summary>
        <pre><HandlerCode source={source} /></pre>
        {sourceLink}
      </details>}
    </section>
  );
}

function AssetReaders({ uses, select }: { uses: AssetUse[]; select?: SelectEffect }) {
  if (!uses.length) return null;
  return (
    <section className="inspect-group">
      <h3>使用方</h3>
      <ul className="asset-reader-list">{uses.map((use) => {
        const positions = new Map<string, AssetRelation[]>();
        for (const relation of use.relations) {
          const key = JSON.stringify([relation.path, relation.scope]);
          const group = positions.get(key) ?? [];
          group.push(relation);
          positions.set(key, group);
        }
        const accesses = use.accesses.filter((access) => !use.relations.some((r) => r.access === access));
        return <li key={use.reader}>
          <strong><EffectName name={use.reader} select={select} /></strong>
          {accesses.length > 0 && <span>{accesses.map((a) => accessNames[a] ?? a).join(" · ")}</span>}
          {[...positions].map(([key, group]) => {
            const { path, scope } = group[0];
            return <div key={key}>
              {assetUseLabels(group).join(" · ")}
              <small>AST [{path.join(", ")}]{scope && ` · ${scope.some((i) => i < 0) ? "静态来源" : workflowKindLabels.Lifelong} [${scope.join(", ")}]`}</small>
            </div>;
          })}
        </li>;
      })}</ul>
    </section>
  );
}

export function DeclarationAssetDetails({ asset, facade, select, openFile, namespace, onEdit, editDisabled }: {
  asset: FacadeAsset;
  facade: Facade;
  select: SelectEffect;
  openFile: (target?: SourceLocation) => void;
  namespace: string;
} & EditAction) {
  const effects = facade.registrations.map(({ effect }) => effect);
  const producer = effects.find((e) => e.typing.kind === "Context" && e.typing.asset?.contract === asset.label);
  const parser = producer?.typing.parser;
  const source = parser ? facade.graph?.handlers[parser]?.definitions[0] : undefined;
  const local = facade.types?.find((t) => t.name === asset.representation);
  const revision = facade.typesRevision;
  const uses = effects.flatMap((e) => {
    const accesses = e.demands.filter((d) => d.contract === asset.label).map((d) => d.access);
    return accesses.length ? [{ reader: e.name, accesses, owners: [], relations: [] }] : [];
  });
  return <>
    <AssetHeading name={asset.label} onEdit={onEdit} editDisabled={editDisabled} />
    {asset.representation && <div className="inspect-group">
      <AssetStructure representation={asset.representation} types={facade.types} />
      {local && revision && <Button size="small" href="#source" onClick={() =>
        openFile({ file: "Types.hs", line: local.line, endLine: local.endLine, revision })}>打开类型声明</Button>}
    </div>}
    <AssetProduction producer={producer} steps={asset.producerChain} select={select} source={source?.source}
      sourceLink={source && <Button size="small" href="#source" onClick={() => openFile(source)}>打开实现</Button>} />
    <AssetReaders uses={uses} select={select} />
    <NodeMetadata name={asset.id} namespace={namespace} />
  </>;
}

export function PlanAssetDetails({ asset, snapshot, onEdit, editDisabled }: {
  asset: PlanAsset;
  snapshot: Snapshot;
} & EditAction) {
  const producer = snapshot.registrations.find(({ effect }) => effect.name === asset.context)?.effect;
  const source = snapshot.bindings.find((b) => b.effect === asset.context && b.handler === producer?.typing.parser && b.source)?.source;
  const { anchor, steps } = asset.production ?? { anchor: null, steps: [] };
  return <>
    <AssetHeading name={asset.name} onEdit={onEdit} editDisabled={editDisabled} editLabel="在业务编辑中修改" />
    {asset.representation && <div className="inspect-group">
      <AssetStructure representation={asset.representation} types={snapshot.types} note="当前源码" />
    </div>}
    <AssetProduction producer={producer} steps={anchor ? [anchor, ...steps] : steps} source={source} />
    <AssetReaders uses={asset.uses} />
    <NodeMetadata name={assetId(asset.name)} namespace={snapshot.namespace} />
  </>;
}
