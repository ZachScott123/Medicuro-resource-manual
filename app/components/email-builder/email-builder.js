"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, Extension, Mark, Node, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import FontFamily from "@tiptap/extension-font-family";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { Table } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import { FiAlignCenter, FiAlignLeft, FiAlignRight, FiArrowLeft, FiArrowRight, FiArrowDown, FiArrowUp, FiBold, FiCheck, FiCode, FiCopy, FiDownload, FiFileText, FiItalic, FiLink, FiList, FiMail, FiMessageSquare, FiMoreHorizontal, FiPlus, FiRotateCcw, FiRotateCw, FiTrash2, FiUnderline, FiUpload, FiX } from "react-icons/fi";

const emailMaximumSize = 2 * 1024 * 1024;
const defaultEmailBackground = "#ffffff";
const editorNodeIdAttribute = "data-email-builder-node-id";
const visualBlockSelector = "p, h1, h2, h3, h4, h5, h6, li, blockquote, hr, img, div[data-email-spacer], div[data-email-columns]";
const sourceNodeTypes = [ "paragraph", "heading", "listItem", "blockquote", "horizontalRule", "image", "table", "tableRow", "tableCell", "tableHeader", "emailSpacer", "emailColumns", "emailColumn" ];
let nextEditorNodeId = 0;

function createEditorNodeId() {
  nextEditorNodeId += 1;
  return `email-node-${nextEditorNodeId}`;
}

const FontSize = Extension.create({
  name: "fontSize",
  addGlobalAttributes() {
    return [{
      types: ["textStyle"],
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (element) => element.style.fontSize || null,
          renderHTML: (attributes) => attributes.fontSize ? { style: `font-size: ${attributes.fontSize}` } : {}
        }
      }
    }];
  }
});

const BlockBackground = Extension.create({
  name: "blockBackground",
  addGlobalAttributes() {
    return [{
      types: ["paragraph", "heading", "blockquote", "tableCell", "tableHeader"],
      attributes: {
        backgroundColor: {
          default: null,
          parseHTML: (element) => element.getAttribute("data-email-background") || null,
          renderHTML: (attributes) => attributes.backgroundColor
            ? {
              "data-email-background": attributes.backgroundColor,
              style: `background-color: ${attributes.backgroundColor}`
            }
            : {}
        }
      }
    }];
  }
});

const TextIndent = Extension.create({
  name: "textIndent",
  addGlobalAttributes() {
    return [{
      types: ["paragraph", "heading"],
      attributes: {
        indentLevel: {
          default: 0,
          parseHTML: (element) => {
            const value = Number(element.getAttribute("data-email-indent"));
            return Number.isInteger(value) ? Math.min(5, Math.max(0, value)) : 0;
          },
          renderHTML: (attributes) => attributes.indentLevel
            ? {
              "data-email-indent": attributes.indentLevel,
              style: `margin-left: ${attributes.indentLevel * 24}px`
            }
            : {}
        }
      }
    }];
  }
});

const EmailLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      emailButton: {
        default: false,
        parseHTML: (element) => element.getAttribute("data-email-button") === "true",
        renderHTML: (attributes) => attributes.emailButton ? { "data-email-button": "true" } : {}
      }
    };
  }
}).configure({ openOnClick: false, autolink: true });

const EmailSpacer = Node.create({
  name: "emailSpacer",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      height: {
        default: 24,
        parseHTML: (element) => Number(element.getAttribute("data-email-spacer")) || 24,
        renderHTML: (attributes) => ({
          "data-email-spacer": attributes.height,
          style: `display: block; height: ${attributes.height}px; margin: 0; border: 0`
        })
      }
    };
  },
  parseHTML() {
    return [{ tag: "div[data-email-spacer]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", HTMLAttributes, " "];
  }
});

const EmailColumns = Node.create({
  name: "emailColumns",
  group: "block",
  content: "emailColumn emailColumn",
  isolating: true,
  parseHTML() {
    return [{ tag: "div[data-email-columns]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", { ...HTMLAttributes, "data-email-columns": "true", class: "email-columns" }, 0];
  }
});

const EmailColumn = Node.create({
  name: "emailColumn",
  group: "emailColumn",
  content: "block+",
  isolating: true,
  parseHTML() {
    return [{ tag: "div[data-email-column]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", { ...HTMLAttributes, "data-email-column": "true", class: "email-column" }, 0];
  }
});

const SourceElementId = Extension.create({
  name: "sourceElementId",
  addGlobalAttributes() {
    return [{
      types: sourceNodeTypes,
      attributes: {
        sourceId: {
          default: null,
          parseHTML: (element) => element.getAttribute(editorNodeIdAttribute),
          renderHTML: (attributes) => attributes.sourceId
            ? { [editorNodeIdAttribute]: attributes.sourceId }
            : {}
        }
      }
    }];
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction: (transactions, _oldState, newState) => {
        if (!transactions.some((transaction) => transaction.docChanged)) return null;
        const transaction = newState.tr;
        newState.doc.descendants((node, position) => {
          if (sourceNodeTypes.includes(node.type.name) && !node.attrs.sourceId) {
            transaction.setNodeMarkup(position, undefined, {
              ...node.attrs,
              sourceId: createEditorNodeId()
            });
          }
        });
        return transaction.docChanged ? transaction : null;
      }
    })];
  }
});

const SourceSpan = Mark.create({
  name: "sourceSpan",
  addAttributes() {
    return {
      sourceId: {
        default: null,
        parseHTML: (element) => element.getAttribute(editorNodeIdAttribute),
        renderHTML: (attributes) => attributes.sourceId
          ? { [editorNodeIdAttribute]: attributes.sourceId }
          : {}
      },
      sourceClass: {
        default: null,
        parseHTML: (element) => element.getAttribute("class"),
        renderHTML: (attributes) => attributes.sourceClass ? { class: attributes.sourceClass } : {}
      },
      sourceStyle: {
        default: null,
        parseHTML: (element) => element.getAttribute("style"),
        renderHTML: (attributes) => attributes.sourceStyle ? { style: attributes.sourceStyle } : {}
      }
    };
  },
  parseHTML() {
    return [{ tag: `span[${editorNodeIdAttribute}]` }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", HTMLAttributes, 0];
  }
});

const editorExtensions = [
  StarterKit.configure({}),
  TextStyle,
  Color.configure({ types: ["textStyle"] }),
  FontFamily,
  FontSize,
  Highlight.configure({ multicolor: true }),
  Underline,
  EmailLink,
  Image.configure({ inline: false, allowBase64: false }),
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  BlockBackground,
  TextIndent,
  Table.configure({ resizable: false }),
  TableRow,
  TableHeader,
  TableCell,
  EmailSpacer,
  EmailColumns,
  EmailColumn,
  SourceElementId,
  SourceSpan
];

function isSafeColor(value) {
  return /^#[0-9a-f]{6}$/i.test(value);
}

function removeUnsafeMarkup(documentNode) {
  documentNode.querySelectorAll("script, iframe, object, embed, form, input, video, audio").forEach((element) => element.remove());
  documentNode.querySelectorAll("style").forEach((style) => {
    style.textContent = style.textContent
      .replace(/@import[^;]+;?/gi, "")
      .replace(/url\s*\([^)]*\)/gi, "none")
      .replace(/(?:expression\s*\(|javascript:|vbscript:|-moz-binding)/gi, "");
  });
  documentNode.querySelectorAll("*").forEach((element) => {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (name.startsWith("on") || name === "srcdoc") {
        element.removeAttribute(attribute.name);
      } else if (["href", "src", "xlink:href", "action", "formaction"].includes(name)) {
        if (/^(?:javascript|vbscript|data):/i.test(value)) element.removeAttribute(attribute.name);
      } else if (name === "style" && /(?:expression\s*\(|javascript:|vbscript:|-moz-binding)/i.test(value)) {
        element.removeAttribute(attribute.name);
      }
    }
  });
  return documentNode;
}

function getEmailStyles(value) {
  const parsed = new DOMParser().parseFromString(value, "text/html");
  removeUnsafeMarkup(parsed);
  return [...parsed.querySelectorAll("head style")]
    .map((style) => style.textContent.trim())
    .filter(Boolean)
    .join("\n");
}

function makeResponsivePreviewHtml(value) {
  const parsed = new DOMParser().parseFromString(value, "text/html");
  const style = parsed.createElement("style");
  style.textContent = `
    html, body {
      box-sizing: border-box !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      overflow-x: hidden !important;
    }
    body {
      margin-left: 0 !important;
      margin-right: 0 !important;
    }
    table {
      max-width: 100% !important;
    }
    td, th {
      overflow-wrap: anywhere;
    }
    img, video {
      height: auto !important;
      max-width: 100% !important;
    }
  `;
  parsed.head.append(style);
  const doctype = parsed.doctype ? "<!doctype html>\n" : "";
  return `${doctype}${parsed.documentElement.outerHTML}`;
}

function getSourceElementMap(documentNode) {
  return new Map(
    [...documentNode.querySelectorAll(`[${editorNodeIdAttribute}]`)]
      .map((element) => [element.getAttribute(editorNodeIdAttribute), element])
  );
}

function getVisualBlockIds(value) {
  const parsed = new DOMParser().parseFromString(value, "text/html");
  return new Set(
    [...parsed.body.querySelectorAll(visualBlockSelector)]
      .map((element) => element.getAttribute(editorNodeIdAttribute))
      .filter(Boolean)
  );
}

function prepareVisualSource(value) {
  const sourceDocument = new DOMParser().parseFromString(value, "text/html");
  removeUnsafeMarkup(sourceDocument);

  const plainTextDivs = [...sourceDocument.body.querySelectorAll("div")]
    .filter((element) => (
      !element.querySelector("p, h1, h2, h3, h4, h5, h6, blockquote, table, ul, ol, li, div") &&
      element.textContent.trim()
    ));

  sourceDocument.body.querySelectorAll(
    "p, h1, h2, h3, h4, h5, h6, li, blockquote, hr, img, span, div[data-email-spacer], div[data-email-columns]"
  ).forEach((element) => {
    element.setAttribute(editorNodeIdAttribute, createEditorNodeId());
  });
  plainTextDivs.forEach((element) => {
    element.setAttribute(editorNodeIdAttribute, createEditorNodeId());
  });

  const editorDocument = sourceDocument.cloneNode(true);
  editorDocument.body.querySelectorAll(`div[${editorNodeIdAttribute}]`).forEach((element) => {
    if (!plainTextDivs.some((sourceElement) => sourceElement.getAttribute(editorNodeIdAttribute) === element.getAttribute(editorNodeIdAttribute))) {
      return;
    }

    const paragraph = editorDocument.createElement("p");
    paragraph.setAttribute(editorNodeIdAttribute, element.getAttribute(editorNodeIdAttribute));
    while (element.firstChild) paragraph.append(element.firstChild);
    element.replaceWith(paragraph);
  });

  return {
    sourceDocument,
    editorContent: editorDocument.body.innerHTML,
    sourceBlockIds: getVisualBlockIds(editorDocument.body.innerHTML)
  };
}

function mergeEditorAttributes(sourceElement, editorElement) {
  const hadIndent = sourceElement.hasAttribute("data-email-indent");
  const hadBackground = sourceElement.hasAttribute("data-email-background");

  for (const property of ["text-align", "margin-left", "background-color"]) {
    const value = editorElement.style.getPropertyValue(property);
    if (value) sourceElement.style.setProperty(property, value);
    else if (property === "margin-left" && hadIndent) sourceElement.style.removeProperty(property);
    else if (property === "background-color" && hadBackground) sourceElement.style.removeProperty(property);
  }

  for (const attribute of ["data-email-indent", "data-email-background", "align", "bgcolor"]) {
    if (editorElement.hasAttribute(attribute)) {
      sourceElement.setAttribute(attribute, editorElement.getAttribute(attribute));
    } else if (
      (attribute === "data-email-indent" && hadIndent) ||
      (attribute === "data-email-background" && hadBackground)
    ) {
      sourceElement.removeAttribute(attribute);
    }
  }
}

function updateSourceBlock(sourceDocument, sourceElement, editorElement) {
  if (editorElement.matches("img")) {
    for (const attribute of ["src", "alt", "title", "width", "height"]) {
      if (editorElement.hasAttribute(attribute)) {
        sourceElement.setAttribute(attribute, editorElement.getAttribute(attribute));
      }
    }
    return;
  }

  if (!editorElement.matches("hr")) {
    if (
      sourceElement.tagName !== "DIV" &&
      sourceElement.tagName.toLowerCase() !== editorElement.tagName.toLowerCase() &&
      /^(?:p|h[1-6])$/.test(sourceElement.tagName.toLowerCase())
    ) {
      const replacement = sourceDocument.createElement(editorElement.tagName.toLowerCase());
      for (const attribute of [...sourceElement.attributes]) {
        replacement.setAttribute(attribute.name, attribute.value);
      }
      sourceElement.replaceWith(replacement);
      sourceElement = replacement;
    }

    sourceElement.innerHTML = editorElement.innerHTML;
  }

  mergeEditorAttributes(sourceElement, editorElement);
}

function insertNewSourceBlock(sourceDocument, sourceMap, visualBlocks, blockIndex, editorElement) {
  const getMappedNeighbor = (elements) => elements
    .map((element) => sourceMap.get(element.getAttribute(editorNodeIdAttribute)))
    .find((element) => element?.parentNode);
  const previous = getMappedNeighbor(visualBlocks.slice(0, blockIndex).reverse());
  const next = getMappedNeighbor(visualBlocks.slice(blockIndex + 1));
  const parent = previous?.parentNode || next?.parentNode || sourceDocument.body;
  const imported = sourceDocument.importNode(editorElement, true);

  if (next?.parentNode === parent) {
    parent.insertBefore(imported, next);
  } else if (previous?.parentNode === parent) {
    parent.insertBefore(imported, previous.nextSibling);
  } else {
    parent.append(imported);
  }

  sourceMap.set(imported.getAttribute(editorNodeIdAttribute), imported);
  imported.querySelectorAll(`[${editorNodeIdAttribute}]`).forEach((element) => {
    sourceMap.set(element.getAttribute(editorNodeIdAttribute), element);
  });
  return imported;
}

function reorderSourceSiblings(sourceDocument, visualBlocks) {
  const sourceMap = getSourceElementMap(sourceDocument);
  const byParent = new Map();

  visualBlocks.forEach((visualElement) => {
    const id = visualElement.getAttribute(editorNodeIdAttribute);
    const sourceElement = sourceMap.get(id);
    if (!sourceElement?.parentElement) return;
    const siblings = byParent.get(sourceElement.parentElement) || [];
    siblings.push(sourceElement);
    byParent.set(sourceElement.parentElement, siblings);
  });

  byParent.forEach((desiredOrder, parent) => {
    const desiredSet = new Set(desiredOrder);
    const currentOrder = [...parent.children].filter((element) => desiredSet.has(element));
    if (currentOrder.length !== desiredOrder.length || currentOrder.length < 2) return;

    const targetIndexes = currentOrder.map((element) => [...parent.children].indexOf(element));
    if (targetIndexes.some((index, offset) => offset > 0 && index !== targetIndexes[offset - 1] + 1)) return;

    const afterTargets = currentOrder[currentOrder.length - 1].nextSibling;
    currentOrder.forEach((element) => element.remove());
    desiredOrder.forEach((element) => parent.insertBefore(element, afterTargets));
  });
}

function serializeVisualSource(sourceDocument) {
  const outputDocument = sourceDocument.cloneNode(true);
  outputDocument.querySelectorAll(`[${editorNodeIdAttribute}]`).forEach((element) => {
    element.removeAttribute(editorNodeIdAttribute);
  });

  outputDocument.body.querySelectorAll("div[data-email-spacer]").forEach((spacer) => {
    const height = Math.min(120, Math.max(8, Number(spacer.getAttribute("data-email-spacer")) || 24));
    const table = outputDocument.createElement("table");
    table.setAttribute("role", "presentation");
    table.setAttribute("width", "100%");
    table.setAttribute("cellpadding", "0");
    table.setAttribute("cellspacing", "0");
    table.setAttribute("border", "0");
    table.innerHTML = `<tbody><tr><td height="${height}" style="height:${height}px;line-height:${height}px;font-size:1px">&nbsp;</td></tr></tbody>`;
    spacer.replaceWith(table);
  });

  outputDocument.body.querySelectorAll("div[data-email-columns]").forEach((columns) => {
    const sourceColumns = [...columns.querySelectorAll(":scope > div[data-email-column]")];
    if (sourceColumns.length !== 2) return;
    const table = outputDocument.createElement("table");
    table.setAttribute("role", "presentation");
    table.setAttribute("width", "100%");
    table.setAttribute("cellpadding", "0");
    table.setAttribute("cellspacing", "0");
    table.setAttribute("border", "0");
    table.style.width = "100%";
    const row = outputDocument.createElement("tr");
    sourceColumns.forEach((sourceColumn) => {
      const cell = outputDocument.createElement("td");
      cell.setAttribute("width", "50%");
      cell.setAttribute("valign", "top");
      cell.style.width = "50%";
      cell.style.padding = "0 8px";
      cell.innerHTML = sourceColumn.innerHTML;
      row.append(cell);
    });
    const body = outputDocument.createElement("tbody");
    body.append(row);
    table.append(body);
    columns.replaceWith(table);
  });

  outputDocument.body.querySelectorAll("a[data-email-button='true']").forEach((anchor) => {
    anchor.style.cssText = [
      anchor.style.cssText,
      "display: inline-block",
      "padding: 12px 20px",
      "background-color: #087c83",
      "border-radius: 6px",
      "color: #ffffff",
      "font-weight: 700",
      "text-decoration: none"
    ].filter(Boolean).join("; ");
  });

  return `<!doctype html>\n${outputDocument.documentElement.outerHTML}`;
}

function mergeVisualChanges(sourceDocument, editorHtml, sourceBlockIds, ignoredEditorIds) {
  const editorDocument = new DOMParser().parseFromString(editorHtml, "text/html");
  const visualBlocks = [...editorDocument.body.querySelectorAll(visualBlockSelector)];
  const visualIds = new Set(
    visualBlocks.map((element) => element.getAttribute(editorNodeIdAttribute)).filter(Boolean)
  );
  let sourceMap = getSourceElementMap(sourceDocument);

  for (const id of sourceBlockIds) {
    if (!visualIds.has(id)) {
      sourceMap.get(id)?.remove();
    }
  }

  visualBlocks.forEach((editorElement, index) => {
    const id = editorElement.getAttribute(editorNodeIdAttribute);
    if (!id) return;

    const sourceElement = sourceMap.get(id);
    if (sourceElement) {
      updateSourceBlock(sourceDocument, sourceElement, editorElement);
      sourceMap = getSourceElementMap(sourceDocument);
      return;
    }

    if (ignoredEditorIds.has(id)) return;
    insertNewSourceBlock(sourceDocument, sourceMap, visualBlocks, index, editorElement);
    sourceMap = getSourceElementMap(sourceDocument);
  });

  reorderSourceSiblings(sourceDocument, visualBlocks.map((element) => {
    const id = element.getAttribute(editorNodeIdAttribute);
    return sourceMap.get(id) ? element : null;
  }).filter(Boolean));

  const nextSourceIds = new Set();
  visualBlocks.forEach((element) => {
    const id = element.getAttribute(editorNodeIdAttribute);
    if (id && sourceMap.has(id)) nextSourceIds.add(id);
  });
  sourceBlockIds.clear();
  nextSourceIds.forEach((id) => sourceBlockIds.add(id));

  return serializeVisualSource(sourceDocument);
}

function applyEmailBackgroundToDocument(documentNode, color) {
  documentNode.body.style.backgroundColor = color;
  const outerTable = documentNode.body.querySelector("table[width='100%']");
  if (outerTable) {
    outerTable.setAttribute("bgcolor", color);
    outerTable.style.backgroundColor = color;
  }
}

function updateEmailBackgroundInHtml(value, color) {
  const parsed = new DOMParser().parseFromString(value, "text/html");
  applyEmailBackgroundToDocument(parsed, color);
  const doctype = parsed.doctype ? "<!doctype html>\n" : "";
  return `${doctype}${parsed.documentElement.outerHTML}`;
}

function sanitizeForExport(value) {
  const parsed = new DOMParser().parseFromString(value, "text/html");
  removeUnsafeMarkup(parsed);
  return `<!doctype html>\n${parsed.documentElement.outerHTML}`;
}

function buildEmailHtml(content, backgroundColor, styles = "") {
  const safeBackground = isSafeColor(backgroundColor) ? backgroundColor : defaultEmailBackground;
  const parsed = new DOMParser().parseFromString(content, "text/html");
  removeUnsafeMarkup(parsed);

  parsed.body.querySelectorAll("p, h1, h2, h3, h4, h5, h6, blockquote").forEach((element) => {
    const defaults = element.matches("h1, h2, h3, h4, h5, h6")
      ? "margin: 0 0 16px; line-height: 1.3"
      : "margin: 0 0 16px; line-height: 1.55";
    if (!element.style.cssText.includes("margin")) element.style.cssText = `${defaults}; ${element.style.cssText}`;
  });

  parsed.body.querySelectorAll("img").forEach((image) => {
    image.setAttribute("border", "0");
    image.style.maxWidth = "100%";
    image.style.height = "auto";
    image.style.display = "block";
  });

  parsed.body.querySelectorAll("a[data-email-button='true']").forEach((anchor) => {
    anchor.style.cssText = [
      anchor.style.cssText,
      "display: inline-block",
      "padding: 12px 20px",
      "background-color: #087c83",
      "border-radius: 6px",
      "color: #ffffff",
      "font-weight: 700",
      "text-decoration: none"
    ].filter(Boolean).join("; ");
  });

  parsed.body.querySelectorAll("div[data-email-spacer]").forEach((spacer) => {
    const height = Math.min(120, Math.max(8, Number(spacer.getAttribute("data-email-spacer")) || 24));
    const table = parsed.createElement("table");
    table.setAttribute("role", "presentation");
    table.setAttribute("width", "100%");
    table.setAttribute("cellpadding", "0");
    table.setAttribute("cellspacing", "0");
    table.setAttribute("border", "0");
    table.innerHTML = `<tbody><tr><td height="${height}" style="height:${height}px;line-height:${height}px;font-size:1px">&nbsp;</td></tr></tbody>`;
    spacer.replaceWith(table);
  });

  parsed.body.querySelectorAll("div[data-email-columns]").forEach((columns) => {
    const sourceColumns = [...columns.querySelectorAll(":scope > div[data-email-column]")];
    if (sourceColumns.length !== 2) return;
    const table = parsed.createElement("table");
    table.setAttribute("role", "presentation");
    table.setAttribute("width", "100%");
    table.setAttribute("cellpadding", "0");
    table.setAttribute("cellspacing", "0");
    table.setAttribute("border", "0");
    table.style.width = "100%";
    const row = parsed.createElement("tr");
    sourceColumns.forEach((sourceColumn) => {
      const cell = parsed.createElement("td");
      cell.setAttribute("width", "50%");
      cell.setAttribute("valign", "top");
      cell.style.width = "50%";
      cell.style.padding = "0 8px";
      cell.innerHTML = sourceColumn.innerHTML;
      row.append(cell);
    });
    const body = parsed.createElement("tbody");
    body.append(row);
    table.append(body);
    columns.replaceWith(table);
  });

  parsed.body.querySelectorAll("hr").forEach((rule) => {
    rule.setAttribute("role", "separator");
    rule.style.cssText = "border: 0; border-top: 1px solid #d6e0e2; margin: 20px 0";
  });

  const bodyHtml = parsed.body.innerHTML;
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Email preview</title>${styles ? `<style>${styles}</style>` : ""}</head>
<body style="margin:0;padding:0;background-color:${safeBackground};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${safeBackground}" style="width:100%;background-color:${safeBackground};">
    <tbody><tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background-color:#ffffff;border-collapse:collapse;">
        <tbody><tr><td style="padding:32px 28px;color:#18323a;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.55;">${bodyHtml}</td></tr></tbody>
      </table>
    </td></tr></tbody>
  </table>
</body>
</html>`;
}

function requestJson(response) {
  return response.json().then((body) => {
    if (!response.ok) throw new Error(body.error || "The request could not be completed.");
    return body;
  });
}

function ToolbarButton({ label, onClick, active = false, disabled = false, children }) {
  return (
    <button
      type="button"
      className="email-toolbar-button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function findCurrentTopLevelBlock(editor) {
  const selectionPosition = editor.state.selection.from;
  let match = null;
  let position = 0;
  editor.state.doc.forEach((node, index) => {
    const end = position + node.nodeSize;
    if (selectionPosition >= position && selectionPosition <= end) {
      match = { index, start: position, node };
    }
    position = end;
  });
  return match;
}

function moveCurrentBlock(editor, direction) {
  const selected = findCurrentTopLevelBlock(editor);
  if (!selected) return;
  const targetIndex = selected.index + direction;
  if (targetIndex < 0 || targetIndex >= editor.state.doc.childCount) return;

  const nodes = [];
  editor.state.doc.forEach((node) => nodes.push(node));
  [nodes[selected.index], nodes[targetIndex]] = [nodes[targetIndex], nodes[selected.index]];
  const transaction = editor.state.tr.replaceWith(
    0,
    editor.state.doc.content.size,
    editor.state.schema.nodes.doc.create(null, nodes).content
  );
  let newStart = 0;
  for (let index = 0; index < targetIndex; index += 1) newStart += nodes[index].nodeSize;
  editor.view.dispatch(transaction.setSelection(TextSelection.near(transaction.doc.resolve(Math.min(newStart + 1, transaction.doc.content.size)))));
  editor.view.focus();
}

function deleteCurrentBlock(editor) {
  const selected = findCurrentTopLevelBlock(editor);
  if (!selected) return;
  const transaction = editor.state.tr.delete(selected.start, selected.start + selected.node.nodeSize);
  if (transaction.doc.childCount === 0) {
    transaction.insert(0, editor.state.schema.nodes.paragraph.create());
  }
  editor.view.dispatch(transaction);
  editor.view.focus();
}

export default function EmailBuilder() {
  const [templates, setTemplates] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [activeTemplateId, setActiveTemplateId] = useState("");
  const [activeDraftId, setActiveDraftId] = useState("");
  const [activeTitle, setActiveTitle] = useState("");
  const [rawHtml, setRawHtml] = useState("");
  const [emailBackground, setEmailBackground] = useState(defaultEmailBackground);
  const [isHtmlMode, setIsHtmlMode] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [message, setMessage] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [insertDialog, setInsertDialog] = useState(null);
  const [insertLabel, setInsertLabel] = useState("");
  const [insertUrl, setInsertUrl] = useState("");
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const fileInputRef = useRef(null);
  const htmlModeRef = useRef(false);
  const suppressVisualSyncRef = useRef(false);
  const backgroundRef = useRef(defaultEmailBackground);
  const stylesRef = useRef("");
  const sourceDocumentRef = useRef(null);
  const sourceBlockIdsRef = useRef(new Set());
  const ignoredEditorIdsRef = useRef(new Set());
  const saveSequence = useRef(0);

  const editor = useEditor({
    extensions: editorExtensions,
    content: "",
    immediatelyRender: false,
    onUpdate: ({ editor: currentEditor }) => {
      if (htmlModeRef.current || suppressVisualSyncRef.current) return;
      const sourceDocument = sourceDocumentRef.current;
      setRawHtml(sourceDocument
        ? mergeVisualChanges(
          sourceDocument,
          currentEditor.getHTML(),
          sourceBlockIdsRef.current,
          ignoredEditorIdsRef.current
        )
        : buildEmailHtml(currentEditor.getHTML(), backgroundRef.current, stylesRef.current));
    }
  });

  const previewHtml = useMemo(() => makeResponsivePreviewHtml(rawHtml), [rawHtml]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/email-builder/templates").then(requestJson),
      fetch("/api/email-builder/workspace").then(requestJson)
    ]).then(([templateList, draftList]) => {
      if (!active) return;
      setTemplates(templateList);
      setDrafts(draftList);
      setErrorMessage("");
    }).catch((error) => {
      if (active) setErrorMessage(error.message || "Unable to load the email library.");
    }).finally(() => {
      if (active) setIsLoading(false);
    });

    return () => { active = false; };
  }, []);

  useEffect(() => {
    backgroundRef.current = emailBackground;
  }, [emailBackground]);

  useEffect(() => {
    htmlModeRef.current = isHtmlMode;
  }, [isHtmlMode]);

  useEffect(() => {
    editor?.setEditable(Boolean(activeTemplateId || activeDraftId));
  }, [editor, activeTemplateId, activeDraftId]);

  useEffect(() => {
    if (!activeDraftId || !activeTitle.trim() || !rawHtml || rawHtml.length > emailMaximumSize) return undefined;
    const draftId = activeDraftId;
    const sequence = ++saveSequence.current;
    const timeout = window.setTimeout(async () => {
      setSaveMessage("Saving changes…");
      try {
        await requestJson(await fetch(`/api/email-builder/workspace/${draftId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: activeTitle, html: rawHtml })
        }));
        if (sequence === saveSequence.current) {
          setSaveMessage("All changes saved");
          setDrafts((current) => current.map((draft) => draft.id === draftId
            ? { ...draft, title: activeTitle, html: rawHtml, updatedAt: new Date().toISOString() }
            : draft));
        }
      } catch (error) {
        if (sequence === saveSequence.current) {
          setSaveMessage(error.message || "Could not save this draft.");
        }
      }
    }, 850);

    return () => window.clearTimeout(timeout);
  }, [activeDraftId, activeTitle, rawHtml]);

  const setVisualEditorContent = useCallback((html) => {
    if (!editor) return;
    const preparedSource = prepareVisualSource(html);
    sourceDocumentRef.current = preparedSource.sourceDocument;
    sourceBlockIdsRef.current = preparedSource.sourceBlockIds;
    suppressVisualSyncRef.current = true;
    try {
      editor.commands.setContent(preparedSource.editorContent || "<p></p>", { emitUpdate: false });
    } finally {
      suppressVisualSyncRef.current = false;
    }
    const parsedEditorIds = getVisualBlockIds(editor.getHTML());
    sourceBlockIdsRef.current = new Set(
      [...sourceBlockIdsRef.current].filter((id) => parsedEditorIds.has(id))
    );
    ignoredEditorIdsRef.current = new Set(
      [...parsedEditorIds].filter((id) => !sourceBlockIdsRef.current.has(id))
    );
  }, [editor]);

  const loadHtmlIntoEditor = useCallback((html, background = defaultEmailBackground) => {
    if (!editor) return;
    htmlModeRef.current = false;
    setIsHtmlMode(false);
    backgroundRef.current = background;
    stylesRef.current = getEmailStyles(html);
    setEmailBackground(background);
    setVisualEditorContent(html);
    setRawHtml(html);
  }, [editor, setVisualEditorContent]);

  async function loadTemplate(template) {
    if (template.fileType === "pdf") {
      try {
        const response = await fetch(`/api/email-builder/templates/${template.id}?download=1`);
        if (!response.ok) throw new Error("Unable to download this reference PDF.");
        const file = await response.blob();
        const url = URL.createObjectURL(file);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = template.fileName;
        anchor.click();
        URL.revokeObjectURL(url);
      } catch (error) {
        setErrorMessage(error.message || "Unable to download this PDF.");
      }
      return;
    }

    setIsLoadingTemplate(true);
    setErrorMessage("");
    setMessage("");
    try {
      const loaded = await requestJson(await fetch(`/api/email-builder/templates/${template.id}`));
      setActiveTemplateId(loaded.id);
      setActiveDraftId("");
      setActiveTitle(loaded.title);
      setSaveMessage("");
      loadHtmlIntoEditor(loaded.html);
    } catch (error) {
      setErrorMessage(error.message || "Unable to open this template.");
    } finally {
      setIsLoadingTemplate(false);
    }
  }

  function loadDraft(draft) {
    setErrorMessage("");
    setMessage("");
    setActiveTemplateId(draft.templateId || "");
    setActiveDraftId(draft.id);
    setActiveTitle(draft.title);
    setSaveMessage("All changes saved");
    loadHtmlIntoEditor(draft.html);
  }

  async function uploadTemplate(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setErrorMessage("");
    setIsUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const template = await requestJson(await fetch("/api/email-builder/templates", {
        method: "POST",
        body
      }));
      setTemplates((current) => [template, ...current]);
      setMessage(`${template.title} was added to the template library.`);
      if (template.fileType !== "pdf") await loadTemplate(template);
    } catch (error) {
      setErrorMessage(error.message || "Unable to upload this template.");
    } finally {
      setIsUploading(false);
    }
  }

  async function cloneToWorkspace() {
    if (!activeTemplateId || !rawHtml.trim()) return;
    setErrorMessage("");
    try {
      const draft = await requestJson(await fetch("/api/email-builder/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: activeTitle.trim() || "Untitled email",
          html: rawHtml,
          templateId: activeTemplateId
        })
      }));
      setDrafts((current) => [draft, ...current]);
      setActiveDraftId(draft.id);
      setActiveTitle(draft.title);
      setSaveMessage("All changes saved");
      setMessage("A personal copy is now saved in your workspace.");
    } catch (error) {
      setErrorMessage(error.message || "Unable to clone this template.");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setErrorMessage("");
    try {
      await requestJson(await fetch(
        `/api/email-builder/${deleteTarget.kind === "template" ? "templates" : "workspace"}/${deleteTarget.id}`,
        { method: "DELETE" }
      ));
      if (deleteTarget.kind === "template") {
        setTemplates((current) => current.filter((template) => template.id !== deleteTarget.id));
        if (activeTemplateId === deleteTarget.id && !activeDraftId) {
          setActiveTemplateId("");
          setActiveTitle("");
          setRawHtml("");
          editor?.commands.clearContent();
        }
      } else {
        setDrafts((current) => current.filter((draft) => draft.id !== deleteTarget.id));
        if (activeDraftId === deleteTarget.id) {
          setActiveDraftId("");
          setActiveTemplateId("");
          setActiveTitle("");
          setRawHtml("");
          editor?.commands.clearContent();
        }
      }
      setMessage(deleteTarget.kind === "template" ? "Template deleted." : "Workspace draft deleted.");
      setDeleteTarget(null);
    } catch (error) {
      setErrorMessage(error.message || "Unable to delete this item.");
    }
  }

  function changeEditorMode(nextMode) {
    if (nextMode === isHtmlMode || !editor) return;
    if (nextMode) {
      htmlModeRef.current = true;
      setIsHtmlMode(true);
      return;
    }

    try {
      htmlModeRef.current = false;
      stylesRef.current = getEmailStyles(rawHtml);
      setVisualEditorContent(rawHtml);
      setIsHtmlMode(false);
    } catch {
      setErrorMessage("The HTML could not be read as visual content. Your source remains unchanged in HTML mode.");
    }
  }

  function updateRawHtml(value) {
    setRawHtml(value);
    setMessage("");
  }

  function updateEmailBackground(value) {
    if (!isSafeColor(value)) return;
    backgroundRef.current = value;
    setEmailBackground(value);
    if (!isHtmlMode && sourceDocumentRef.current) {
      applyEmailBackgroundToDocument(sourceDocumentRef.current, value);
      setRawHtml(serializeVisualSource(sourceDocumentRef.current));
    } else {
      setRawHtml(updateEmailBackgroundInHtml(rawHtml, value));
    }
  }

  function insertSection(type) {
    if (!editor) return;
    switch (type) {
      case "text":
        editor.chain().focus().insertContent("<p>Write your email text here.</p>").run();
        break;
      case "image":
      case "button":
      case "link":
        setInsertUrl("");
        setInsertLabel(type === "image" ? "Describe the image" : type === "button" ? "Learn more" : "Link text");
        setIsEditingExisting(type === "image" ? editor.isActive("image") : editor.isActive("link"));
        setInsertDialog(type);
        break;
      case "divider":
        editor.chain().focus().setHorizontalRule().run();
        break;
      case "spacer":
        editor.chain().focus().insertContent({ type: "emailSpacer", attrs: { height: 24 } }).run();
        break;
      case "columns":
        editor.chain().focus().insertContent({
          type: "emailColumns",
          content: [
            { type: "emailColumn", content: [{ type: "paragraph", content: [{ type: "text", text: "First column" }] }] },
            { type: "emailColumn", content: [{ type: "paragraph", content: [{ type: "text", text: "Second column" }] }] }
          ]
        }).run();
        break;
      default:
        break;
    }
  }

  function saveInsertDialog(event) {
    event.preventDefault();
    if (!editor) return;
    try {
      const url = new URL(insertUrl);
      const allowedProtocols = insertDialog === "image" ? ["https:", "http:"] : ["https:", "http:", "mailto:"];
      if (!allowedProtocols.includes(url.protocol)) {
        throw new Error("Use a web address or email link.");
      }
    } catch {
      setErrorMessage(insertDialog === "image"
        ? "Enter a valid https:// or http:// image URL."
        : "Enter a valid https://, http://, or mailto: link.");
      return;
    }

    const safeText = insertLabel.trim() || (insertDialog === "image" ? "Email image" : "Click here");
    if (insertDialog === "image") {
      if (isEditingExisting) {
        editor.chain().focus().updateAttributes("image", { src: insertUrl.trim(), alt: safeText, title: safeText }).run();
      } else {
        editor.chain().focus().setImage({ src: insertUrl.trim(), alt: safeText, title: safeText }).run();
      }
    } else if (insertDialog === "link" && isEditingExisting) {
      editor.chain().focus().extendMarkRange("link").setLink({ href: insertUrl.trim(), target: "_blank" }).run();
    } else if (insertDialog === "link" && !editor.state.selection.empty) {
      editor.chain().focus().setLink({ href: insertUrl.trim(), target: "_blank" }).run();
    } else {
      const mark = insertDialog === "button"
        ? { type: "link", attrs: { href: insertUrl.trim(), target: "_blank", emailButton: true } }
        : { type: "link", attrs: { href: insertUrl.trim(), target: "_blank" } };
      editor.chain().focus().insertContent({
        type: "paragraph",
        attrs: insertDialog === "button" ? { textAlign: "center" } : {},
        content: [{ type: "text", text: safeText, marks: [mark] }]
      }).run();
    }
    setInsertDialog(null);
    setIsEditingExisting(false);
    setErrorMessage("");
  }

  async function copyHtml() {
    if (!rawHtml.trim()) return;
    try {
      await navigator.clipboard.writeText(sanitizeForExport(rawHtml));
      setMessage("Email HTML copied to the clipboard.");
      setErrorMessage("");
    } catch (error) {
      setErrorMessage(error.message || "Clipboard access was denied. Check your browser permissions and try again.");
    }
  }

  async function downloadPdf(template) {
    try {
      const response = await fetch(`/api/email-builder/templates/${template.id}?download=1`);
      if (!response.ok) throw new Error("Unable to download this reference PDF.");
      const file = await response.blob();
      const url = URL.createObjectURL(file);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = template.fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setErrorMessage(error.message || "Unable to download this PDF.");
    }
  }

  const hasEmail = Boolean(activeTemplateId || activeDraftId);
  const selectedBlock = editor ? findCurrentTopLevelBlock(editor) : null;

  return (
    <div className="email-builder-page">
      <header className="email-builder-heading">
        <div>
          <h1>Email Builder</h1>
          <p>Start from a shared template, then make and save your own version.</p>
        </div>
      </header>

      {errorMessage && <div className="email-builder-alert" role="alert">{errorMessage}</div>}
      {message && !errorMessage && <div className="email-builder-notice" role="status"><FiCheck aria-hidden="true" />{message}</div>}

      <div className="email-builder-layout">
        <aside className="email-library" aria-label="Email templates and workspace">
          <div className="email-library-section">
            <label
              className={`email-upload-button${isUploading ? " is-disabled" : ""}`}
              title="Supported formats: HTML, HTM, EML, TXT, or PDF reference · 2 MB editable / 8 MB PDF"
            >
              <FiUpload aria-hidden="true" />
              <span>{isUploading ? "Uploading…" : "Upload template"}</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".html,.htm,.eml,.txt,.pdf,text/html,text/plain,message/rfc822,application/pdf"
                disabled={isUploading}
                onChange={uploadTemplate}
              />
            </label>
          </div>
          
          <div className="email-library-section email-workspace-section">
            <div className="email-library-heading">
              <div>
                <h2>Templates</h2>
              </div>
              <span className="email-count">{templates.length}</span>
            </div>
            {isLoading ? (
              <p className="email-library-empty">Loading templates…</p>
            ) : templates.length === 0 ? (
              <div className="email-library-empty">
                <FiFileText aria-hidden="true" />
                <strong>No templates yet</strong>
                <span>Upload an HTML, EML, or text email to start the library.</span>
              </div>
            ) : (
              <ul className="email-library-list">
                {templates.map((template) => (
                  <li key={template.id}>
                    <button
                      type="button"
                      className={`email-library-item${activeTemplateId === template.id && !activeDraftId ? " is-selected" : ""}`}
                      onClick={() => loadTemplate(template)}
                      disabled={isLoadingTemplate}
                    >
                      <span className="email-library-item-icon"><FiMail aria-hidden="true" /></span>
                      <span className="email-library-item-copy">
                        <strong>{template.title}</strong>
                        <small>{template.fileName}</small>
                      </span>
                    </button>
                    <div className="email-library-item-actions">
                      {template.fileType === "pdf" && (
                        <button type="button" onClick={() => downloadPdf(template)} aria-label={`Download ${template.title} reference PDF`} title="Download PDF reference">
                          <FiDownload aria-hidden="true" />
                        </button>
                      )}
                      <button type="button" onClick={() => setDeleteTarget({ kind: "template", id: template.id, title: template.title })} aria-label={`Delete ${template.title}`} title="Delete template">
                        <FiTrash2 aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="email-library-section email-workspace-section">
            <div className="email-library-heading">
              <div>
                <h2>Workspace</h2>
              </div>
              <span className="email-count">{drafts.length}</span>
            </div>
            {drafts.length === 0 ? (
              <p className="email-workspace-empty">Clone a template to create your first saved email.</p>
            ) : (
              <ul className="email-library-list">
                {drafts.map((draft) => (
                  <li key={draft.id}>
                    <button
                      type="button"
                      className={`email-library-item${activeDraftId === draft.id ? " is-selected" : ""}`}
                      onClick={() => loadDraft(draft)}
                    >
                      <span className="email-library-item-icon is-draft"><FiFileText aria-hidden="true" /></span>
                      <span className="email-library-item-copy">
                        <strong>{draft.title}</strong>
                        <small>Saved {new Date(draft.updatedAt).toLocaleDateString()}</small>
                      </span>
                    </button>
                    <div className="email-library-item-actions">
                      <button type="button" onClick={() => setDeleteTarget({ kind: "draft", id: draft.id, title: draft.title })} aria-label={`Delete ${draft.title}`} title="Delete draft">
                        <FiTrash2 aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        <section className="email-workbench" aria-label="Email editor">
          {!hasEmail ? (
            <div className="email-empty-canvas">
              <span className="email-empty-icon"><FiMail aria-hidden="true" /></span>
              <h2>Choose a template to begin</h2>
              <p>Select an editable template from the library, or upload your own HTML, EML, or text email.</p>
              {templates.length === 0 && !isLoading && (
                <button type="button" className="email-primary-button" onClick={() => fileInputRef.current?.click()}>
                  <FiUpload aria-hidden="true" /> Upload your first template
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="email-workbench-header">
                <div className="email-workbench-title">
                  <span className="email-builder-eyebrow">{activeDraftId ? "WORKSPACE ITEM" : "TEMPLATE PREVIEW"}</span>
                  <input
                    className="email-title-input"
                    value={activeTitle}
                    maxLength={160}
                    onChange={(event) => setActiveTitle(event.target.value)}
                    aria-label="Email title"
                  />
                </div>
                <div className="email-workbench-actions">
                  {activeDraftId ? (
                    <span className={`email-save-state${saveMessage.includes("Could") ? " is-error" : ""}`} role="status">{saveMessage}</span>
                  ) : (
                    <button type="button" className="email-primary-button" onClick={cloneToWorkspace} disabled={!rawHtml.trim()}>
                      <FiCopy aria-hidden="true" /> Clone to workspace
                    </button>
                  )}
                  <button type="button" className="email-secondary-button" onClick={copyHtml} disabled={!rawHtml.trim()}>
                    <FiCopy aria-hidden="true" /> Copy HTML
                  </button>
                </div>
              </div>

              {!activeDraftId && (
                <div className="email-template-note">
                  This is a working preview. Clone it to your workspace to save edits without changing the shared template.
                </div>
              )}

              <div className="email-editor-toolbar" aria-label="Email formatting tools">
                <div className="email-toolbar-group">
                  <ToolbarButton label="Undo" disabled={!editor?.can().undo()} onClick={() => editor?.chain().focus().undo().run()}><FiRotateCcw /></ToolbarButton>
                  <ToolbarButton label="Redo" disabled={!editor?.can().redo()} onClick={() => editor?.chain().focus().redo().run()}><FiRotateCw /></ToolbarButton>
                </div>
                <div className="email-toolbar-divider" />
                <select
                  aria-label="Font"
                  className="email-toolbar-select email-font-select"
                  defaultValue="Arial, Helvetica, sans-serif"
                  disabled={!editor}
                  onChange={(event) => editor?.chain().focus().setFontFamily(event.target.value).run()}
                >
                  <option value="Arial, Helvetica, sans-serif">Arial</option>
                  <option value="Georgia, serif">Georgia</option>
                  <option value="Tahoma, sans-serif">Tahoma</option>
                  <option value="Verdana, sans-serif">Verdana</option>
                  <option value="Trebuchet MS, sans-serif">Trebuchet MS</option>
                  <option value="Times New Roman, serif">Times New Roman</option>
                </select>
                <select
                  aria-label="Font size"
                  className="email-toolbar-select email-size-select"
                  defaultValue="16px"
                  disabled={!editor}
                  onChange={(event) => {
                    if (event.target.value) {
                      editor?.chain().focus().setMark("textStyle", { fontSize: event.target.value }).run();
                    } else {
                      editor?.chain().focus().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run();
                    }
                  }}
                >
                  <option value="13px">Small</option>
                  <option value="16px">Normal</option>
                  <option value="20px">Large</option>
                  <option value="28px">Huge</option>
                </select>
                <div className="email-toolbar-divider" />
                <div className="email-toolbar-group">
                  <ToolbarButton label="Bold" active={Boolean(editor?.isActive("bold"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleBold().run()}><FiBold /></ToolbarButton>
                  <ToolbarButton label="Italic" active={Boolean(editor?.isActive("italic"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleItalic().run()}><FiItalic /></ToolbarButton>
                  <ToolbarButton label="Underline" active={Boolean(editor?.isActive("underline"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleUnderline().run()}><FiUnderline /></ToolbarButton>
                  <ToolbarButton label="Strikethrough" active={Boolean(editor?.isActive("strike"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleStrike().run()}><span className="email-strike-icon">S</span></ToolbarButton>
                </div>
                <div className="email-toolbar-divider" />
                <div className="email-toolbar-group">
                  <label className="email-color-tool" title="Text color">
                    <span>A</span><input aria-label="Text color" type="color" defaultValue="#18323a" disabled={!editor} onChange={(event) => editor?.chain().focus().setColor(event.target.value).run()} />
                  </label>
                  <label className="email-color-tool is-highlight" title="Text background color">
                    <span>▰</span><input aria-label="Text background color" type="color" defaultValue="#fff3a6" disabled={!editor} onChange={(event) => editor?.chain().focus().setHighlight({ color: event.target.value }).run()} />
                  </label>
                  <label className="email-color-tool is-section-color" title="Section background color">
                    <span>▣</span><input aria-label="Section background color" type="color" defaultValue="#f1f6f7" disabled={!editor} onChange={(event) => {
                      const blockType = editor?.isActive("heading") ? "heading" : editor?.isActive("tableCell") ? "tableCell" : "paragraph";
                      editor?.chain().focus().updateAttributes(blockType, { backgroundColor: event.target.value }).run();
                    }} />
                  </label>
                  <label className="email-color-tool is-email-color" title="Email background color">
                    <span>▧</span><input aria-label="Email background color" type="color" value={emailBackground} disabled={!editor} onChange={(event) => updateEmailBackground(event.target.value)} />
                  </label>
                </div>
                <div className="email-toolbar-divider" />
                <div className="email-toolbar-group">
                  <ToolbarButton label="Align left" active={Boolean(editor?.isActive({ textAlign: "left" }))} disabled={!editor} onClick={() => editor?.chain().focus().setTextAlign("left").run()}><FiAlignLeft /></ToolbarButton>
                  <ToolbarButton label="Align center" active={Boolean(editor?.isActive({ textAlign: "center" }))} disabled={!editor} onClick={() => editor?.chain().focus().setTextAlign("center").run()}><FiAlignCenter /></ToolbarButton>
                  <ToolbarButton label="Align right" active={Boolean(editor?.isActive({ textAlign: "right" }))} disabled={!editor} onClick={() => editor?.chain().focus().setTextAlign("right").run()}><FiAlignRight /></ToolbarButton>
                  <ToolbarButton label="Numbered list" active={Boolean(editor?.isActive("orderedList"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleOrderedList().run()}><FiList /></ToolbarButton>
                  <ToolbarButton label="Bulleted list" active={Boolean(editor?.isActive("bulletList"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleBulletList().run()}><FiMoreHorizontal /></ToolbarButton>
                  <ToolbarButton label="Indent less" disabled={!editor} onClick={() => {
                    const type = editor?.isActive("heading") ? "heading" : "paragraph";
                    const level = Number(editor?.getAttributes(type).indentLevel || 0);
                    editor?.chain().focus().updateAttributes(type, { indentLevel: Math.max(0, level - 1) }).run();
                  }}><FiArrowLeft /></ToolbarButton>
                  <ToolbarButton label="Indent more" disabled={!editor} onClick={() => {
                    const type = editor?.isActive("heading") ? "heading" : "paragraph";
                    const level = Number(editor?.getAttributes(type).indentLevel || 0);
                    editor?.chain().focus().updateAttributes(type, { indentLevel: Math.min(5, level + 1) }).run();
                  }}><FiArrowRight /></ToolbarButton>
                  <ToolbarButton label="Quote" active={Boolean(editor?.isActive("blockquote"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleBlockquote().run()}><FiMessageSquare /></ToolbarButton>
                  <ToolbarButton label="Clear formatting" disabled={!editor} onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}><span className="email-clear-format">Tx</span></ToolbarButton>
                  <ToolbarButton label="Add or edit link" disabled={!editor} onClick={() => {
                    const existing = editor?.getAttributes("link").href || "";
                    setInsertLabel(editor?.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to) || "Link text");
                    setInsertUrl(existing);
                    setIsEditingExisting(Boolean(editor?.isActive("link")));
                    setInsertDialog("link");
                  }}><FiLink /></ToolbarButton>
                </div>
                <div className="email-toolbar-divider" />
                <div className="email-toolbar-group email-section-controls">
                  <label className="email-add-section-label" htmlFor="email-add-section">Add section</label>
                  <select id="email-add-section" className="email-toolbar-select" defaultValue="" disabled={!editor} onChange={(event) => {
                    if (event.target.value) insertSection(event.target.value);
                    event.target.value = "";
                  }}>
                    <option value="" disabled>Choose…</option>
                    <option value="text">Text</option>
                    <option value="image">Image</option>
                    <option value="button">Button</option>
                    <option value="divider">Divider</option>
                    <option value="spacer">Spacer</option>
                    <option value="columns">Two columns</option>
                  </select>
                  <ToolbarButton label="Move section up" disabled={!editor || !selectedBlock || selectedBlock.index === 0} onClick={() => moveCurrentBlock(editor, -1)}><FiArrowUp /></ToolbarButton>
                  <ToolbarButton label="Move section down" disabled={!editor || !selectedBlock || selectedBlock.index >= (editor?.state.doc.childCount || 0) - 1} onClick={() => moveCurrentBlock(editor, 1)}><FiArrowDown /></ToolbarButton>
                  <ToolbarButton label="Delete section" disabled={!editor || !selectedBlock} onClick={() => deleteCurrentBlock(editor)}><FiTrash2 /></ToolbarButton>
                </div>
              </div>

              <div className={`email-canvas-layout${isHtmlMode ? " is-html" : ""}`}>
                <section className="email-canvas-panel" aria-label={isHtmlMode ? "HTML source" : "Visual email editor"}>
                  <div className="email-canvas-toolbar">
                    <div className="email-mode-switch" role="tablist" aria-label="Editor mode">
                      <button type="button" role="tab" aria-selected={!isHtmlMode} className={!isHtmlMode ? "is-active" : ""} onClick={() => changeEditorMode(false)}>
                        <FiMail aria-hidden="true" /> Visual
                      </button>
                      <button type="button" role="tab" aria-selected={isHtmlMode} className={isHtmlMode ? "is-active" : ""} onClick={() => changeEditorMode(true)}>
                        <FiCode aria-hidden="true" /> HTML
                      </button>
                    </div>
                    <label className="email-canvas-background">
                      <span>Background</span>
                      <input type="color" value={emailBackground} onChange={(event) => {
                        if (isHtmlMode) {
                          updateEmailBackground(event.target.value);
                        } else {
                          updateEmailBackground(event.target.value);
                        }
                      }} />
                    </label>
                  </div>
                  {isHtmlMode ? (
                    <textarea
                      className="email-html-editor"
                      value={rawHtml}
                      maxLength={emailMaximumSize}
                      spellCheck={false}
                      aria-label="Email HTML source"
                      onChange={(event) => updateRawHtml(event.target.value)}
                    />
                  ) : (
                    <div className="email-visual-editor">
                      <EditorContent editor={editor} />
                    </div>
                  )}
                  {isHtmlMode && rawHtml.length >= emailMaximumSize && (
                    <p className="email-html-limit" role="status">The HTML has reached the 2 MB workspace limit.</p>
                  )}
                </section>

                <section className="email-preview-panel" aria-label="Live email preview">
                  <div className="email-preview-heading">
                    <div>
                      <span className="email-builder-eyebrow">LIVE PREVIEW</span>
                      <strong>{activeTitle || "Untitled email"}</strong>
                    </div>
                    <span className="email-preview-device">600 px</span>
                  </div>
                  <iframe
                    className="email-preview-frame"
                    title="Live email preview"
                    sandbox=""
                    srcDoc={previewHtml || "<!doctype html><html><body></body></html>"}
                  />
                </section>
              </div>
            </>
          )}
        </section>
      </div>

      {insertDialog && (
        <div className="email-dialog-backdrop" role="presentation">
          <form className="email-dialog" role="dialog" aria-modal="true" aria-labelledby="email-insert-title" onSubmit={saveInsertDialog}>
            <div className="email-dialog-heading">
              <div>
                <span className="email-builder-eyebrow">ADD CONTENT</span>
                <h2 id="email-insert-title">{insertDialog === "image" ? "Add an image" : insertDialog === "button" ? "Add a button" : "Add a link"}</h2>
              </div>
              <button type="button" className="email-icon-button" onClick={() => setInsertDialog(null)} aria-label="Close dialog"><FiX aria-hidden="true" /></button>
            </div>
            <label>
              <span>{insertDialog === "image" ? "Image URL" : "Destination URL"}</span>
              <input type="url" required value={insertUrl} onChange={(event) => setInsertUrl(event.target.value)} placeholder="https://example.com/…" />
            </label>
            <label>
              <span>{insertDialog === "image" ? "Alternative text" : insertDialog === "button" ? "Button label" : "Link text"}</span>
              <input type="text" maxLength={200} required value={insertLabel} onChange={(event) => setInsertLabel(event.target.value)} />
            </label>
            <div className="email-dialog-actions">
              <button type="button" className="email-secondary-button" onClick={() => setInsertDialog(null)}>Cancel</button>
              <button type="submit" className="email-primary-button"><FiPlus aria-hidden="true" /> Add</button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="email-dialog-backdrop" role="presentation">
          <section className="email-dialog" role="alertdialog" aria-modal="true" aria-labelledby="email-delete-title">
            <div className="email-dialog-heading">
              <div>
                <span className="email-builder-eyebrow">CONFIRM DELETE</span>
                <h2 id="email-delete-title">Delete {deleteTarget.kind === "template" ? "template" : "draft"}?</h2>
              </div>
              <button type="button" className="email-icon-button" onClick={() => setDeleteTarget(null)} aria-label="Cancel delete"><FiX aria-hidden="true" /></button>
            </div>
            <p><strong>{deleteTarget.title}</strong> will be permanently removed. This cannot be undone.</p>
            <div className="email-dialog-actions">
              <button type="button" className="email-secondary-button" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="email-danger-button" onClick={confirmDelete}><FiTrash2 aria-hidden="true" /> Delete</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

