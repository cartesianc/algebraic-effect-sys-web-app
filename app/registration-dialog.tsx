"use client";

import { useState, type FormEvent } from "react";
import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  TextField,
} from "@mui/material";
import { declaredHandlers, workflowKindLabels, type Facade } from "./console-model";
import { CodexHandlerButton } from "./codex-handler";
import { useEffectName } from "./node-aliases";
import { useNamespaceBase } from "./workspace-api";

const roles = {
  Excu: ["handler"],
  Scoped: ["open", "close"],
  Pure: ["handler"],
  Context: ["parser"],
  Stream: ["handler"],
  Middleware: ["handler"],
  Error: ["detect", "resolve"],
} as const;
type Kind = keyof typeof roles;
type Choice = { value: string; label: string };

function SelectField({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string;
  options: Choice[];
  change: (value: string) => void;
}) {
  return (
    <TextField
      select
      size="small"
      label={label}
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          {o.label}
        </MenuItem>
      ))}
    </TextField>
  );
}
const choices = (values: string[], display = (value: string) => value) =>
  values.map((value) => ({ value, label: display(value) }));

export function RegistrationDialog({
  data,
  onClose,
  onCreated,
}: {
  data: Facade;
  onClose: () => void;
  onCreated: (name: string) => void;
}) {
  const base = useNamespaceBase();
  const nameFor = useEffectName();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("Excu");
  const [input, setInput] = useState("Root");
  const [bindings, setBindings] = useState<Record<string, string>>({});
  const [methods, setMethods] = useState<
    Record<string, { name: string; body: string }>
  >({});
  const [assetType, setAssetType] = useState("String");
  const [contract, setContract] = useState("");
  const [requireAsset, setRequireAsset] = useState(true);
  const [stream, setStream] = useState(false);
  const [demands, setDemands] = useState<string[]>([]);
  const [targets, setTargets] = useState<string[]>([]);
  const [intercept, setIntercept] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const effects = data.registrations.map((r) => r.effect);
  const handlers = [...new Set(effects.flatMap(declaredHandlers))].sort();
  const assets = effects.flatMap(({ typing }) =>
    typing.asset
      ? [
          {
            contract: typing.asset.contract,
            readable: typing.require,
            continuous: typing.stream,
          },
        ]
      : [],
  );
  const demandOptions = assets.flatMap((asset) =>
    [
      ...(asset.readable ? ["requires"] : []),
      "requests",
      ...(asset.continuous ? ["streams"] : []),
    ].map((a) => a + " " + asset.contract),
  );
  const missing = assets.filter(
    (a) =>
      !effects.some((e) =>
        e.demands.some(
          (d) =>
            d.contract === a.contract &&
            (d.access === "requests" || d.access === "streams"),
        ),
      ) &&
      demands.includes("requires " + a.contract) &&
      !demands.includes("requests " + a.contract) &&
      !(a.continuous && demands.includes("streams " + a.contract)),
  );
  const requested = assets.filter((a) =>
    demands.includes("requests " + a.contract),
  );
  const targetOptions = [
    ...handlers.map((h) => "RaisedBy " + h),
    ...effects
      .filter((e) => e.typing.kind === "Scoped")
      .map((e) => "ScopeFaultIn " + e.name),
    ...effects
      .filter((e) => e.typing.kind === "Context")
      .map((e) => "ContextFaultIn " + e.name),
  ];
  const allowDemands = kind !== "Middleware" && kind !== "Pure";
  const duplicate = effects.some((e) => e.name === name.trim());

  function proposedEffect() {
    const typing: Record<string, unknown> = { kind };
    for (const role of roles[kind])
      typing[role] = (bindings[role] === "+" ? methods[role]?.name.trim() : bindings[role]) || null;
    if (kind === "Context")
      Object.assign(typing, {
        asset: { type: assetType.trim(), contract: contract.trim() },
        require: requireAsset,
        stream,
      });
    if (kind === "Middleware") typing.intercept = intercept;
    if (kind === "Error")
      typing.handles = targets.map((t) => {
        const [kind, target] = t.split(" ");
        return { kind, target };
      });
    return {
      name: name.trim(),
      typing,
      input: kind === "Middleware" ? "None" : input,
      demands: allowDemands
        ? demands.map((d) => {
            const [access, contract] = d.split(" ");
            return { access, contract };
          })
        : [],
    };
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || duplicate || !name.trim()) return;
    const effect = proposedEffect();
    const newHandlers: Record<string, string> = Object.create(null);
    for (const role of roles[kind]) {
      if (bindings[role] !== "+") continue;
      const method = methods[role];
      const id = method?.name.trim();
      if (!id || !method.body.trim() || handlers.includes(id) ||
          (id in newHandlers && newHandlers[id] !== method.body)) {
        setFailure("请为每个新 Handler 填写独立的方法名和实现。已有方法可从列表选择。");
        return;
      }
      newHandlers[id] = method.body;
    }
    setBusy(true);
    setFailure("");
    try {
      const registration = { schemaVersion: 1, effect };
      const creatingMethods = Object.keys(newHandlers).length > 0;
      const response = await fetch(
        `${base}/${encodeURIComponent(data.namespace)}/${creatingMethods ? "authoring" : "registrations"}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "If-Match": `"${data.revision}"`,
          },
          body: JSON.stringify(
            creatingMethods
              ? { kind: "registration", registration, handlers: newHandlers }
              : registration,
          ),
        },
      );
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(
          typeof error.detail === "string"
            ? error.detail
            : `保存失败（HTTP ${response.status}）`,
        );
      }
      onCreated(effect.name);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "保存失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  function multiple(
    label: string,
    options: string[],
    value: string[],
    change: (values: string[]) => void,
  ) {
    return (
      <Autocomplete
        multiple
        size="small"
        options={options}
        value={value}
        getOptionLabel={option => {
          if (label !== "Demands") return option;
          const [access, id] = option.split(" ");
          return access + " " + nameFor("asset:" + id);
        }}
        onChange={(_, next) => change(next)}
        renderInput={(params) => <TextField {...params} label={label} />}
      />
    );
  }
  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      fullWidth
      maxWidth="sm"
      aria-labelledby="register-title"
    >
      <form onSubmit={submit}>
        <DialogTitle id="register-title">添加注册声明</DialogTitle>
        <DialogContent dividers>
          <div className="registration-form">
            <div className="form-row">
              <TextField
                label="Effect 名称"
                autoFocus
                required
                size="small"
                value={name}
                placeholder="ProcessBatch"
                error={duplicate}
                helperText={duplicate ? "名称已注册" : undefined}
                onChange={(e) => setName(e.target.value)}
              />
              <SelectField
                label="类别"
                value={kind}
                options={choices(Object.keys(roles))}
                change={(v) => {
                  setKind(v as Kind);
                  setBindings({});
                  setMethods({});
                  setFailure("");
                }}
              />
            </div>
            <SelectField
              label="Input"
              value={kind === "Middleware" ? "None" : input}
              options={choices(
                kind === "Middleware"
                  ? ["None"]
                  : [
                      "Root",
                      ...effects
                        .filter((e) => e.typing.kind !== "Middleware")
                        .map((e) => e.name),
                    ],
                nameFor,
              )}
              change={setInput}
            />
            <div className="form-row">
              {roles[kind].map((role) => (
                <SelectField
                  key={role}
                  label={role}
                  value={bindings[role] || ""}
                  options={[
                    { value: "", label: "未绑定" },
                    { value: "+", label: "＋ 新建 Handler…" },
                    ...choices(handlers),
                  ]}
                  change={(value) => {
                    setBindings({ ...bindings, [role]: value });
                    if (value === "+" && !methods[role]) {
                      const body =
                        kind === "Stream"
                          ? "streamEnd"
                          : kind === "Error"
                            ? "pure ()"
                            : kind === "Context"
                              ? assetType === "String"
                                ? 'pure ""'
                                : assetType === "[String]"
                                  ? "pure []"
                                  : ""
                              : "rawoutput []";
                      const suffix = name.trim();
                      const suggested =
                        role === "handler"
                          ? suffix.charAt(0).toLowerCase() + suffix.slice(1)
                          : role + suffix;
                      setMethods({
                        ...methods,
                        [role]: { name: suggested, body },
                      });
                    }
                  }}
                />
              ))}
            </div>
            {roles[kind]
              .filter((role) => bindings[role] === "+")
              .map((role) => (
                <div className="registration-form" key={role}>
                  <TextField
                    size="small"
                    required
                    label={role + " · 新方法名"}
                    value={methods[role]?.name ?? ""}
                    onChange={(e) =>
                      setMethods({
                        ...methods,
                        [role]: { ...methods[role], name: e.target.value },
                      })
                    }
                  />
                  <TextField
                    size="small"
                    required
                    multiline
                    minRows={2}
                    label={role + " · Haskell 方法体"}
                    value={methods[role]?.body ?? ""}
                    onChange={(e) =>
                      setMethods({
                        ...methods,
                        [role]: { ...methods[role], body: e.target.value },
                      })
                    }
                  />
                  <CodexHandlerButton namespace={data.namespace} effect={name.trim()} role={role}
                    method={methods[role]?.name.trim()} proposed={proposedEffect()}
                    disabled={busy || duplicate || !name.trim() || !methods[role]?.name.trim()}
                    onUse={(body) => setMethods(previous => ({...previous, [role]: {...previous[role], body}}))} />
                </div>
              ))}
            {kind === "Context" && (
              <>
                <div className="form-row">
                  <TextField
                    size="small"
                    label="资产契约"
                    required
                    value={contract}
                    onChange={(e) => setContract(e.target.value)}
                  />
                  <TextField
                    size="small"
                    label="表示类型"
                    required
                    value={assetType}
                    onChange={(e) => setAssetType(e.target.value)}
                  />
                </div>
                <div>
                  <FormControlLabel
                    label="require"
                    control={
                      <Checkbox
                        checked={requireAsset}
                        onChange={(e) => setRequireAsset(e.target.checked)}
                      />
                    }
                  />
                  <FormControlLabel
                    label="stream"
                    control={
                      <Checkbox
                        checked={stream}
                        onChange={(e) => setStream(e.target.checked)}
                      />
                    }
                  />
                </div>
              </>
            )}
            {kind === "Middleware" &&
              multiple(
                "intercept",
                ["ExcuKind", "ScopedKind", "PureKind", "StreamKind"],
                intercept,
                setIntercept,
              )}
            {kind === "Error" &&
              multiple("handles", targetOptions, targets, setTargets)}
            {allowDemands &&
              multiple("Demands", demandOptions, demands, setDemands)}
            {allowDemands &&
              requested.map((a) => (
                <small key={a.contract}>
                  {a.continuous
                    ? `requests 请求生产 ${nameFor("asset:" + a.contract)}。SDK 按访问声明和挂载位置确定供值方式。`
                    : `requests 将 ${nameFor("asset:" + a.contract)} 的生产入口作为本 effect 的前驱执行。`}
                </small>
              ))}
            {allowDemands && demands.some((d) => d.startsWith("streams ")) && (
              <small>在「{workflowKindLabels.Lifelong}」分支中，streams 指定要监听的资产。该资产每发布一次，就触发一次对应的消费链。</small>
            )}
            {allowDemands &&
              missing.map((a) => (
                <Alert
                  key={a.contract}
                  severity="warning"
                  action={
                    <Button
                      size="small"
                      onClick={() =>
                        setDemands((current) => [
                          ...new Set([...current, "requests " + a.contract]),
                        ])
                      }
                    >
                      添加 requests
                    </Button>
                  }
                >
                  当前声明中没有请求 {nameFor("asset:" + a.contract)}。若它不是条件分支的判定资产，SDK 会报 Asset never requested。
                </Alert>
              ))}
            {kind === "Context" &&
              !stream &&
              effects.find((e) => e.name === input)?.typing.kind === "Excu" && (
                <small>
                  普通 parser 由请求方驱动。条件分支也可以用它判定候选；单独执行 Input 句柄不会发布这份资产。
                </small>
              )}
            {failure && <Alert severity="error">{failure}</Alert>}
          </div>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button
            type="submit"
            variant="contained"
            disableElevation
            disabled={busy || duplicate || !name.trim()}
          >
            {busy ? "正在校验并保存…" : "保存注册"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
