import express from "express";
import fs from "fs";
import cors from "cors";
import path from "path";
import { parse } from "@babel/parser";
import babelTraverse from "@babel/traverse";
import generator from "@babel/generator";
const generate = generator.default;
const traverse = babelTraverse.default;


const app = express();
app.use(cors());
app.use(express.json());

// const BASE_PATH = "C:/workspace/KUM/frontend/kiwooming/src";

import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const __dirnameLocal = path.resolve(); // 로컬 테스트용
const BASE_PATH = "C:/workspace/KUM/frontend/kiwooming/src";


function findFileCaseInsensitive(dir, targetFile) {
  const files = fs.readdirSync(dir);
  const lowerTarget = targetFile.toLowerCase();

  for (const file of files) {
    if (file.toLowerCase() === lowerTarget) {
      return path.join(dir, file);
    }
  }

  return null;
}


function readCode(filePath) {
  try {
    return fs.readFileSync(filePath, "utf-8");
  } catch (err) {
    console.warn("⚠️ 파일 읽기 실패:", filePath);
    console.error(err);
    return null;
  }
}

function extractElements(ast, stringLiterals = {}) {
  const elements = [];
  const handlers = {};

  traverse(ast, {
    VariableDeclarator(path) {
      const name = path.node.id.name;
      const init = path.node.init;

      if (
        init &&
        (init.type === "ArrowFunctionExpression" ||
          init.type === "FunctionExpression")
      ) {
        try {
          handlers[name] = generate(init.body).code;
        } catch {
          handlers[name] = "[unparsed function body]";
        }
      }

      if (init && init.type === "TemplateLiteral") {
        const value = init.quasis.map((q) => q.value.raw).join("");
        stringLiterals[name] = value;
      }
    },
  });

  traverse(ast, {
    JSXOpeningElement(path) {
      const tag = path.node.name.name;
      const attrs = {};

      path.node.attributes.forEach((attr) => {
        if (!attr.name) return;
        const key = attr.name.name;

        if (attr.value == null) {
          attrs[key] = true;
          return;
        }

        if (attr.value.type === "StringLiteral") {
          attrs[key] = attr.value.value;
          return;
        }

        if (attr.value.type === "JSXExpressionContainer") {
          const expr = attr.value.expression;

          if (expr.type === "Identifier" && stringLiterals[expr.name]) {
            attrs[key] = stringLiterals[expr.name];
            return;
          }

          if (key === "onClick" && expr.type === "Identifier") {
            const fnName = expr.name;
            attrs[key] = handlers[fnName] || fnName;
            return;
          }

          if (
            key === "onClick" &&
            (expr.type === "ArrowFunctionExpression" ||
              expr.type === "FunctionExpression")
          ) {
            attrs[key] = generate(expr.body).code;
            return;
          }

          if (expr.type === "MemberExpression") {
            const object = expr.object.name || "";
            const property = expr.property.name || "";
            attrs[key] = `${object}.${property}`;
            return;
          }

          if (expr.type === "ObjectExpression") {
            try {
              attrs[key] = generate(expr).code;
            } catch {
              attrs[key] = "[object expression]";
            }
            return;
          }

          try {
            attrs[key] = generate(expr).code;
          } catch {
            attrs[key] = "[complex expression]";
          }
        }
      });

      elements.push({ tag, attrs });
    },
  });

  return elements;
}

function extractImports(ast) {
  const imports = [];
  traverse(ast, {
    ImportDeclaration(path) {
      const src = path.node.source.value;
      if (src.startsWith("../") || src.startsWith("./")) {
        const specifiers = path.node.specifiers.map((s) => s.local.name);
        imports.push({ src, names: specifiers });
      }
    },
  });
  return imports;
}

function parseComponent(filePath, depth = 0, stringLiterals = {}) {
  if (depth > 4) return [];
  const code = readCode(filePath);
  if (!code) return [];

  const ast = parse(code, {
    sourceType: "module",
    plugins: ["jsx", "typescript"],
  });

  const elements = extractElements(ast, stringLiterals);
  const imports = extractImports(ast);

  for (const el of elements) {
    const matchImport = imports.find((imp) => imp.names.includes(el.tag));
    if (matchImport) {
      const compPath = path.resolve(
        path.dirname(filePath),
        matchImport.src + ".tsx"
      );
      const childEls = parseComponent(compPath, depth + 1, stringLiterals);
      el.attrs = { ...el.attrs, children: childEls };
    }
  }

  return elements;
}

app.get("/parse/:screen", (req, res) => {
  try {
    // 1️⃣ 화면 이름 받아오기
    let screen = req.params.screen;

    // 2️⃣ 대소문자 무시하고 실제 파일 찾아오기
    const pagePath = findFileCaseInsensitive(path.join(BASE_PATH, "pages"), screen + ".tsx");
    if (!pagePath) {
        return res.status(404).json({ error: "❌ 파일을 찾을 수 없습니다", screen });
    }

    // 3️⃣ 기존 readCode 호출
    const code = readCode(pagePath);

    if (!code) {
      return res.status(404).json({ error: "❌ 파일을 찾을 수 없습니다", pagePath });
    }
    if (!code) {
      return res
        .status(404)
        .json({ error: "❌ 파일을 찾을 수 없습니다", pagePath });
    }

    const ast = parse(code, {
      sourceType: "module",
      plugins: ["jsx", "typescript"],
    });

    const stringLiterals = {};
    const elements = extractElements(ast, stringLiterals);
    const imports = extractImports(ast);

    for (const el of elements) {
      const matchImport = imports.find((imp) => imp.names.includes(el.tag));
      if (matchImport) {
        const compPath = path.resolve(
          path.dirname(pagePath),
          matchImport.src + ".tsx"
        );
        const childEls = parseComponent(compPath, 0, stringLiterals);
        el.attrs = { ...el.attrs, children: childEls };
      }
    }

    res.json({ screen, stringLiterals, elements });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.listen(4001, "0.0.0.0", () => {
  console.log("🚀 AST Parser server on http://0.0.0.0:4001");
});
