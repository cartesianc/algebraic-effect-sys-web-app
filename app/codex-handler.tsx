import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import { request, useNamespaceBase } from "./workspace-api";

type Draft = {
  body: string;
  revision: string;
  implemented: boolean;
  shared: string[];
};
type Props = {
  namespace: string;
  effect: string;
  role: string;
  method?: string | null;
  proposed?: object;
  disabled?: boolean;
  onUse?: (body: string) => void;
  onSaved?: (files: string[]) => void;
};

export function CodexHandlerButton(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="small"
        type="button"
        disabled={props.disabled}
        onClick={() => setOpen(true)}
        aria-label={`用 Codex 编写 ${props.effect} 的 ${props.role}`}
      >
        Codex
      </Button>
      {open && <HandlerDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}

function HandlerDialog({
  namespace,
  effect,
  role,
  method,
  proposed,
  onUse,
  onSaved,
  close,
}: Props & { close: () => void }) {
  const url =
    useNamespaceBase() + "/" + encodeURIComponent(namespace) + "/authoring";
  const [name, setName] = useState(
    method ||
      (role === "handler"
        ? effect.slice(0, 1).toLowerCase() + effect.slice(1)
        : role + effect),
  );
  const [instruction, setInstruction] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState<"generate" | "save" | null>(null);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function generate() {
    if (active.current || !instruction.trim() || !name.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy("generate");
    setError("");
    try {
      const result = await request<Draft | { error: string }>(
        url + "/handler-draft",
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            effect,
            role,
            method: name.trim(),
            instruction,
            proposed_effect: proposed,
          }),
        },
      );
      if ("error" in result) throw Error(result.error);
      if (!controller.signal.aborted) setDraft(result);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(null);
    }
  }

  async function apply() {
    if (!draft?.body.trim() || busy) return;
    if (onUse) {
      onUse(draft.body);
      close();
      return;
    }
    setBusy("save");
    setError("");
    try {
      const result = await request<{ files: string[] }>(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "If-Match": draft.revision,
        },
        body: JSON.stringify({
          kind: "handler",
          effect,
          role,
          name: name.trim(),
          body: draft.body,
          replace_body: draft.implemented,
        }),
      });
      close();
      onSaved?.(result.files);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }
  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      onClose={busy === "save" ? undefined : close}
    >
      <DialogTitle>
        Codex · {effect} / {role}
      </DialogTitle>
      <DialogContent dividers>
        <div className="registration-form">
          {method ? (
            <b>{method}</b>
          ) : (
            <TextField
              label="方法名"
              value={name}
              size="small"
              disabled={!!busy}
              onChange={(e) => {
                setName(e.target.value);
                setDraft(undefined);
              }}
            />
          )}
          {draft && draft.shared.length > 1 && (
            <Alert severity="info">
              此方法由 {draft.shared.join("、")} 共用。
            </Alert>
          )}
          <TextField
            autoFocus
            label="生成要求"
            value={instruction}
            multiline
            minRows={3}
            disabled={!!busy}
            onChange={(e) => setInstruction(e.target.value)}
          />
          {draft && (
            <TextField
              label="Handler 方法体"
              multiline
              minRows={4}
              value={draft.body}
              disabled={!!busy}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            />
          )}
          {error && (
            <Alert severity="error" sx={{ whiteSpace: "pre-wrap" }}>
              {error}
            </Alert>
          )}
        </div>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy === "save"} onClick={close}>
          {busy === "generate" ? "取消生成" : "关闭"}
        </Button>
        <Button
          variant={draft ? "text" : "contained"}
          disabled={!!busy || !name.trim() || !instruction.trim()}
          onClick={generate}
        >
          {busy === "generate" ? "生成中…" : draft ? "重新生成" : "生成代码"}
        </Button>
        {draft && (
          <Button
            variant="contained"
            disabled={!!busy || !draft.body.trim()}
            onClick={apply}
          >
            {busy === "save" ? "校验中…" : onUse ? "使用草稿" : "校验并保存"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
