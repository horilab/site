// 코드 파일에서 타입(구조체, 열거형, 트레이트, 클래스, 인터페이스, 화면 조각)을 뽑는다.
//
// 세 언어를 같은 꼴로 읽는다: 이름, 설명, 속(필드와 갈래), 하는 일(메서드), 무엇의 하나인가(트레이트, 부모). 글자는 코드에
// 적힌 그대로 두고, 무엇을 가리키는지는 relate.ts가 이름으로 찾는다.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import type * as TreeSitter from "@vscode/tree-sitter-wasm";

import type { Language } from "./source.ts";

type Node = TreeSitter.Node;

export type Kind = "struct" | "enum" | "trait" | "class" | "interface" | "type" | "screen";

export interface Member {
  name: string;
  /** 코드에 적힌 타입. 메서드면 받는 것과 내는 것이다 */
  type: string;
}

export interface Found {
  name: string;
  kind: Kind;
  note: string;
  file: string;
  line: number;
  fields: Member[];
  methods: Member[];
  /** 구현한 트레이트와 부모 */
  bases: string[];
  /** 화면 조각이 안에 세우는 것 */
  holds: string[];
}

/** Rust의 `impl`: 다른 파일에 있을 수 있어 꾸러미를 다 읽은 뒤 붙인다 */
interface Impl {
  of: string;
  trait: string | null;
  methods: Member[];
}

export interface Read {
  /** 저절로 만든 파일: 원본이 따로 있어 속을 그리지 않는다 */
  made: boolean;
  note: string;
  types: Found[];
  impls: Impl[];
  /** 밖에서 부르는 함수 */
  calls: Member[];
}

/** 저절로 만든 파일의 첫 줄 */
const MADE = /^(\/\/|#|\/\*\*?)\s*(뽑은 파일이다|저절로 만든|.*(@generated|DO NOT EDIT))/i;

/** 문법을 읽어 둔 읽개. 한 번 만들어 모든 파일에 쓴다 */
export class Reader {
  readonly #parsers: Map<string, TreeSitter.Parser>;

  private constructor(parsers: Map<string, TreeSitter.Parser>) {
    this.#parsers = parsers;
  }

  static async open(): Promise<Reader> {
    const require = createRequire(import.meta.url);
    const main = require.resolve("@vscode/tree-sitter-wasm");
    const { Parser, Language } = require(main) as typeof TreeSitter;
    await Parser.init();
    const parsers = new Map<string, TreeSitter.Parser>();
    for (const name of ["rust", "python", "typescript", "tsx"]) {
      const parser = new Parser();
      const grammar = readFileSync(join(dirname(main), `tree-sitter-${name}.wasm`));
      parser.setLanguage(await Language.load(grammar));
      parsers.set(name, parser);
    }
    return new Reader(parsers);
  }

  read(folder: string, file: string, language: Language): Read {
    const text = readFileSync(join(folder, file), "utf8");
    const made = MADE.test(text);
    const grammar = file.endsWith(".tsx") ? "tsx" : language;
    const tree = this.#parsers.get(grammar)!.parse(text)!;
    const into: Read = {
      made,
      note: headOf(tree.rootNode, language),
      types: [],
      impls: [],
      calls: [],
    };
    if (!made) READ[language](tree.rootNode, file, into);
    tree.delete();
    return into;
  }
}

const READ: Record<Language, (root: Node, file: string, into: Read) => void> = {
  rust,
  python,
  typescript,
};

const kids = (node: Node | null | undefined) =>
  (node?.namedChildren ?? []).filter((one): one is Node => one !== null);
const part = (node: Node, name: string) => node.childForFieldName(name);
const text = (node: Node | null | undefined) => (node?.text ?? "").replaceAll(/\s+/g, " ").trim();
/** 타입 앞의 `: `와 `-> `를 뗀다 */
const bare = (node: Node | null | undefined) => text(node).replace(/^(:|->)\s*/, "");

/** 첫 문장만. 지도에서는 한 줄로 읽는다 */
export const first = (note: string) => {
  const line = note.replaceAll(/\s+/g, " ").trim();
  return /^.*?[.。](?=\s|$)/.exec(line)?.[0].slice(0, -1) ?? line;
};

/** 파일 맨 위의 설명 */
function headOf(root: Node, language: Language): string {
  const lines: string[] = [];
  let low = 0;
  for (const node of kids(root)) {
    if (language === "python" && node.type === "expression_statement")
      return first(quoted(node.text));
    // 한 줄 비우고 나오는 설명은 그 아래 것의 설명이다
    if (!node.type.endsWith("comment") || (lines.length && node.startPosition.row > low + 1)) break;
    low = node.endPosition.row;
    const line = node.text;
    if (language === "rust" && !line.startsWith("//!")) break;
    if (line.startsWith("#!")) continue;
    lines.push(line.replace(/^(\/\/!?|#|\/\*\*?|\*\/)\s?/, "").replace(/\s*\*\/$/, ""));
    if (!line.trim()) break;
  }
  const blank = lines.findIndex((line) => !line.trim());
  return first((blank > 0 ? lines.slice(0, blank) : lines).join(" "));
}

const quoted = (code: string) =>
  code.replace(/^[rbf]*("""|'''|"|')/i, "").replace(/("""|'''|"|')$/, "");

/** 바로 앞에 붙은 설명 */
function above(node: Node, mark: RegExp, over: string[]): string {
  const lines: string[] = [];
  for (let at = node.previousNamedSibling; at; at = at.previousNamedSibling) {
    if (over.includes(at.type)) continue;
    if (!at.type.endsWith("comment") || !mark.test(at.text)) break;
    lines.unshift(at.text.trim());
  }
  return first(
    lines
      .join("\n")
      .replaceAll(/^\s*(\/\/\/|\/\*\*|\*\/|\*)\s?/gm, "")
      .replace(/\s*\*\/$/, ""),
  );
}

// Rust

function rust(root: Node, file: string, into: Read): void {
  for (const node of kids(root)) {
    const note = () => above(node, /^\/\/\//, ["attribute_item"]);
    const found = (kind: Kind, fields: Member[], methods: Member[] = []): Found => ({
      ...{ name: text(part(node, "name")), kind, note: note(), file },
      ...{ line: node.startPosition.row + 1, fields, methods, bases: [], holds: [] },
    });
    const body = part(node, "body");
    if (node.type === "struct_item") into.types.push(found("struct", rustFields(body)));
    else if (node.type === "enum_item")
      into.types.push(
        found(
          "enum",
          kids(body)
            .filter(({ type }) => type === "enum_variant")
            .map((one) => ({ name: text(part(one, "name")), type: variant(part(one, "body")) })),
        ),
      );
    else if (node.type === "trait_item") into.types.push(found("trait", [], rustMethods(body)));
    else if (node.type === "impl_item")
      into.impls.push({
        of: text(part(node, "type")).replace(/<.*$/, "").replace(/^.*::/, ""),
        trait: part(node, "trait") && text(part(node, "trait")),
        methods: part(node, "trait") ? [] : rustMethods(body),
      });
    else if (node.type === "function_item" && open(node)) into.calls.push(rustCall(node));
    // 파일 안의 작은 칸. 시험은 뺀다
    else if (node.type === "mod_item" && body && text(part(node, "name")) !== "tests")
      rust(body, file, into);
  }
}

const rustFields = (body: Node | null): Member[] =>
  body?.type === "ordered_field_declaration_list"
    ? body
        .childrenForFieldName("type")
        .filter((one): one is Node => one !== null)
        .map((one, i) => ({ name: String(i), type: text(one) }))
    : kids(body)
        .filter(({ type }) => type === "field_declaration")
        .map((one) => ({ name: text(part(one, "name")), type: text(part(one, "type")) }));

/** 열거형의 갈래가 든 것 */
const variant = (body: Node | null) =>
  rustFields(body)
    .map(({ name, type }) => (/^\d+$/.test(name) ? type : `${name}: ${type}`))
    .join(", ");

const open = (node: Node) => kids(node).some(({ type }) => type === "visibility_modifier");

/** 밖에 연 것부터 */
const rustMethods = (body: Node | null): Member[] =>
  kids(body)
    .filter(({ type }) => type === "function_item" || type === "function_signature_item")
    .sort((a, b) => Number(open(b)) - Number(open(a)))
    .map(rustCall);

const rustCall = (one: Node): Member => ({
  name: text(part(one, "name")),
  type: called(
    kids(part(one, "parameters"))
      .filter(({ type }) => type === "parameter")
      .map((given) => text(part(given, "type"))),
    text(part(one, "return_type")),
  ),
});

const called = (given: string[], gives: string) =>
  `(${given.join(", ")})${gives && gives !== "None" && gives !== "void" ? ` → ${gives}` : ""}`;

// Python

function python(root: Node, file: string, into: Read): void {
  for (const outer of kids(root)) {
    const node = outer.type === "decorated_definition" ? part(outer, "definition")! : outer;
    if (node.type === "function_definition" && !text(part(node, "name")).startsWith("_"))
      into.calls.push(pythonCall(node));
    if (node.type !== "class_definition") continue;
    const body = kids(part(node, "body"));
    const fields: Member[] = [];
    const methods: Member[] = [];
    let note = "";
    body.forEach((one, i) => {
      const inner = one.type === "decorated_definition" ? part(one, "definition")! : one;
      const only = one.type === "expression_statement" ? kids(one)[0] : null;
      if (i === 0 && only?.type === "string") note = first(quoted(only.text));
      else if (only?.type === "assignment") {
        const name = text(part(only, "left"));
        const type = text(part(only, "type")) || text(part(only, "right")).slice(0, 60);
        if (/^\w+$/.test(name) && !name.startsWith("__") && name !== "model_config")
          fields.push({ name, type });
      } else if (inner.type === "function_definition") {
        const name = text(part(inner, "name"));
        if (name === "__init__") fields.push(...kept(inner));
        if (!name.startsWith("__")) methods.push(pythonCall(inner));
      }
    });
    // 밑줄로 시작하는 것은 안에서만 쓴다: 뒤에 둔다
    methods.sort((a, b) => Number(a.name.startsWith("_")) - Number(b.name.startsWith("_")));
    const bases = kids(part(node, "superclasses"))
      .filter(({ type }) => type !== "keyword_argument")
      .map(text);
    const kind = bases.some((base) => /Enum$/.test(base)) ? "enum" : "class";
    into.types.push({
      ...{ name: text(part(node, "name")), kind, note, file, line: node.startPosition.row + 1 },
      ...{ fields, methods, bases, holds: [] },
    });
  }
}

const pythonCall = (one: Node): Member => ({
  name: text(part(one, "name")),
  type: called(
    kids(part(one, "parameters"))
      .filter(({ type }) => type.startsWith("typed"))
      .map((given) => text(part(given, "type"))),
    text(part(one, "return_type")),
  ),
});

/** `__init__`이 제 안에 두는 것: `self.x: T = …`, 받은 것을 그대로 두기, 새로 만들어 두기 */
function kept(init: Node): Member[] {
  const given = new Map(
    kids(part(init, "parameters"))
      .filter(({ type }) => type.startsWith("typed"))
      .map((one) => [text(part(one, "name") ?? kids(one)[0]), text(part(one, "type"))]),
  );
  return kids(part(init, "body")).flatMap((line) => {
    const one = line.type === "expression_statement" ? kids(line)[0] : null;
    const name = one?.type === "assignment" && /^self\.(\w+)$/.exec(text(part(one, "left")))?.[1];
    if (!name) return [];
    const right = part(one, "right");
    const made = right?.type === "call" ? /^[A-Z]\w*/.exec(text(right))?.[0] : undefined;
    const type = text(part(one, "type")) || (given.get(text(right)) ?? made);
    return type ? [{ name: name.replace(/^_/, ""), type }] : [];
  });
}

// TypeScript

function typescript(root: Node, file: string, into: Read): void {
  for (const outer of kids(root)) {
    const node = outer.type === "export_statement" ? (part(outer, "declaration") ?? outer) : outer;
    const name = text(part(node, "name"));
    const found = (kind: Kind, more: Partial<Found>): Found => ({
      ...{ name, kind, note: above(outer, /^\/\*\*/, []), file, line: node.startPosition.row + 1 },
      ...{ fields: [], methods: [], bases: [], holds: [], ...more },
    });
    if (node.type === "interface_declaration")
      into.types.push(found("interface", { ...members(part(node, "body")), bases: heirs(node) }));
    else if (node.type === "class_declaration" || node.type === "abstract_class_declaration")
      into.types.push(found("class", { ...members(part(node, "body")), bases: heirs(node) }));
    else if (node.type === "type_alias_declaration") {
      const value = part(node, "value")!;
      into.types.push(
        found(
          "type",
          value.type === "object_type"
            ? members(value)
            : { fields: choices(value).map((type) => ({ name: "", type })) },
        ),
      );
    } else if (
      node.type === "function_declaration" &&
      file.endsWith(".tsx") &&
      /^[A-Z]/.test(name)
    ) {
      const holds = new Set<string>();
      for (const one of node.descendantsOfType(["jsx_opening_element", "jsx_self_closing_element"]))
        if (one && /^[A-Z]\w*$/.test(text(part(one, "name")))) holds.add(text(part(one, "name")));
      const given = kids(part(node, "parameters"))[0];
      const type = given && kids(part(given, "type"))[0];
      const fields = type?.type === "object_type" ? members(type).fields : [];
      if (type && type.type !== "object_type") fields.push({ name: "", type: text(type) });
      into.types.push(found("screen", { fields, holds: [...holds] }));
    } else if (outer.type === "export_statement") {
      if (node.type === "function_declaration") into.calls.push(typescriptCall(name, node));
      for (const one of node.type === "lexical_declaration" ? kids(node) : []) {
        const value = part(one, "value");
        if (value?.type === "arrow_function")
          into.calls.push(typescriptCall(text(part(one, "name")), value));
      }
    }
  }
}

const typescriptCall = (name: string, one: Node): Member => ({
  name,
  type: called(
    kids(part(one, "parameters")).map((given) => bare(part(given, "type"))),
    bare(part(one, "return_type")),
  ),
});

/** 갈래가 여럿인 타입의 갈래들 */
const choices = (value: Node): string[] =>
  value.type === "union_type" ? kids(value).flatMap(choices) : [text(value)];

function members(body: Node | null): { fields: Member[]; methods: Member[] } {
  const fields: Member[] = [];
  const methods: Member[] = [];
  for (const one of kids(body)) {
    const name = text(part(one, "name"));
    if (one.type === "property_signature" || one.type === "public_field_definition") {
      const made = /^new (\w+)/.exec(text(part(one, "value")))?.[1];
      fields.push({ name: name.replace(/^#/, ""), type: bare(part(one, "type")) || (made ?? "") });
    } else if (one.type === "method_signature" || one.type === "method_definition") {
      const given = kids(part(one, "parameters"));
      if (name === "constructor") {
        // `constructor(private readonly x: T)`는 필드다
        for (const g of given)
          if (kids(g).some(({ type }) => type === "accessibility_modifier"))
            fields.push({ name: text(part(g, "pattern")), type: bare(part(g, "type")) });
      } else if (!name.startsWith("#")) methods.push(typescriptCall(name, one));
    }
  }
  return { fields, methods };
}

const heirs = (node: Node): string[] =>
  node
    .descendantsOfType(["extends_clause", "implements_clause", "extends_type_clause"])
    .filter(
      (one): one is Node =>
        !!one && (one.parent?.id === node.id || one.parent?.parent?.id === node.id),
    )
    .flatMap((one) => kids(one).map(text));
