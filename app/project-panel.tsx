import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import { FolderInput, FolderPlus, Plus } from "lucide-react";
import { request } from "./workspace-api";

export const projectsUrl = "/api/v1/console/projects";
export type Project = {
  id: string;
  name: string;
  root: string;
  executable: string;
  sdkReady: boolean;
  sdkTemplate: string;
};
type Mode = "import" | "create" | "namespace";
const titles = {
  import: "导入已有项目",
  create: "新建项目",
  namespace: "新建命名空间",
};

export function ProjectPanel({
  projects,
  active,
  onProject,
  onNamespace,
  blocked,
  count,
}: {
  projects: Project[];
  active?: Project;
  onProject: (project: Project) => void;
  onNamespace: (name: string) => void;
  blocked: boolean;
  count?: number;
}) {
  const [mode, setMode] = useState<Mode>();
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState("");
  async function build() {
    if (!active || building) return;
    setBuilding(true);
    setBuildError("");
    try {
      onProject(
        await request<Project>(projectsUrl + "/" + active.id + "/sdk/build", {
          method: "POST",
        }),
      );
    } catch (e) {
      setBuildError(e instanceof Error ? e.message : String(e));
    } finally {
      setBuilding(false);
    }
  }
  return (
    <>
      <div className="side-label">项目</div>
      <div
        className="project-picker"
        title={blocked ? "保存草稿并结束当前命令后可切换项目" : undefined}
      >
        <select
          aria-label="当前项目"
          title={active?.root}
          value={active?.id ?? ""}
          disabled={blocked || building || !projects.length}
          onChange={(e) => {
            const project = projects.find((p) => p.id === e.target.value);
            if (project) onProject(project);
          }}
        >
          {!active && <option value="">选择项目</option>}
          {projects.map((p) => (
            <option key={p.id} value={p.id} title={p.root}>
              {p.name}
            </option>
          ))}
        </select>
        <button disabled={blocked} onClick={() => setMode("import")}>
          <FolderInput size={15} />
          导入已有项目
        </button>
        <button disabled={blocked} onClick={() => setMode("create")}>
          <FolderPlus size={15} />
          新建项目
        </button>
      </div>
      {active && !active.sdkReady && (
        <button disabled={building || blocked} onClick={build}>
          {building ? "构建中…" : "构建 SDK"}
        </button>
      )}
      {buildError && <Alert severity="error">{buildError}</Alert>}
      <div className="side-label projects">
        命名空间 <em>{count ?? "…"}</em>
        <button
          type="button"
          aria-label="新建命名空间"
          title="新建命名空间"
          disabled={!active}
          onClick={() => setMode("namespace")}
        >
          <Plus size={16} />
        </button>
      </div>
      {mode && (
        <ProjectDialog
          key={mode}
          mode={mode}
          active={active}
          close={() => setMode(undefined)}
          onProject={onProject}
          onNamespace={onNamespace}
        />
      )}
    </>
  );
}

function ProjectDialog({
  mode,
  active,
  close,
  onProject,
  onNamespace,
}: {
  mode: Mode;
  active?: Project;
  close: () => void;
  onProject: (p: Project) => void;
  onNamespace: (n: string) => void;
}) {
  const [root, setRoot] = useState("");
  const [name, setName] = useState("");
  const [namespace, setNamespace] = useState("");
  const [sdk, setSdk] = useState(active?.sdkTemplate ?? "");
  const [folder, setFolder] = useState("");
  const [sourceDir, setSourceDir] = useState(mode === "create" ? "src" : "");
  const [picking, setPicking] = useState(false);
  const [executable, setExecutable] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function browse(
    initial: string,
    update: (path: string) => void,
    kind = "directory",
  ) {
    setPicking(true);
    setError("");
    try {
      const result = await request<{ path: string | null }>(
        "/api/v1/console/browse",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            initial: initial || active?.root || "",
            kind,
          }),
        },
      );
      if (result.path) update(result.path);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPicking(false);
    }
  }
  function browseButton(
    path: string,
    update: (path: string) => void,
    kind = "directory",
  ) {
    return (
      <Button
        disabled={picking || busy}
        onClick={() => browse(path, update, kind)}
      >
        浏览…
      </Button>
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || picking) return;
    setBusy(true);
    setError("");
    try {
      const ns = namespace.trim();
      if (
        mode === "create" &&
        (!folder.trim() ||
          /[\\/]/.test(folder) ||
          [".", ".."].includes(folder.trim()))
      )
        throw Error("请填写一个文件夹名称。");
      const payload =
        mode === "namespace"
          ? {
              namespace: ns,
              ...(sourceDir.trim() && { source_dir: sourceDir.trim() }),
            }
          : {
              root:
                mode === "create"
                  ? root.trim().replace(/[\\/]+$/, "") + "/" + folder.trim()
                  : root.trim(),
              name: name.trim(),
              ...(executable.trim() && { executable: executable.trim() }),
              ...(mode === "create" && {
                sdk_root: sdk.trim(),
                namespace: ns,
                source_dir: sourceDir.trim(),
              }),
            };
      const url =
        mode === "namespace"
          ? projectsUrl + "/" + active!.id + "/namespaces"
          : mode === "import"
            ? projectsUrl + "/import"
            : projectsUrl;
      const result = await request<Project>(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (mode === "namespace") onNamespace(ns);
      else onProject(result);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onClose={busy || picking ? undefined : close}
      fullWidth
      maxWidth="sm"
    >
      <form onSubmit={submit}>
        <DialogTitle>{titles[mode]}</DialogTitle>
        <DialogContent className="project-fields">
          {mode !== "namespace" && (
            <>
              <TextField
                required
                autoFocus
                label={mode === "import" ? "已有项目根目录" : "新项目的父目录"}
                value={root}
                onChange={(e) => setRoot(e.target.value)}
                slotProps={{
                  input: { endAdornment: browseButton(root, setRoot) },
                }}
                helperText={
                  mode === "import"
                    ? "选择包含 sdk/ 的项目，工作台将从 main 的导入定位业务模块。"
                    : undefined
                }
              />
              {mode === "create" && (
                <TextField
                  required
                  label="新项目文件夹名称"
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                />
              )}
              <TextField
                label="项目名称（可选）"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </>
          )}
          {mode === "create" && (
            <TextField
              required
              label="SDK 模板根目录"
              value={sdk}
              slotProps={{ input: { endAdornment: browseButton(sdk, setSdk) } }}
              onChange={(e) => setSdk(e.target.value)}
            />
          )}
          {mode !== "import" && (
            <TextField
              label={
                mode === "create" ? "业务源码目录" : "业务源码目录（可选）"
              }
              required={mode === "create"}
              value={sourceDir}
              onChange={(e) => setSourceDir(e.target.value)}
              helperText={
                mode === "create"
                  ? "相对于项目根目录，例如 src 或 app/business。"
                  : "留空时沿用现有入口的源码目录。"
              }
            />
          )}
          {mode !== "import" && (
            <TextField
              required
              autoFocus={mode === "namespace"}
              label={mode === "create" ? "首个命名空间" : "命名空间名称"}
              placeholder="MyApp"
              value={namespace}
              onChange={(e) => setNamespace(e.target.value)}
              helperText="支持 Orders.Billing 等 Haskell 模块名"
            />
          )}
          {mode !== "namespace" && (
            <TextField
              label="effect-codegen 路径（可选）"
              value={executable}
              slotProps={{
                input: {
                  endAdornment: browseButton(
                    executable,
                    setExecutable,
                    "executable",
                  ),
                },
              }}
              onChange={(e) => setExecutable(e.target.value)}
              helperText={
                mode === "import"
                  ? "留空时自动查找现有工具，也可以稍后构建"
                  : "优先复用 SDK 工具，缺少工具时在新项目构建"
              }
            />
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy || picking} onClick={close}>
            取消
          </Button>
          <Button type="submit" variant="contained" disabled={busy || picking}>
            {busy ? "处理中…" : titles[mode]}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
