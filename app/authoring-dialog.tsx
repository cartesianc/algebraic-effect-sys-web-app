import { useState, type FormEvent } from "react";
import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  TextField,
} from "@mui/material";
import type { Effect } from "./console-model";
import { CodexHandlerButton } from "./codex-handler";
import { useEffectName } from "./node-aliases";
import { request, useNamespaceBase, useWorkspace } from "./workspace-api";

export const creationLabels = {
  registration: "Effect 注册",
  asset: "资产",
  handler: "Handler",
};
export type Creation = keyof typeof creationLabels;
type Options = {
  revision: string;
  effects: Effect[];
  implemented: string[];
  types: string[];
};

function Choice({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  change: (value: string) => void;
}) {
  return (
    <TextField
      select
      size="small"
      label={label}
      value={value}
      required
      onChange={(e) => change(e.target.value)}
    >
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value} title={o.value}>
          {o.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function AuthoringDialog({
  kind,
  ns,
  close,
  saved,
}: {
  kind: Exclude<Creation, "registration">;
  ns: string;
  close: () => void;
  saved: (files: string[]) => void;
}) {
  const base = useNamespaceBase();
  const nameFor = useEffectName();
  const route = "/" + encodeURIComponent(ns) + "/authoring";
  const options = useWorkspace<Options>(route, 0);
  const [name, setName] = useState("");
  const [producer, setProducer] = useState("");
  const [method, setMethod] = useState("");
  const [body, setBody] = useState<string | null>(null);
  const [representation, setRepresentation] = useState("String");
  const [fields, setFields] = useState("String");
  const [input, setInput] = useState("Root");
  const [requester, setRequester] = useState<string | null>(null);
  const [stream, setStream] = useState(false);
  const [readable, setReadable] = useState(true);
  const [newEffect, setNewEffect] = useState(true);
  const [slot, setSlot] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const data = options.value;
  const slots = (data?.effects ?? []).flatMap((e) =>
    ["handler", "parser", "open", "close", "detect", "resolve"]
      .filter(
        (r) =>
          r in e.typing &&
          !data?.implemented.includes(
            String(e.typing[r as keyof Effect["typing"]]),
          ),
      )
      .map((r) => ({
        id: e.name + " · " + r,
        effect: e.name,
        role: r,
        method: e.typing[r as keyof Effect["typing"]] as string | null,
      })),
  );
  const current = slots.find((s) => s.id === slot) ?? slots[0];
  const entries =
    data?.effects
      .filter((e) => ["Excu", "Scoped"].includes(e.typing.kind))
      .map((e) => e.name) ?? [];
  const isNewType = !!data && !data.types.includes(representation.trim());
  const fieldTypes = fields
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const defaultExpr =
    kind === "asset"
      ? representation === "String"
        ? 'pure ""'
        : representation === "[String]"
          ? "pure []"
          : isNewType &&
              fieldTypes.length &&
              fieldTypes.every((t) => ["String", "[String]"].includes(t))
            ? `pure (${representation} ${fieldTypes.map((t) => (t === "String" ? '""' : "[]")).join(" ")})`
            : ""
      : newEffect || current?.role === "handler"
        ? "rawoutput []"
        : "";
  const expression = body ?? defaultExpr;
  const handler =
    kind === "handler" && !newEffect && current?.method
      ? current.method
      : method;
  const textField = (
    label: string,
    value: string,
    change: (v: string) => void,
    required = true,
  ) => (
    <TextField
      size="small"
      label={label}
      value={value}
      required={required}
      onChange={(e) => change(e.target.value)}
    />
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!data || busy) return;
    setBusy(true);
    setError("");
    try {
      let document;
      if (kind === "asset") {
        document = {
          kind,
          contract: name.trim(),
          representation: representation.trim(),
          fields: isNewType ? fieldTypes : [],
          producer: producer.trim(),
          parser: handler.trim(),
          body: expression,
          input,
          stream,
          readable,
          requester: (requester ?? entries[0]) || null,
        };
      } else {
        document = {
          kind,
          name: handler.trim(),
          body: expression,
          new_effect: newEffect,
          effect: newEffect ? producer.trim() : current?.effect,
          role: newEffect ? "handler" : current?.role,
          input,
        };
      }
      const result = await request<{ files: string[] }>(base + route, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "If-Match": data.revision,
        },
        body: JSON.stringify(document),
      });
      saved(result.files);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }
  return (
    <Dialog open fullWidth maxWidth="sm" onClose={busy ? undefined : close}>
      <form onSubmit={submit}>
        <DialogTitle>新建{creationLabels[kind]}</DialogTitle>
        <DialogContent dividers>
          <div className="registration-form">
            {options.error && <Alert severity="error">{options.error}</Alert>}
            {!data && !options.error && <CircularProgress size={20} />}
            {data && (
              <>
                {kind === "asset" && (
                  <>
                    {textField("资产契约名", name, setName)}
                    <TextField
                      size="small"
                      required
                      label="表示类型"
                      value={representation}
                      slotProps={{
                        htmlInput: { list: "asset-representations" },
                      }}
                      onChange={(e) => setRepresentation(e.target.value)}
                      helperText="选择已有类型，或输入要在 Types.hs 中定义的新类型。"
                    />
                    <datalist id="asset-representations">
                      {data.types.map((t) => (
                        <option key={t} value={t} />
                      ))}
                    </datalist>
                    {isNewType &&
                      textField(
                        "构造器字段类型（按顺序，用逗号分隔）",
                        fields,
                        setFields,
                      )}
                    {textField("生产 Context 名称", producer, setProducer)}
                    <TextField
                      select
                      size="small"
                      label="同时添加 requests 的消费节点"
                      value={requester ?? entries[0] ?? ""}
                      onChange={(e) => setRequester(e.target.value)}
                    >
                      <MenuItem value="">沿用现有驱动关系</MenuItem>
                      {entries.map((n) => (
                        <MenuItem key={n} value={n}>
                          {nameFor(n)}
                        </MenuItem>
                      ))}
                    </TextField>
                    <div>
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={readable}
                            onChange={(e) => setReadable(e.target.checked)}
                          />
                        }
                        label="允许读取"
                      />
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={stream}
                            onChange={(e) => setStream(e.target.checked)}
                          />
                        }
                        label="持续资产"
                      />
                    </div>
                  </>
                )}
                {kind === "handler" && (
                  <>
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={newEffect}
                          onChange={(e) => {
                            setNewEffect(e.target.checked);
                            setBody(null);
                          }}
                        />
                      }
                      label="同时新建 Excu 并绑定此方法"
                    />
                    {newEffect ? (
                      textField("新 Effect 名称", producer, setProducer)
                    ) : current ? (
                      <Choice
                        label="Effect 与方法角色"
                        options={slots.map(s => ({ value: s.id, label: nameFor(s.effect) + " · " + s.role }))}
                        value={current.id}
                        change={(s) => {
                          setSlot(s);
                          setBody(null);
                        }}
                      />
                    ) : (
                      <Alert severity="info">当前注册的角色均已有实现。</Alert>
                    )}
                  </>
                )}
                {(kind === "asset" || newEffect) && (
                  <Choice
                    label="上游 Input"
                    value={input}
                    options={[
                      "Root",
                      ...data.effects
                        .filter((e) => e.typing.kind !== "Middleware")
                        .map((e) => e.name),
                    ].map(value => ({ value, label: nameFor(value) }))}
                    change={setInput}
                  />
                )}
                <TextField
                  size="small"
                  label={kind === "asset" ? "Parser 方法名" : "Handler 方法名"}
                  required
                  value={handler}
                  disabled={
                    kind === "handler" && !newEffect && !!current?.method
                  }
                  onChange={(e) => setMethod(e.target.value)}
                />
                <TextField
                  size="small"
                  required
                  multiline
                  minRows={3}
                  label="Haskell 方法体"
                  value={expression}
                  onChange={(e) => setBody(e.target.value)}
                />
                <CodexHandlerButton namespace={ns} effect={kind === "asset" || newEffect ? producer.trim() : current?.effect || ""}
                  role={kind === "asset" ? "parser" : newEffect ? "handler" : current?.role || "handler"}
                  method={handler.trim()} onUse={setBody}
                  proposed={kind === "asset" ? {name: producer.trim(), input, demands: [],
                    typing: {kind: "Context", parser: handler.trim(), asset: {contract: name.trim(), type: representation.trim()}, require: readable, stream}}
                    : newEffect ? {name: producer.trim(), input, demands: [], typing: {kind: "Excu", handler: handler.trim()}} : undefined}
                  disabled={busy || !handler.trim() || (kind === "asset" || newEffect ? !producer.trim() : !current)} />
              </>
            )}
            {error && (
              <Alert severity="error" sx={{ whiteSpace: "pre-wrap" }}>
                {error}
              </Alert>
            )}
          </div>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={close}>
            取消
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={
              !data || busy || (kind === "handler" && !newEffect && !current)
            }
          >
            {busy ? "SDK 校验中…" : "校验并保存"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
