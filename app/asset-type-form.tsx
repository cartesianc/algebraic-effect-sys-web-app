import {
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  ListSubheader,
  MenuItem,
  Radio,
  RadioGroup,
  TextField,
} from "@mui/material";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { AssetType } from "./console-model";
import {
  AssetStructure,
  baseFieldLabels,
  baseFieldTypes,
  declarationText,
  type FieldDraft,
} from "./asset-structure";

export type TypeChoice = {
  mode: "new" | "reuse";
  reuse: string;
  name: string;
  record: boolean;
  fields: FieldDraft[];
};

export const initialTypeChoice: TypeChoice = {
  mode: "new",
  reuse: "String",
  name: "",
  record: false,
  fields: [{ name: "", type: "String" }],
};

const keywords = new Set(["case", "class", "data", "default", "deriving", "do", "else", "foreign", "if", "import",
  "in", "infix", "infixl", "infixr", "instance", "let", "module", "newtype", "of", "then", "type", "where"]);

// The same rules the server applies; every choice besides names comes from a list.
export function typeProblems(choice: TypeChoice, local: AssetType[], existing?: AssetType) {
  const problems: { name?: string; fields: (string | undefined)[]; empty?: string } = { fields: [] };
  if (choice.mode === "reuse") return problems;
  const name = choice.name.trim();
  const others = local.filter((t) => t.name !== existing?.name);
  const taken = new Set([...others.flatMap((t) => [t.name, t.constructor]), "String", "Int", "Integer", "Double",
    "Bool", "Char", "FilePath"]);
  if (!name) problems.name = "请填写类型名";
  else if (!/^[A-Z][A-Za-z0-9_']*$/.test(name)) problems.name = "须以大写字母开头，只含字母、数字、_ 与 '";
  else if (taken.has(name)) problems.name = "Types.hs 中已有同名的类型或构造器";
  if (!choice.fields.length) problems.empty = "至少需要一个字段";
  if (choice.record) {
    const used = new Set(others.flatMap((t) => t.fields.map((f) => f.name).filter(Boolean)));
    const names = choice.fields.map((f) => f.name.trim());
    problems.fields = names.map((field, i) =>
      !field ? "请填写字段名"
        : !/^[a-z_][A-Za-z0-9_']*$/.test(field) || keywords.has(field) ? "须以小写字母开头"
        : used.has(field) ? "Types.hs 中已有同名字段"
        : names.indexOf(field) !== i ? "与前面的字段重名" : undefined);
  }
  return problems;
}

export function hasTypeProblems(choice: TypeChoice, local: AssetType[], existing?: AssetType) {
  const p = typeProblems(choice, local, existing);
  return !!(p.name || p.empty || p.fields.some(Boolean));
}

// The representation type the asset is registered with, and its constructor and field types.
export function chosenType(choice: TypeChoice, local: AssetType[]) {
  if (choice.mode === "new")
    return { representation: choice.name.trim(), constructor: choice.name.trim(), types: choice.fields.map((f) => f.type) };
  const found = local.find((t) => t.name === choice.reuse);
  return found
    ? { representation: found.name, constructor: found.constructor, types: found.fields.map((f) => f.type) }
    : { representation: choice.reuse, constructor: "", types: [] };
}

function summary(type: AssetType) {
  return type.fields.map((f) => (f.name ? `${f.name} :: ${f.type}` : f.type)).join(", ");
}

type FieldEditorProps = {
  value: TypeChoice;
  change: (next: TypeChoice) => void;
  fieldTypes: string[];
  local: AssetType[];
  disabled: boolean;
};

export function AssetTypeForm({ value, change, representations, fieldTypes, local, disabled }: FieldEditorProps & {
  representations: string[];
}) {
  return (
    <section className="type-designer" aria-label="表示类型">
      <div className="type-designer-head">
        <strong>表示类型</strong>
        <RadioGroup row value={value.mode} onChange={(e) => change({ ...value, mode: e.target.value as TypeChoice["mode"] })}>
          <FormControlLabel value="new" control={<Radio size="small" />} label="新建类型" disabled={disabled} />
          <FormControlLabel value="reuse" control={<Radio size="small" />} label="复用已有类型" disabled={disabled} />
        </RadioGroup>
      </div>
      {value.mode === "reuse" ? (
        <>
          <TextField select size="small" label="已有类型" value={value.reuse} disabled={disabled}
            onChange={(e) => change({ ...value, reuse: e.target.value })}>
            {representations.map((name) => {
              const type = local.find((t) => t.name === name);
              return (
                <MenuItem key={name} value={name}>
                  <span className="type-option">
                    <code>{name}</code>
                    <small>{type ? summary(type) : `未细化的原始${baseFieldLabels[name] ?? "值"}`}</small>
                  </span>
                </MenuItem>
              );
            })}
          </TextField>
          <AssetStructure representation={value.reuse} types={local} />
        </>
      ) : (
        <AssetTypeFields value={value} change={change} fieldTypes={fieldTypes} local={local} disabled={disabled} />
      )}
    </section>
  );
}

export function AssetTypeFields({ value, change, fieldTypes, local, disabled, existing }: FieldEditorProps & {
  existing?: AssetType;
}) {
  const problems = typeProblems(value, local, existing);
  const localNames = fieldTypes.filter((t) => !baseFieldTypes.includes(t) && t !== existing?.name);
  const setField = (index: number, patch: Partial<FieldDraft>) =>
    change({ ...value, fields: value.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)) });
  const move = (index: number, by: number) => {
    const fields = [...value.fields];
    [fields[index], fields[index + by]] = [fields[index + by], fields[index]];
    change({ ...value, fields });
  };
  return (
    <>
      {!existing && <TextField size="small" required label="类型名" value={value.name} disabled={disabled}
        error={!!value.name && !!problems.name} helperText={(value.name && problems.name) || "同时用作构造器名"}
        onChange={(e) => change({ ...value, name: e.target.value })} />}
      <FormControlLabel disabled={disabled} label="记录形式（每个字段带名字，例如 readingValue :: Double）"
        control={<Checkbox size="small" checked={value.record}
          onChange={(e) => change({ ...value, record: e.target.checked })} />} />
      <ol className="field-rows" aria-label="字段">
        {value.fields.map((field, index) => (
          <li key={index} className={value.record ? undefined : "unnamed"}>
            <span className="field-index">#{index + 1}</span>
            {value.record && (
              <TextField size="small" label="字段名" value={field.name} disabled={disabled}
                error={!!field.name && !!problems.fields[index]}
                helperText={field.name ? problems.fields[index] : undefined}
                onChange={(e) => setField(index, { name: e.target.value })} />
            )}
            <TextField select size="small" label="字段类型" value={field.type} disabled={disabled}
              onChange={(e) => setField(index, { type: e.target.value })}>
              <ListSubheader>基础字段</ListSubheader>
              {baseFieldTypes.map((t) => (
                <MenuItem key={t} value={t}>
                  <span className="type-option"><code>{t}</code><small>{baseFieldLabels[t]}</small></span>
                </MenuItem>
              ))}
              {!!localNames.length && <ListSubheader>本模块的类型</ListSubheader>}
              {localNames.map((t) => {
                const type = local.find((l) => l.name === t);
                return (
                  <MenuItem key={t} value={t}>
                    <span className="type-option"><code>{t}</code><small>{type && summary(type)}</small></span>
                  </MenuItem>
                );
              })}
            </TextField>
            <span className="field-row-actions">
              <IconButton size="small" aria-label={`上移字段 ${index + 1}`} disabled={disabled || index === 0}
                onClick={() => move(index, -1)}><ArrowUp size={14} /></IconButton>
              <IconButton size="small" aria-label={`下移字段 ${index + 1}`}
                disabled={disabled || index === value.fields.length - 1}
                onClick={() => move(index, 1)}><ArrowDown size={14} /></IconButton>
              <IconButton size="small" aria-label={`删除字段 ${index + 1}`} disabled={disabled || value.fields.length === 1}
                onClick={() => change({ ...value, fields: value.fields.filter((_, i) => i !== index) })}>
                <Trash2 size={14} />
              </IconButton>
            </span>
          </li>
        ))}
      </ol>
      <div>
        <Button size="small" startIcon={<Plus size={14} />} disabled={disabled}
          onClick={() => change({ ...value, fields: [...value.fields, { name: "", type: "String" }] })}>
          添加字段
        </Button>
      </div>
      <pre className="type-preview" aria-label="将写入 Types.hs 的声明">
        {declarationText(value.name.trim(), value.fields.map((f) => ({ ...f, name: f.name.trim() })), value.record, existing)}
      </pre>
    </>
  );
}
