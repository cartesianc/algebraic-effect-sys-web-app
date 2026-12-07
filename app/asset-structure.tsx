import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { AssetType } from "./console-model";

// The SDK's AssetForm: fields are these base types or other types of Types.hs.
export const baseFieldTypes = ["String", "[String]", "Int", "Integer", "Double", "Bool"];
// Asset @T may also name the raw text shapes directly.
export const rawRepresentations = ["String", "[String]"];
export const baseFieldLabels: Record<string, string> = {
  String: "文本",
  "[String]": "文本列表",
  Int: "整数",
  Integer: "大整数",
  Double: "小数",
  Bool: "布尔",
};

export type FieldDraft = { name: string; type: string };

// The declaration the server writes for a new type: newtype for one field, data otherwise.
export function declarationText(name: string, fields: FieldDraft[], record: boolean, existing?: AssetType) {
  const keyword = fields.length === 1 && (existing?.newtype ?? true) ? "newtype" : "data";
  const body = record
    ? "{ " + fields.map((f) => `${f.name || "_"} :: ${f.type}`).join(", ") + " }"
    : fields.map((f) => f.type).join(" ");
  const declaration = `${keyword} ${name || "_"} = ${existing?.constructor ?? (name || "_")} ${body}`;
  return existing ? declaration : declaration + "\n  deriving (Eq, Show)";
}

const zeroValues: Record<string, string> = { String: '""', "[String]": "[]", Int: "0", Integer: "0", Double: "0", Bool: "False" };

// A parser draft for the chosen type. Under Root the Context has no raw input (its Layer
// has no Raw), so the draft hands out a constant to be replaced; otherwise it reads rawinput.
export function parserDraft(
  chosen: { representation: string; constructor: string; types: string[] },
  parser: string,
  rootInput: boolean,
  local: AssetType[],
) {
  if (rootInput) {
    if (rawRepresentations.includes(chosen.representation)) return `pure ${zeroValues[chosen.representation]}`;
    const value = constantValue(chosen.constructor, chosen.types, new Map(local.map((t) => [t.name, t])), []);
    return value ? `pure ${value}` : "";
  }
  if (chosen.representation === "String") return "concat <$> rawinput";
  if (chosen.representation === "[String]") return "rawinput";
  return rawDraft(chosen.constructor, chosen.types, parser);
}

function constantValue(constructor: string, types: string[], byName: Map<string, AssetType>, path: string[]): string {
  if (!constructor || !types.length) return "";
  const values = types.map((type) => {
    if (zeroValues[type]) return zeroValues[type];
    const local = byName.get(type);
    return local && !path.includes(type)
      ? constantValue(local.constructor, local.fields.map((f) => f.type), byName, [...path, type])
      : "";
  });
  return values.every(Boolean) ? `(${constructor} ${values.join(" ")})` : "";
}

// One rawinput element per field in order, a trailing [String] takes the rest, numbers and
// Bool are read with Prelude's reads and raise on malformed text. Local-type fields have
// no mechanical reading, so no draft.
function rawDraft(constructor: string, types: string[], parser: string) {
  if (!constructor || !types.length) return "";
  const error = (parser ? parser[0].toUpperCase() + parser.slice(1) : "Parser") + "Error";
  if (types.some((t) => !baseFieldTypes.includes(t))) return "";
  const lists = types.filter((t) => t === "[String]").length;
  if (lists > 1 || (lists === 1 && types[types.length - 1] !== "[String]")) return "";
  const readNumber = (type: string, text: string, value: string, indent: string) => [
    `${indent}${value} <- case reads ${text} :: [(${type}, String)] of`,
    `${indent}  [(parsed, "")] -> pure parsed`,
    `${indent}  _ -> raise (${error} ("unreadable ${type}: " ++ ${text}))`,
  ];
  if (types.length === 1) {
    const [type] = types;
    if (type === "[String]") return `${constructor} <$> rawinput`;
    if (type === "String") return `${constructor} . concat <$> rawinput`;
    return ["do", "  text <- concat <$> rawinput", ...readNumber(type, "text", "value", "  "),
      `  pure (${constructor} value)`].join("\n");
  }
  const texts = types.map((t, i) => (t === "[String]" ? "rest" : `text${i + 1}`));
  const pattern = lists ? "(" + texts.join(" : ") + ")" : "[" + texts.join(", ") + "]";
  const fixed = types.length - lists;
  const lines = ["do", "  parts <- rawinput", "  case parts of", `    ${pattern} -> do`];
  const values = types.map((type, i) => {
    if (type === "String" || type === "[String]") return texts[i];
    lines.push(...readNumber(type, texts[i], `value${i + 1}`, "      "));
    return `value${i + 1}`;
  });
  lines.push(`      pure (${constructor} ${values.join(" ")})`);
  lines.push(`    _ -> raise (${error} ("expected ${lists ? "at least " : ""}${fixed} parts, got " ++ show (length parts)))`);
  return lines.join("\n");
}

// The fields of a representation type, with local field types expanded in place.
export function AssetStructure({ representation, types, note }: {
  representation: string | null | undefined;
  types: AssetType[] | undefined;
  note?: string;
}) {
  if (!representation) return null;
  const byName = new Map((types ?? []).map((t) => [t.name, t]));
  const local = byName.get(representation);
  return (
    <section className="asset-structure" aria-label="资产结构">
      <h3>结构</h3>
      {local ? (
        <TypeNode type={local} byName={byName} path={[]} />
      ) : rawRepresentations.includes(representation) ? (
        <>
          <div className="asset-type-head">
            <FieldType type={representation} />
          </div>
        </>
      ) : (
        <>
          <div className="asset-type-head"><code>{representation}</code></div>
          <p>{types ? "Types.hs 中没有找到这个类型。" : "尚未读取 Types.hs。"}</p>
        </>
      )}
      {local && <small className="asset-structure-source">Types.hs · L{local.line}{local.endLine > local.line && `–${local.endLine}`}{note && ` · ${note}`}</small>}
    </section>
  );
}

function TypeNode({ type, byName, path }: { type: AssetType; byName: Map<string, AssetType>; path: string[] }) {
  const visiting = [...path, type.name];
  return (
    <div className="asset-type">
      <div className="asset-type-head">
        <code>{type.name}</code>
        {type.constructor !== type.name && <small>构造器 <code>{type.constructor}</code></small>}
        <small>{type.newtype ? "newtype" : "data"} · {type.record ? "记录" : "前缀"} · {type.fields.length} 个字段</small>
      </div>
      <ol className="asset-fields">
        {type.fields.map((field, index) => (
          <FieldRow key={index} index={index} field={field} byName={byName} path={visiting} />
        ))}
      </ol>
    </div>
  );
}

function FieldRow({ field, index, byName, path }: {
  field: AssetType["fields"][number];
  index: number;
  byName: Map<string, AssetType>;
  path: string[];
}) {
  const local = byName.get(field.type);
  // Types.hs passes the SDK's check without cycles; a cycle here means an unchecked edit.
  const nested = local && !path.includes(local.name) ? local : undefined;
  const [open, setOpen] = useState(path.length < 2);
  return (
    <li>
      <div className="asset-field">
        <span className="asset-field-name">{field.name ?? `#${index + 1}`}</span>
        {nested ? (
          <button type="button" className="field-type local" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
            {field.type}
          </button>
        ) : (
          <FieldType type={field.type} />
        )}
      </div>
      {nested && open && <TypeNode type={nested} byName={byName} path={path} />}
    </li>
  );
}

function FieldType({ type }: { type: string }) {
  const label = baseFieldLabels[type];
  return (
    <span className={`field-type ${label ? "base" : "other"}`}
      title={label ? undefined : "SDK 的资产固定形式不接受这个字段类型"}>
      {type}
      {label && <small>{label}</small>}
    </span>
  );
}
