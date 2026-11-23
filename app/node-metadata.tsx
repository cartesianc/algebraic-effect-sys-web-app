import { useContext, useEffect, useState } from "react";
import { AliasContext } from "./node-aliases";
import { Alert, Button, IconButton, Snackbar, TextField } from "@mui/material";
import { LockKeyhole, LockKeyholeOpen } from "lucide-react";
import { request, useNamespaceBase } from "./workspace-api";

type Metadata = {
  alias: string;
  aliasMaxLength: number;
  description: string;
  edited: boolean;
  locked: boolean;
  pending: boolean;
  error: string;
  revision: string;
};

function useCardUrl(namespace: string, name: string) {
  return useNamespaceBase() + "/" + encodeURIComponent(namespace) + "/nodes/" + encodeURIComponent(name) + "/metadata";
}

export function CardLock({ name }: { name: string }) {
  const { cards, namespace, refresh } = useContext(AliasContext);
  const url = useCardUrl(namespace, name);
  const card = cards.get(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!card) return null;
  const title = card.locked ? "解锁翻译" : "锁定翻译";
  return <>
    <IconButton className="nodrag nopan translation-lock" size="small" type="button" aria-label={title}
      aria-pressed={card.locked} title={title} disabled={busy}
      onKeyDown={event => event.stopPropagation()} onClick={async event => {
        event.stopPropagation();
        setBusy(true);
        try {
          await request(url, { method: "PATCH", headers: { "Content-Type": "application/json", "If-Match": card.revision },
            body: JSON.stringify({ locked: !card.locked }) });
        } catch (e) { setError((e as Error).message); }
        finally { setBusy(false); refresh(); }
      }}>
      {card.locked ? <LockKeyhole size={14} /> : <LockKeyholeOpen size={14} />}
    </IconButton>
    <Snackbar open={!!error} autoHideDuration={5500} onClose={() => setError("")}>
      <Alert severity="warning">{error}</Alert>
    </Snackbar>
  </>;
}

export function NodeMetadata({ namespace, name }: { namespace: string; name: string }) {
  const url = useCardUrl(namespace, name);
  return <MetadataFields key={url} url={url} name={name} />;
}

function MetadataFields({ url, name }: { url: string; name: string }) {
  const aliases = useContext(AliasContext);
  const revision = aliases.cards.get(name)?.revision;
  const [data, setData] = useState<Metadata>();
  const [form, setForm] = useState<{ alias: string; description: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    if (form || busy) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (result.status === 404) {
          setData(undefined);
        } else if (result.ok) {
          const value = await result.json();
          if (!controller.signal.aborted) setData(value);
        } else throw Error("无法读取节点资料。");
        if (!controller.signal.aborted) setLoadError("");
      } catch {
        if (!controller.signal.aborted) setLoadError("无法读取节点资料。");
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 8000);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url, form, busy, revision]);

  async function save(
    changes?: Partial<{ alias: string | null; description: string | null }>,
  ) {
    if (!data || busy) return;
    setBusy(true);
    setError("");
    try {
      setData(
        await request<Metadata>(url, {
          method: changes ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
            "If-Match": data.revision,
          },
          body: JSON.stringify(changes),
        }),
      );
      aliases.refresh();
      setForm(undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const patch: Partial<{ alias: string | null; description: string | null }> =
    {};
  const aliasLength = Array.from(form?.alias.trim() ?? "").length;
  const aliasTooLong = !!data && aliasLength > data.aliasMaxLength;
  if (form && data) {
    if (form.alias.trim() !== data.alias)
      patch.alias = form.alias.trim() || null;
    if (form.description.trim() !== data.description)
      patch.description = form.description.trim() || null;
  }
  return (
    <section className="inspect-group">
      {form ? (
        <>
          <TextField
            fullWidth
            size="small"
            margin="dense"
            label="别名"
            value={form.alias}
            error={aliasTooLong}
            helperText={data && `${aliasLength} / ${data.aliasMaxLength} 字`}
            onChange={(e) => setForm({ ...form, alias: e.target.value })}
          />
          <TextField
            fullWidth
            size="small"
            margin="dense"
            label="说明"
            multiline
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <Button
            size="small"
            disabled={busy || aliasTooLong || !Object.keys(patch).length}
            onClick={() => save(patch)}
          >
            保存
          </Button>
          <Button
            size="small"
            disabled={busy}
            onClick={() => {
              setForm(undefined);
              setError("");
            }}
          >
            取消
          </Button>
        </>
      ) : (
        <>
          {data?.alias && <strong className="translation-alias">{data.alias}</strong>}
          {data?.description && <div className="translation-description">{data.description}</div>}
          {!data && !loadError && <small>等待节点索引</small>}
          {data?.edited && <small>已编辑 · 下次翻译将参考此措辞</small>}
          {data?.pending && !data.error && <small>正在翻译…</small>}
          {data && (
            <div className="translation-actions">
              <Button
                size="small"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setForm({ alias: data.alias, description: data.description });
                }}
              >
                编辑译文
              </Button>
              <Button size="small" disabled={busy || data.locked || (data.pending && !data.error)}
                onClick={() => save()}>{data.alias || data.description ? "重新翻译" : "翻译此卡"}</Button>
              <CardLock name={name} />
            </div>
          )}
        </>
      )}
      {(error || loadError || data?.error) && (
        <Alert severity="warning">{error || loadError || data?.error}</Alert>
      )}
    </section>
  );
}
