import { useCallback, useEffect, useState } from "react";
import { Alert, Button, CircularProgress, Snackbar, Tooltip } from "@mui/material";
import { RotateCcw } from "lucide-react";
import { request, useNamespaceBase } from "./workspace-api";

type Status = { eligible: number; locked: number; pending: number; failed: number };

export function TranslationButton({ namespace, refresh }: { namespace: string; refresh: () => void }) {
  const url = useNamespaceBase() + "/" + encodeURIComponent(namespace) + "/translations";
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState(0);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>();

  const progress = useCallback((status: Status) => {
    setPending(status.pending);
    if (status.pending) return;
    refresh();
    setFeedback(status.failed
      ? { error: true, message: `${namespace} 有 ${status.failed} 张卡片翻译失败，可点击重试。` }
      : { message: `${namespace} 已翻译 ${status.eligible} 张卡片，跳过 ${status.locked} 张已锁定卡片。` });
  }, [namespace, refresh]);

  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const status = await request<Status>(url, { signal: controller.signal });
        if (controller.signal.aborted) return;
        progress(status);
        if (!status.pending) return;
      } catch {
        if (controller.signal.aborted) return;
        setFeedback({ message: "暂时无法读取翻译进度，正在重试。", error: true });
      }
      timer = setTimeout(poll, 3000);
    }
    timer = setTimeout(poll, 3000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [url, pending, progress]);

  async function regenerate() {
    setSending(true);
    setFeedback(undefined);
    try {
      const status = await request<Status>(url, { method: "POST" });
      if (status.pending) refresh();
      progress(status);
    } catch (error) {
      setFeedback({ message: (error as Error).message, error: true });
    } finally {
      setSending(false);
    }
  }
  return <>
    <Tooltip title={`重译 ${namespace} 的 Effect 和资产，参考已编辑的措辞，跳过已锁定卡片`}>
      <span><Button size="small" aria-label="重新生成翻译" disabled={sending || pending > 0}
        onClick={regenerate} startIcon={sending || pending ? <CircularProgress size={14} /> : <RotateCcw size={15} />}>
        {pending ? `待翻译 ${pending}` : "重新生成翻译"}
      </Button></span>
    </Tooltip>
    <Snackbar open={!!feedback} autoHideDuration={6500} onClose={() => setFeedback(undefined)}>
      <Alert severity={feedback?.error ? "error" : "success"} onClose={() => setFeedback(undefined)}>
        {feedback?.message}
      </Alert>
    </Snackbar>
  </>;
}
