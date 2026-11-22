import { useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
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
  setupError?: string;
};
export type ProjectMode = "import" | "create" | "namespace";
const titles = {
  import: "导入已有项目",
  create: "新建项目",
  namespace: "新建命名空间",
};

export function ProjectPanel({
  projects,
  active,
  onProject,
  openDialog,
  blocked,
  count,
}: {
  projects: Project[];
  active?: Project;
  onProject: (project: Project) => void;
  openDialog: (mode: ProjectMode) => void;
  blocked: boolean;
  count?: number;
}) {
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
        <button
          disabled={blocked || building}
          onClick={() => openDialog("import")}
        >
          <FolderInput size={15} />
          导入已有项目
        </button>
        <button
          disabled={blocked || building}
          onClick={() => openDialog("create")}
        >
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
      {active?.setupError && (
        <Alert severity="warning">项目已创建。{active.setupError}</Alert>
      )}
      <div className="side-label projects">
        命名空间 <em>{count ?? "…"}</em>
        <button
          type="button"
          aria-label="新建命名空间"
          title="新建命名空间"
          disabled={!active || blocked || building}
          onClick={() => openDialog("namespace")}
        >
          <Plus size={16} />
        </button>
      </div>
    </>
  );
}

export function ProjectDialog({
  mode,
  active,
  close,
  onProject,
  onNamespace,
}: {
  mode: ProjectMode;
  active?: Project;
  close: () => void;
  onProject: (p: Project, namespace?: string) => void;
  onNamespace: (n: string) => void;
}) {
  const [root, setRoot] = useState("");
  const [name, setName] = useState("");
  const [namespace, setNamespace] = useState("");
  const [installSdk, setInstallSdk] = useState(true);
  const [sdkPath, setSdkPath] = useState("");
  const [sourceDir, setSourceDir] = useState("");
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
      const payload =
        mode === "create"
          ? {
              root: root.trim(),
              ...(ns && { namespace: ns }),
              ...(sourceDir.trim() && { source_dir: sourceDir.trim() }),
              install_sdk: installSdk,
              ...(!installSdk &&
                sdkPath.trim() && { sdk_path: sdkPath.trim() }),
            }
          : mode === "namespace"
            ? {
                namespace: ns,
                ...(sourceDir.trim() && { source_dir: sourceDir.trim() }),
              }
            : {
                root: root.trim(),
                name: name.trim(),
                ...(executable.trim() && { executable: executable.trim() }),
              };
      const url =
        mode === "namespace"
          ? projectsUrl + "/" + active!.id + "/namespaces"
          : mode === "import"
            ? projectsUrl + "/import"
            : projectsUrl;
      const options = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      };
      if (mode === "namespace") {
        const result = await request<{ namespace: string }>(url, options);
        onNamespace(result.namespace);
      } else {
        const result = await request<Project & { namespace?: string }>(
          url,
          options,
        );
        onProject(result, result.namespace);
      }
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
                label={mode === "import" ? "已有项目根目录" : "工作区文件夹"}
                value={root}
                onChange={(e) => setRoot(e.target.value)}
                slotProps={{
                  input: { endAdornment: browseButton(root, setRoot) },
                }}
                helperText={
                  mode === "import"
                    ? "选择包含 sdk/ 的项目，工作台将从 main 的导入定位业务模块。"
                    : "在此文件夹创建工作区，已有工作区会复用同一份 SDK。"
                }
              />
              {mode === "import" && (
                <TextField
                  label="项目名称（可选）"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </>
          )}
          {mode !== "import" && (
            <TextField
              required={mode === "namespace"}
              autoFocus={mode === "namespace"}
              label={mode === "create" ? "命名空间（可选）" : "命名空间名称"}
              placeholder="Orders.Billing"
              value={namespace}
              onChange={(e) => setNamespace(e.target.value)}
              helperText={
                mode === "create"
                  ? "留空时从文件夹名生成，无法生成时使用 App。"
                  : "在当前工作区创建，与已有命名空间共享 SDK。"
              }
            />
          )}
          {mode !== "import" && (
            <details>
              <summary>
                {mode === "create" ? "SDK 与源码目录" : "源码目录"}
              </summary>
              <div className="project-fields project-options">
                {mode === "create" && (
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={installSdk}
                        onChange={(e) => setInstallSdk(e.target.checked)}
                      />
                    }
                    label="缺少 sdk/ 时解压并构建 SDK（压缩包保存在项目内）"
                  />
                )}
                {mode === "create" && !installSdk && (
                  <TextField
                    label="已有 SDK 路径（可选）"
                    value={sdkPath}
                    onChange={(e) => setSdkPath(e.target.value)}
                    slotProps={{
                      input: {
                        endAdornment: browseButton(sdkPath, setSdkPath),
                      },
                    }}
                    helperText="可选择已有 SDK 复制到项目。留空时保留压缩包，稍后从侧栏构建。"
                  />
                )}
                <TextField
                  label="业务源码目录（可选）"
                  value={sourceDir}
                  onChange={(e) => setSourceDir(e.target.value)}
                  helperText="新工作区默认使用 src，已有工作区沿用原目录。"
                />
              </div>
            </details>
          )}
          {mode === "import" && (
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
              helperText="留空时自动查找现有工具，也可以稍后构建"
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
