import { useId, useState, type FormEvent } from "react";
import {
  Alert, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, FormControlLabel, MenuItem, TextField,
} from "@mui/material";
import type { AssetType } from "./console-model";
import { AssetStructure } from "./asset-structure";
import { AssetTypeFields, hasTypeProblems, initialTypeChoice, type TypeChoice } from "./asset-type-form";
import { CodexHandlerButton } from "./codex-handler";
import { useEffectName } from "./node-aliases";
import { request, useNamespaceBase, useWorkspace } from "./workspace-api";

type EditableAsset = {
  contract: string;
  producer: string;
  revision: string;
  representation: string;
  parser: string | null;
  input: string;
  stream: boolean;
  readable: boolean;
  body: string | null;
  fields: AssetType["fields"];
  fieldTypes: string[];
  localTypes: AssetType[];
  representations: string[];
  inputs: string[];
  editableRegistration: boolean;
  editableFields: boolean;
  editableBody: boolean;
  typeUsers: string[];
  parserUsers: string[];
};

type Props = {
  ns: string;
  contract: string;
  close: () => void;
  saved: (files: string[]) => void;
};

export function AssetEditDialog({ ns, contract, close, saved }: Props) {
  const route = "/" + encodeURIComponent(ns) + "/authoring";
  const options = useWorkspace<EditableAsset>(route + "/assets/" + encodeURIComponent(contract), 0);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open fullWidth maxWidth="md" aria-labelledby="edit-asset-title" onClose={busy ? undefined : close}>
      <DialogTitle id="edit-asset-title">编辑资产 · {contract}</DialogTitle>
      {options.value ? (
        <AssetEditor key={options.value.revision} asset={options.value} ns={ns} route={route}
          close={close} saved={saved} busy={busy} setBusy={setBusy} />
      ) : (
        <>
          <DialogContent dividers>
            {options.error ? <Alert severity="error">{options.error}</Alert> : <CircularProgress size={20} />}
          </DialogContent>
          <DialogActions><Button onClick={close}>关闭</Button></DialogActions>
        </>
      )}
    </Dialog>
  );
}

function AssetEditor({ asset, ns, route, close, saved, busy, setBusy }: Omit<Props, "contract"> & {
  asset: EditableAsset; route: string; busy: boolean; setBusy: (value: boolean) => void;
}) {
  const base = useNamespaceBase();
  const nameFor = useEffectName();
  const formId = useId();
  const local = asset.localTypes;
  const originalType = local.find((t) => t.name === asset.representation);
  const [representation, setRepresentation] = useState(asset.representation);
  const [existing, setExisting] = useState<TypeChoice>(() => ({
    ...initialTypeChoice, name: asset.representation, record: originalType?.record ?? false,
    fields: asset.fields.map((f) => ({ name: f.name ?? "", type: f.type })),
  }));
  const [newType, setNewType] = useState(initialTypeChoice);
  const [input, setInput] = useState(asset.input);
  const [readable, setReadable] = useState(asset.readable);
  const [stream, setStream] = useState(asset.stream);
  const [body, setBody] = useState(asset.body ?? "");
  const [confirmedUsers, setConfirmedUsers] = useState("");
  const [error, setError] = useState("");
  const creatingType = representation === "";
  const editingFields = representation === asset.representation && !!originalType && asset.editableFields;
  const choice = creatingType ? newType : existing;
  const fields = choice.fields.map((f) => ({ name: choice.record ? f.name.trim() : null, type: f.type }));
  const fieldsChanged = editingFields && (fields.length !== asset.fields.length ||
    fields.some((f, i) => f.name !== asset.fields[i]?.name || f.type !== asset.fields[i]?.type));
  const bodyChanged = asset.editableBody && body !== (asset.body ?? "");
  const fieldUsers = fieldsChanged ? asset.typeUsers : [];
  const bodyUsers = bodyChanged ? asset.parserUsers : [];
  const needsConfirmation = fieldUsers.length > 0 || bodyUsers.length > 0;
  const affected = JSON.stringify([fieldUsers, bodyUsers]);
  const canSaveShared = !needsConfirmation || confirmedUsers === affected;
  const dirty = representation !== asset.representation || fieldsChanged || bodyChanged ||
    input !== asset.input || readable !== asset.readable || stream !== asset.stream;
  const invalid = ((creatingType || editingFields) &&
    hasTypeProblems(choice, local, creatingType ? undefined : originalType)) || (bodyChanged && !body.trim());

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !dirty || invalid || !canSaveShared) return;
    setBusy(true);
    setError("");
    try {
      const result = await request<{ files: string[] }>(base + route, {
        method: "POST",
        headers: { "Content-Type": "application/json", "If-Match": asset.revision },
        body: JSON.stringify({
          kind: "update_asset", contract: asset.contract, producer: asset.producer,
          representation: representation !== asset.representation ? (representation || newType.name.trim()) : undefined,
          fields: creatingType || fieldsChanged ? fields : undefined,
          body: bodyChanged ? body : undefined,
          input: input !== asset.input ? input : undefined,
          readable: readable !== asset.readable ? readable : undefined,
          stream: stream !== asset.stream ? stream : undefined,
          confirmShared: needsConfirmation && canSaveShared,
        }),
      });
      saved(result.files);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <DialogContent dividers>
        <form id={formId} className="registration-form" onSubmit={submit}>
          <section className="type-designer" aria-label="表示类型和字段">
            <TextField size="small" select label="表示类型" value={representation}
              disabled={busy || !asset.editableRegistration} onChange={(e) => setRepresentation(e.target.value)}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
              {[...new Set([asset.representation, ...asset.representations])].map((t) =>
                <MenuItem key={t} value={t}>{t}</MenuItem>)}
              <MenuItem value="">新建表示类型…</MenuItem>
            </TextField>
            {creatingType || editingFields ? (
              <AssetTypeFields value={choice} change={creatingType ? setNewType : setExisting} disabled={busy}
                local={local} fieldTypes={asset.fieldTypes} existing={editingFields ? originalType : undefined} />
            ) : <AssetStructure representation={representation} types={local} />}
          </section>
          <TextField label="上游 Input" size="small" select value={input} onChange={(e) => setInput(e.target.value)}
            disabled={busy || !asset.editableRegistration}>
            {[...new Set([asset.input, ...asset.inputs])].map((item) =>
              <MenuItem value={item} key={item}>{nameFor(item)}</MenuItem>)}
          </TextField>
          <div>
            <FormControlLabel label="允许读取" disabled={busy || !asset.editableRegistration}
              control={<Checkbox checked={readable} onChange={(e) => setReadable(e.target.checked)} />} />
            <FormControlLabel label="持续资产" disabled={busy || !asset.editableRegistration}
              control={<Checkbox checked={stream} onChange={(e) => setStream(e.target.checked)} />} />
          </div>
          {!asset.editableRegistration && (
            <small>注册由辅助函数生成。表示类型绑定、上游和读取方式可在 Effects.hs 中修改。</small>
          )}
          {(asset.editableBody || asset.body !== null) && (
            <TextField multiline minRows={3} size="small" label={`Parser 方法体 · ${asset.parser ?? asset.producer}`}
              value={body} onChange={(e) => setBody(e.target.value)} disabled={busy || !asset.editableBody}
              slotProps={{ htmlInput: { spellCheck: false } }} />
          )}
          {!asset.editableBody && asset.parser && <small>方法 {asset.parser} 可在 Handlers.hs 中修改。</small>}
          {asset.editableBody && asset.parser && (
            <CodexHandlerButton namespace={ns} effect={asset.producer} role="parser" method={asset.parser}
              disabled={busy} onUse={setBody} />
          )}
          {needsConfirmation && (
            <Alert severity="warning">
              {fieldUsers.length > 0 && <div>以下资产也使用此类型：{fieldUsers.join("、")}</div>}
              {bodyUsers.length > 0 && <div>以下 Effect 也调用此方法：{bodyUsers.join("、")}</div>}
              <FormControlLabel label="同时更新这些使用方" disabled={busy}
                control={<Checkbox checked={canSaveShared} onChange={(e) => setConfirmedUsers(e.target.checked ? affected : "")} />} />
            </Alert>
          )}
          {error && <Alert severity="error" sx={{ whiteSpace: "pre-wrap" }}>{error}</Alert>}
        </form>
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={busy}>取消</Button>
        <Button type="submit" form={formId} variant="contained"
          disabled={busy || !dirty || invalid || !canSaveShared}>
          {busy ? "正在校验…" : "保存资产"}
        </Button>
      </DialogActions>
    </>
  );
}
