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
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { FiAlignCenter, FiAlignLeft, FiAlignRight, FiAlertCircle, FiArrowLeft, FiArrowRight, FiArrowDown, FiArrowUp, FiBold, FiCheck, FiCode, FiCopy, FiDownload, FiFileText, FiImage, FiItalic, FiLink, FiList, FiMail, FiMessageSquare, FiMoreHorizontal, FiPlus, FiRotateCcw, FiRotateCw, FiTrash2, FiUnderline, FiUpload, FiX } from "react-icons/fi";

const emailMaximumSize = 2 * 1024 * 1024;
const defaultEmailBackground = "#ffffff";
const newTemplateHtml = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>New Template</title></head>
<body style="margin:0;padding:0;background-color:#f1f5f6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f5f6">
    <tbody><tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background-color:#ffffff;border-collapse:collapse;">
        <tbody>
          <tr data-email-section="true"><td align="center" bgcolor="#0c91d2" style="padding:40px 24px;background-color:#0c91d2;color:#ffffff;">
            <h1 style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:32px;line-height:1.25;color:#ffffff;">Your headline</h1>
          </td></tr>
          <tr data-email-section="true"><td style="padding:32px 28px;color:#18323a;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.55;">
            <p style="margin:0 0 16px;">Write your email message here.</p>
            <p style="margin:0;">Add images, buttons, columns, and more from the visual editor.</p>
          </td></tr>
          <tr data-email-section="true"><td align="center" bgcolor="#f1f5f6" style="padding:22px 20px;background-color:#f1f5f6;color:#71858a;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;">
            <p style="margin:0;">Your footer details and links go here.</p>
          </td></tr>
        </tbody>
      </table>
    </td></tr></tbody>
  </table>
</body>
</html>`;
const editorNodeIdAttribute = "data-email-builder-node-id";
const sectionCellOriginalStylesAttribute = "data-email-section-original-styles";
const visualBlockSelector = "table, tr, ul, ol, p, h1, h2, h3, h4, h5, h6, li, blockquote, hr, img, div[data-email-spacer], div[data-email-columns], div[data-email-column], div[data-email-container]";
const sourceNodeTypes = [ "paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote", "horizontalRule", "image", "table", "tableRow", "tableCell", "tableHeader", "emailSpacer", "emailColumns", "emailColumn", "emailContainer" ];
let nextEditorNodeId = 0;

function createEditorNodeId() {
  nextEditorNodeId += 1;
  return `email-node-${nextEditorNodeId}`;
}

function safeHexColor(value) {
  if (typeof value !== "string") return null;
  const hex = value.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
  if (hex) return `#${hex[1]}`;
  const shortHex = value.match(/^#([0-9a-f]{3})$/i);
  if (shortHex) return `#${shortHex[1].split("").map((part) => `${part}${part}`).join("")}`;
  const rgb = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:\d+(?:\.\d+)?%?))?\s*\)$/i);
  if (!rgb) return null;
  return `#${rgb.slice(1, 4).map((part) => Math.min(255, Number(part)).toString(16).padStart(2, "0")).join("")}`;
}

function colorOpacity(value) {
  if (typeof value !== "string") return 100;
  const hex = value.match(/^#[0-9a-f]{6}([0-9a-f]{2})$/i);
  if (hex) return Math.round((Number.parseInt(hex[1], 16) / 255) * 100);
  const rgba = value.match(/^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+|100%|\d+(?:\.\d+)?%)\s*\)$/i);
  if (!rgba) return 100;
  const alpha = rgba[1].endsWith("%")
    ? Number.parseFloat(rgba[1]) / 100
    : Number.parseFloat(rgba[1]);
  return Math.round(Math.min(1, Math.max(0, alpha)) * 100);
}

function safeOpacityValue(value, fallback = 100) {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 100 ? parsed : fallback;
}

function colorWithOpacity(value, opacity = 100) {
  const hex = safeHexColor(value);
  if (!hex) return null;
  const safeOpacity = safeOpacityValue(opacity);
  if (safeOpacity === 100) return hex;
  const channels = hex.slice(1).match(/.{2}/g).map((part) => Number.parseInt(part, 16));
  
  const alpha = safeOpacity / 100;
  return `rgba(${channels[0]}, ${channels[1]}, ${channels[2]}, ${alpha})`;
}

function safePixelValue(value, maximum = 1600) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= maximum ? Math.round(parsed) : null;
}

function splitCssList(value) {
  const parts = [];
  let depth = 0;
  let start = 0;
  
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === "(") depth += 1;
    else if (value[index] === ")") depth -= 1;
    else if (value[index] === "," && depth === 0) {
      parts.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(value.slice(start).trim());
  
  return parts;
}

function isSafeGradient(value) {
  if (typeof value !== "string") return false;
  const match = value.match(/^linear-gradient\(\s*(?:\d{1,3}(?:\.\d+)?deg|to\s+(?:top|right|bottom|left)(?:\s+(?:top|right|bottom|left))?)\s*,\s*(.+)\)$/i);
  if (!match) return false;
  const stops = splitCssList(match[1]);
  if (stops.length < 2 || stops.length > 5) return false;
  
  return stops.every((stop) => {
    const color = stop.match(/^(#[\da-f]{3,8}|rgba?\([^)]*\))(?:\s+\d+(?:\.\d+)?%)?$/i)?.[1];
    return Boolean(color && safeHexColor(color));
  });
}

function parseEmailDesign(element) {
  const designAttributes = [
    "data-email-design",
    "data-email-background",
    "data-email-background-opacity",
    "data-email-background-gradient",
    "data-email-border-color",
    "data-email-border-opacity",
    "data-email-border-width",
    "data-email-border-radius",
    "data-email-height",
    "data-email-divider-color",
    "data-email-divider-opacity",
    "data-email-divider-width",
    "data-email-padding-top",
    "data-email-padding-right",
    "data-email-padding-bottom",
    "data-email-padding-left",
    "data-email-margin-top",
    "data-email-margin-right",
    "data-email-margin-bottom",
    "data-email-margin-left"
  ];
  const hasInlineDesign = [
    "background-color",
    "background-image",
    "border",
    "border-radius",
    "border-top",
    "height",
    "min-height",
    "margin-top",
    "margin-right",
    "margin-bottom",
    "margin-left",
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left"
  ].some((property) => element.style.getPropertyValue(property));
  if (!designAttributes.some((attribute) => element.hasAttribute(attribute)) && !hasInlineDesign) {
    return null;
  }

  let stored = {};
  try {
    stored = JSON.parse(element.getAttribute("data-email-design") || "{}");
  } catch {
    stored = {};
  }

  const padding = {};
  const margin = {};
  for (const side of ["top", "right", "bottom", "left"]) {
    const dataValue = element.getAttribute(`data-email-padding-${side}`);
    const styleValue = element.style.getPropertyValue(`padding-${side}`);
    const value = safePixelValue(stored.padding?.[side] ?? dataValue ?? styleValue);
    if (value !== null) padding[side] = value;
    const marginValue = safePixelValue(
      stored.margin?.[side] ??
      element.getAttribute(`data-email-margin-${side}`) ??
      element.style.getPropertyValue(`margin-${side}`)
    );
    if (marginValue !== null) margin[side] = marginValue;
  }

  const height = safePixelValue(
    stored.height ?? element.getAttribute("data-email-height") ?? element.style.height
  );
  const backgroundColor = safeHexColor(
    stored.backgroundColor ||
    element.getAttribute("data-email-background") ||
    element.style.backgroundColor
  );
  const backgroundOpacity = safeOpacityValue(
    stored.backgroundOpacity ??
    element.getAttribute("data-email-background-opacity") ??
    (backgroundColor ? colorOpacity(element.style.backgroundColor) : null),
    backgroundColor ? 100 : null
  );
  const gradientValue = stored.backgroundGradient ||
    element.getAttribute("data-email-background-gradient") ||
    element.style.backgroundImage;
  const backgroundGradient = isSafeGradient(gradientValue) ? gradientValue : null;
  const borderColor = safeHexColor(
    stored.borderColor ||
    element.getAttribute("data-email-border-color") ||
    element.style.borderColor
  );
  const borderOpacity = safeOpacityValue(
    stored.borderOpacity ??
    element.getAttribute("data-email-border-opacity") ??
    (borderColor ? colorOpacity(element.style.borderColor) : null),
    borderColor ? 100 : null
  );
  const borderWidth = safePixelValue(
    stored.borderWidth ?? element.getAttribute("data-email-border-width") ?? element.style.borderWidth,
    20
  );
  const borderRadius = safePixelValue(
    stored.borderRadius ?? element.getAttribute("data-email-border-radius") ?? element.style.borderRadius,
    100
  );
  const dividerColor = safeHexColor(
    stored.dividerColor ??
    element.getAttribute("data-email-divider-color") ??
    element.style.borderTopColor
  );
  const dividerOpacity = safeOpacityValue(
    stored.dividerOpacity ??
    element.getAttribute("data-email-divider-opacity") ??
    (dividerColor ? colorOpacity(element.style.borderTopColor) : null),
    dividerColor ? 100 : null
  );
  const dividerWidth = safePixelValue(
    stored.dividerWidth ??
    element.getAttribute("data-email-divider-width") ??
    (element.tagName === "HR" ? element.style.width : null),
    100
  );
  const heightMode = stored.heightMode === "fixed" ||
    element.getAttribute("data-email-height-mode") === "fixed"
    ? "fixed"
    : "min";

  return { backgroundColor, backgroundOpacity, backgroundGradient, borderColor, borderOpacity, borderWidth, borderRadius, dividerColor, dividerOpacity, dividerWidth, height, heightMode, margin, padding };
}

function getSectionCellOriginalStyles(cell) {
  try {
    return JSON.parse(cell.getAttribute(sectionCellOriginalStylesAttribute) || "{}");
  } catch {
    return {};
  }
}

function captureSectionCellStyle(cell, originalStyles, property) {
  if (!Object.prototype.hasOwnProperty.call(originalStyles, property)) {
    originalStyles[property] = {
      value: cell.style.getPropertyValue(property),
      priority: cell.style.getPropertyPriority(property)
    };
  }
}

function restoreSectionCellStyle(cell, originalStyles, property) {
  const original = originalStyles[property];
  if (!original) return false;
  if (original.value) cell.style.setProperty(property, original.value, original.priority);
  else cell.style.removeProperty(property);
  return true;
}

function captureSectionCellAttribute(cell, originalStyles, attribute) {
  const key = `@${attribute}`;
  if (!Object.prototype.hasOwnProperty.call(originalStyles, key)) {
    originalStyles[key] = {
      present: cell.hasAttribute(attribute),
      value: cell.getAttribute(attribute)
    };
  }
}

function restoreSectionCellAttribute(cell, originalStyles, attribute) {
  const original = originalStyles[`@${attribute}`];
  if (!original) return false;
  if (original.present) cell.setAttribute(attribute, original.value);
  else cell.removeAttribute(attribute);
  return true;
}

function renderEmailDesign(design) {
  if (!design) return {};

  const safeDesign = {
    backgroundColor: safeHexColor(design?.backgroundColor),
    backgroundOpacity: safeOpacityValue(design?.backgroundOpacity, null),
    backgroundGradient: isSafeGradient(design?.backgroundGradient) ? design.backgroundGradient : null,
    borderColor: safeHexColor(design?.borderColor),
    borderOpacity: safeOpacityValue(design?.borderOpacity, null),
    borderWidth: safePixelValue(design?.borderWidth, 20),
    borderRadius: safePixelValue(design?.borderRadius, 100),
    dividerColor: safeHexColor(design?.dividerColor),
    dividerOpacity: safeOpacityValue(design?.dividerOpacity, null),
    dividerWidth: safePixelValue(design?.dividerWidth, 100),
    height: safePixelValue(design?.height),
    heightMode: design?.heightMode === "fixed" ? "fixed" : "min",
    margin: {},
    padding: {}
  };
  for (const side of ["top", "right", "bottom", "left"]) {
    const value = safePixelValue(design?.padding?.[side]);
    if (value !== null) safeDesign.padding[side] = value;
    const margin = safePixelValue(design?.margin?.[side]);
    if (margin !== null) safeDesign.margin[side] = margin;
  }

  const style = [];
  if (safeDesign.backgroundColor) {
    style.push(`background-color: ${colorWithOpacity(safeDesign.backgroundColor, safeDesign.backgroundOpacity ?? 100)}`);
  }
  if (safeDesign.backgroundGradient) style.push(`background-image: ${safeDesign.backgroundGradient}`);
  if (safeDesign.borderColor && safeDesign.borderWidth > 0) {
    style.push(`border: ${safeDesign.borderWidth}px solid ${colorWithOpacity(safeDesign.borderColor, safeDesign.borderOpacity ?? 100)}`);
  }
  if (safeDesign.borderRadius !== null) style.push(`border-radius: ${safeDesign.borderRadius}px`);
  if (safeDesign.dividerColor && safeDesign.dividerWidth !== null) {
    style.push("border: 0", `border-top: 1px solid ${colorWithOpacity(safeDesign.dividerColor, safeDesign.dividerOpacity ?? 100)}`, `width: ${safeDesign.dividerWidth}%`);
  }
  if (safeDesign.height !== null) {
    style.push(`${safeDesign.heightMode === "fixed" ? "height" : "min-height"}: ${safeDesign.height}px`);
  }
  for (const side of ["top", "right", "bottom", "left"]) {
    const value = safeDesign.padding[side];
    if (value !== undefined) style.push(`padding-${side}: ${value}px`);
    const margin = safeDesign.margin[side];
    if (margin !== undefined) style.push(`margin-${side}: ${margin}px`);
  }

  const attributes = {
    "data-email-design": JSON.stringify(safeDesign)
  };
  if (safeDesign.backgroundColor) attributes["data-email-background"] = safeDesign.backgroundColor;
  if (safeDesign.backgroundColor && safeDesign.backgroundOpacity !== null) {
    attributes["data-email-background-opacity"] = String(safeDesign.backgroundOpacity);
  }
  if (safeDesign.backgroundGradient) attributes["data-email-background-gradient"] = safeDesign.backgroundGradient;
  if (safeDesign.borderColor) attributes["data-email-border-color"] = safeDesign.borderColor;
  if (safeDesign.borderColor && safeDesign.borderOpacity !== null) {
    attributes["data-email-border-opacity"] = String(safeDesign.borderOpacity);
  }
  if (safeDesign.borderWidth !== null) attributes["data-email-border-width"] = String(safeDesign.borderWidth);
  if (safeDesign.borderRadius !== null) attributes["data-email-border-radius"] = String(safeDesign.borderRadius);
  if (safeDesign.dividerColor) attributes["data-email-divider-color"] = safeDesign.dividerColor;
  if (safeDesign.dividerColor && safeDesign.dividerOpacity !== null) {
    attributes["data-email-divider-opacity"] = String(safeDesign.dividerOpacity);
  }
  if (safeDesign.dividerWidth !== null) attributes["data-email-divider-width"] = String(safeDesign.dividerWidth);
  if (safeDesign.height !== null) {
    attributes["data-email-height"] = String(safeDesign.height);
    attributes["data-email-height-mode"] = safeDesign.heightMode;
  }
  for (const side of ["top", "right", "bottom", "left"]) {
    const value = safeDesign.padding[side];
    if (value !== undefined) attributes[`data-email-padding-${side}`] = String(value);
    const margin = safeDesign.margin[side];
    if (margin !== undefined) attributes[`data-email-margin-${side}`] = String(margin);
  }
  if (style.length) attributes.style = style.join("; ");
  return attributes;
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
      types: ["paragraph", "heading", "blockquote", "horizontalRule", "tableRow", "tableCell", "tableHeader", "emailColumns", "emailColumn", "emailContainer"],
      attributes: {
        emailDesign: {
          default: null,
          parseHTML: (element) => parseEmailDesign(element),
          renderHTML: (attributes) => renderEmailDesign(attributes.emailDesign)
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
        parseHTML: (element) => (
          element.getAttribute("data-email-button") === "true" ||
          /button|cta/i.test(element.getAttribute("class") || "")
        ),
        renderHTML: (attributes) => attributes.emailButton ? { "data-email-button": "true" } : {}
      },
      emailButtonBackground: {
        default: null,
        parseHTML: (element) => safeHexColor(
          element.getAttribute("data-email-button-background") ||
          element.style.backgroundColor ||
          element.getAttribute("bgcolor")
        ),
        renderHTML: (attributes) => attributes.emailButtonBackground
          ? {
            "data-email-button-background": attributes.emailButtonBackground,
            style: `background-color: ${colorWithOpacity(
              attributes.emailButtonBackground,
              attributes.emailButtonBackgroundOpacity
            )}`
          }
          : {}
      },
      emailButtonBackgroundOpacity: {
        default: 100,
        parseHTML: (element) => safeOpacityValue(
          element.getAttribute("data-email-button-background-opacity"),
          colorOpacity(element.style.backgroundColor)
        ),
        renderHTML: (attributes) => attributes.emailButtonBackground
          ? {
            "data-email-button-background-opacity": String(
              safeOpacityValue(attributes.emailButtonBackgroundOpacity)
            )
          }
          : {}
      },
      emailButtonGradient: {
        default: null,
        parseHTML: (element) => {
          const value = element.getAttribute("data-email-button-gradient") || element.style.backgroundImage;
          return isSafeGradient(value) ? value : null;
        },
        renderHTML: (attributes) => isSafeGradient(attributes.emailButtonGradient)
          ? {
            "data-email-button-gradient": attributes.emailButtonGradient,
            style: `background-image: ${attributes.emailButtonGradient}`
          }
          : {}
      },
      emailButtonPadding: {
        default: null,
        parseHTML: (element) => {
          let stored = {};
          try {
            stored = JSON.parse(element.getAttribute("data-email-button-padding") || "{}");
          } catch {
            stored = {};
          }
          const padding = {};
          for (const side of ["top", "right", "bottom", "left"]) {
            const value = safePixelValue(stored[side] ?? element.style.getPropertyValue(`padding-${side}`), 120);
            if (value !== null) padding[side] = value;
          }
          return Object.keys(padding).length ? padding : null;
        },
        renderHTML: (attributes) => {
          const padding = attributes.emailButtonPadding;
          if (!padding) return {};
          const values = ["top", "right", "bottom", "left"].map((side) => (
            safePixelValue(padding[side], 120) ?? (side === "top" || side === "bottom" ? 12 : 20)
          ));
          return {
            "data-email-button-padding": JSON.stringify(padding),
            style: `padding: ${values[0]}px ${values[1]}px ${values[2]}px ${values[3]}px`
          };
        }
      },
      emailButtonBorderRadius: {
        default: null,
        parseHTML: (element) => safePixelValue(
          element.getAttribute("data-email-button-border-radius") || element.style.borderRadius,
          100
        ),
        renderHTML: (attributes) => {
          const radius = safePixelValue(attributes.emailButtonBorderRadius, 100);
          return radius === null
            ? {}
            : {
              "data-email-button-border-radius": String(radius),
              style: `border-radius: ${radius}px`
            };
        }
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
  content: "emailColumn+",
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

const EmailContainer = Node.create({
  name: "emailContainer",
  group: "block",
  content: "block+",
  defining: true,
  selectable: true,
  parseHTML() {
    return [{ tag: "div[data-email-container]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", { ...HTMLAttributes, "data-email-container": "true", class: "email-builder-container" }, 0];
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

const EmailSelection = Extension.create({
  name: "emailDesignSelection",
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        decorations(state) {
          const classes = {
            tableRow: "email-current-section",
            emailContainer: "email-current-container",
            emailColumn: "email-current-column",
            emailColumns: "email-current-columns"
          };
          const decorations = [];
          const $from = state.selection.$from;
          for (let depth = $from.depth; depth > 0; depth -= 1) {
            const node = $from.node(depth);
            const className = classes[node.type.name];
            if (className) {
              const position = $from.before(depth);
              decorations.push(Decoration.node(
                position,
                position + node.nodeSize,
                { class: className }
              ));
            }
          }
          return decorations.length
            ? DecorationSet.create(state.doc, decorations)
            : DecorationSet.empty;
        }
      }
    })];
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
  Image.configure({
    inline: false,
    allowBase64: false,
    resize: {
      enabled: true,
      directions: ["left", "right"],
      minWidth: 40,
      minHeight: 30,
      alwaysPreserveAspectRatio: true
    }
  }),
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
  EmailContainer,
  SourceElementId,
  SourceSpan,
  EmailSelection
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
  if (!value.trim() || typeof DOMParser === "undefined") return "";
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

function getVisualBlocks(root) {
  return [...root.querySelectorAll(visualBlockSelector)].filter((element) => (
    element.matches("ul, ol") || !element.closest("ul, ol")
  ));
}

function getVisualBlockIds(value) {
  const parsed = new DOMParser().parseFromString(value, "text/html");
  return new Set(
    getVisualBlocks(parsed.body)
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
    "table, tr, ul, ol, p, h1, h2, h3, h4, h5, h6, li, blockquote, hr, img, span, div[data-email-spacer], div[data-email-columns], div[data-email-column], div[data-email-container]"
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
  const designProperties = [
    ["background-color", "data-email-background"],
    ["background-image", "data-email-background-gradient"],
    ["border", "data-email-border-width"],
    ["border-top-color", "data-email-divider-color"],
    ["border-radius", "data-email-border-radius"],
    ["height", "data-email-height"],
    ["min-height", "data-email-height"],
    ["margin-top", "data-email-margin-top"],
    ["margin-right", "data-email-margin-right"],
    ["margin-bottom", "data-email-margin-bottom"],
    ["margin-left", "data-email-margin-left"],
    ["width", "data-email-divider-width"],
    ["padding-top", "data-email-padding-top"],
    ["padding-right", "data-email-padding-right"],
    ["padding-bottom", "data-email-padding-bottom"],
    ["padding-left", "data-email-padding-left"]
  ];

  for (const property of ["text-align", "margin-left", "margin-top", "margin-right", "margin-bottom"]) {
    const value = editorElement.style.getPropertyValue(property);
    if (value) sourceElement.style.setProperty(property, value);
    else if (property === "margin-left" && hadIndent) sourceElement.style.removeProperty(property);
  }

  for (const [property, attribute] of designProperties) {
    const value = editorElement.style.getPropertyValue(property);
    if (value) {
      sourceElement.style.setProperty(property, value);
    } else if (sourceElement.hasAttribute(attribute) && !editorElement.hasAttribute(attribute)) {
      sourceElement.style.removeProperty(property);
    }
  }

  for (const attribute of [
    "data-email-indent",
    "data-email-design",
    "data-email-background",
    "data-email-background-opacity",
    "data-email-background-gradient",
    "data-email-border-color",
    "data-email-border-opacity",
    "data-email-border-width",
    "data-email-border-radius",
    "data-email-height",
    "data-email-height-mode",
    "data-email-divider-color",
    "data-email-divider-opacity",
    "data-email-divider-width",
    "data-email-margin-top",
    "data-email-margin-right",
    "data-email-margin-bottom",
    "data-email-margin-left",
    "data-email-padding-top",
    "data-email-padding-right",
    "data-email-padding-bottom",
    "data-email-padding-left",
    "align",
    "bgcolor"
  ]) {
    if (editorElement.hasAttribute(attribute)) {
      sourceElement.setAttribute(attribute, editorElement.getAttribute(attribute));
    } else if (sourceElement.hasAttribute(attribute) &&
      (attribute.startsWith("data-email-") || attribute === "bgcolor")) {
      sourceElement.removeAttribute(attribute);
    }
  }
}

function syncSectionStylesToCells(sourceRow, previousDesign) {
  const emptyDesign = {
    backgroundColor: null,
    backgroundOpacity: null,
    backgroundGradient: null,
    borderColor: null,
    borderOpacity: null,
    borderWidth: null,
    borderRadius: null,
    dividerColor: null,
    dividerOpacity: null,
    dividerWidth: null,
    height: null,
    heightMode: "min",
    margin: {},
    padding: {}
  };
  const nextDesign = parseEmailDesign(sourceRow) || emptyDesign;
  previousDesign = previousDesign || emptyDesign;
  const sectionTable = sourceRow.closest("table");
  if (sectionTable) {
    const tableOriginalStyles = getSectionCellOriginalStyles(sectionTable);
    if (safePixelValue(nextDesign.borderRadius, 100) > 0) {
      captureSectionCellStyle(sectionTable, tableOriginalStyles, "border-collapse");
      captureSectionCellStyle(sectionTable, tableOriginalStyles, "border-spacing");
      sectionTable.style.setProperty("border-collapse", "separate");
      sectionTable.style.setProperty("border-spacing", "0");
    } else if (safePixelValue(previousDesign.borderRadius, 100) > 0) {
      restoreSectionCellStyle(sectionTable, tableOriginalStyles, "border-collapse");
      restoreSectionCellStyle(sectionTable, tableOriginalStyles, "border-spacing");
    }
    if (Object.keys(tableOriginalStyles).length) {
      sectionTable.setAttribute(sectionCellOriginalStylesAttribute, JSON.stringify(tableOriginalStyles));
    }
  }
  const cells = sourceRow.querySelectorAll(":scope > td, :scope > th");
  cells.forEach((cell) => {
    const originalStyles = getSectionCellOriginalStyles(cell);
    if (nextDesign.backgroundColor) {
      captureSectionCellStyle(cell, originalStyles, "background-color");
      captureSectionCellAttribute(cell, originalStyles, "bgcolor");
      cell.setAttribute("bgcolor", nextDesign.backgroundColor);
      cell.style.backgroundColor = colorWithOpacity(
        nextDesign.backgroundColor,
        nextDesign.backgroundOpacity ?? 100
      );
    } else if (
      previousDesign.backgroundColor &&
      !restoreSectionCellStyle(cell, originalStyles, "background-color") &&
      safeHexColor(cell.style.backgroundColor) === previousDesign.backgroundColor
    ) {
      cell.removeAttribute("bgcolor");
      cell.style.removeProperty("background-color");
    }
    if (!nextDesign.backgroundColor && previousDesign.backgroundColor) {
      restoreSectionCellAttribute(cell, originalStyles, "bgcolor");
    }

    if (nextDesign.backgroundGradient) {
      captureSectionCellStyle(cell, originalStyles, "background-image");
      cell.style.backgroundImage = nextDesign.backgroundGradient;
    } else if (
      previousDesign.backgroundGradient &&
      !restoreSectionCellStyle(cell, originalStyles, "background-image") &&
      cell.style.backgroundImage === previousDesign.backgroundGradient
    ) {
      cell.style.removeProperty("background-image");
    }

    if (nextDesign.borderColor && nextDesign.borderWidth > 0) {
      captureSectionCellStyle(cell, originalStyles, "border");
      cell.style.setProperty(
        "border",
        `${nextDesign.borderWidth}px solid ${colorWithOpacity(
          nextDesign.borderColor,
          nextDesign.borderOpacity ?? 100
        )}`
      );
    } else if (
      previousDesign.borderColor &&
      previousDesign.borderWidth > 0
    ) {
      restoreSectionCellStyle(cell, originalStyles, "border");
    }

    if (nextDesign.borderRadius !== null) {
      captureSectionCellStyle(cell, originalStyles, "border-radius");
      cell.style.setProperty("border-radius", `${nextDesign.borderRadius}px`);
      captureSectionCellStyle(cell, originalStyles, "overflow");
      cell.style.setProperty("overflow", "hidden");
    } else if (previousDesign.borderRadius !== null) {
      restoreSectionCellStyle(cell, originalStyles, "border-radius");
      restoreSectionCellStyle(cell, originalStyles, "overflow");
    }

    if (nextDesign.height !== null) {
      captureSectionCellStyle(cell, originalStyles, "height");
      captureSectionCellStyle(cell, originalStyles, "min-height");
      captureSectionCellAttribute(cell, originalStyles, "height");
      const property = nextDesign.heightMode === "fixed" ? "height" : "min-height";
      const alternateProperty = nextDesign.heightMode === "fixed" ? "min-height" : "height";
      cell.style.removeProperty(alternateProperty);
      cell.style.setProperty(property, `${nextDesign.height}px`);
      if (nextDesign.heightMode === "fixed") {
        cell.setAttribute("height", String(nextDesign.height));
      } else {
        cell.removeAttribute("height");
      }
    } else if (previousDesign.height !== null) {
      const restoredHeight = restoreSectionCellStyle(cell, originalStyles, "height");
      const restoredMinHeight = restoreSectionCellStyle(cell, originalStyles, "min-height");
      if (!restoredHeight) cell.style.removeProperty("height");
      if (!restoredMinHeight) cell.style.removeProperty("min-height");
      if (!restoreSectionCellAttribute(cell, originalStyles, "height")) {
        cell.removeAttribute("height");
      }
    }

    for (const side of ["top", "right", "bottom", "left"]) {
      const next = nextDesign.padding[side];
      const previous = previousDesign.padding[side];
      const property = `padding-${side}`;
      if (next !== undefined) {
        captureSectionCellStyle(cell, originalStyles, property);
        cell.style.setProperty(property, `${next}px`);
      } else if (previous !== undefined && !restoreSectionCellStyle(cell, originalStyles, property)) {
        cell.style.removeProperty(property);
      }
    }
    if (Object.keys(originalStyles).length) {
      cell.setAttribute(sectionCellOriginalStylesAttribute, JSON.stringify(originalStyles));
    }
  });
}

function updateSourceBlock(sourceDocument, sourceElement, editorElement) {
  if (editorElement.matches("table")) {
    mergeEditorAttributes(sourceElement, editorElement);
    return;
  }

  if (editorElement.matches("tr")) {
    const previousDesign = parseEmailDesign(sourceElement);
    mergeEditorAttributes(sourceElement, editorElement);
    sourceElement.setAttribute("data-email-section", "true");
    syncSectionStylesToCells(sourceElement, previousDesign);
    return;
  }

  if (editorElement.matches("img")) {
    for (const attribute of ["src", "alt", "title", "width", "height"]) {
      if (editorElement.hasAttribute(attribute)) {
        sourceElement.setAttribute(attribute, editorElement.getAttribute(attribute));
      }
    }
    return;
  }

  if (
    editorElement.matches("div[data-email-container], div[data-email-columns], div[data-email-column]")
  ) {
    mergeEditorAttributes(sourceElement, editorElement);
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
  const imported = sourceDocument.importNode(editorElement, true);

  if (imported.matches("tr")) {
    const editorTable = editorElement.closest("table");
    const sourceTable = editorTable &&
      sourceMap.get(editorTable.getAttribute(editorNodeIdAttribute));
    if (sourceTable) {
      const editorRows = [...editorTable.querySelectorAll("tr")]
        .filter((row) => row.closest("table") === editorTable);
      const rowIndex = editorRows.indexOf(editorElement);
      const getSourceRow = (row) => sourceMap.get(row.getAttribute(editorNodeIdAttribute));
      const nextRow = editorRows.slice(rowIndex + 1).map(getSourceRow).find((row) => row?.parentNode);
      const previousRow = editorRows.slice(0, rowIndex).reverse().map(getSourceRow).find((row) => row?.parentNode);
      const parent = nextRow?.parentNode ||
        previousRow?.parentNode ||
        sourceTable.querySelector(":scope > tbody") ||
        sourceTable;

      if (nextRow?.parentNode === parent) parent.insertBefore(imported, nextRow);
      else if (previousRow?.parentNode === parent) parent.insertBefore(imported, previousRow.nextSibling);
      else parent.append(imported);

      imported.setAttribute("data-email-section", "true");
      syncSectionStylesToCells(imported, null);
      sourceMap.set(imported.getAttribute(editorNodeIdAttribute), imported);
      imported.querySelectorAll(`[${editorNodeIdAttribute}]`).forEach((element) => {
        sourceMap.set(element.getAttribute(editorNodeIdAttribute), element);
      });
      return imported;
    }
  }

  const previous = getMappedNeighbor(visualBlocks.slice(0, blockIndex).reverse());
  const next = getMappedNeighbor(visualBlocks.slice(blockIndex + 1));
  const parent = previous?.parentNode || next?.parentNode || sourceDocument.body;

  if (imported.matches("tr")) {
    imported.setAttribute("data-email-section", "true");
    syncSectionStylesToCells(imported, null);
  }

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

function styleEmailButtons(documentNode) {
  documentNode.body.querySelectorAll("a[data-email-button='true']").forEach((anchor) => {
    const color = safeHexColor(anchor.getAttribute("data-email-button-background"));
    const opacity = safeOpacityValue(
      anchor.getAttribute("data-email-button-background-opacity"),
      colorOpacity(anchor.style.backgroundColor)
    );
    const gradient = anchor.getAttribute("data-email-button-gradient");
    let padding = null;
    try {
      padding = JSON.parse(anchor.getAttribute("data-email-button-padding") || "null");
    } catch {
      padding = null;
    }
    const borderRadius = safePixelValue(anchor.getAttribute("data-email-button-border-radius"), 100);
    const hasClassStyles = Boolean(anchor.className.trim());
    if (!hasClassStyles) {
      anchor.style.display = anchor.style.display || "inline-block";
      anchor.style.padding = anchor.style.padding || "12px 20px";
      anchor.style.borderRadius = anchor.style.borderRadius || "6px";
      anchor.style.fontWeight = anchor.style.fontWeight || "700";
      anchor.style.textDecoration = anchor.style.textDecoration || "none";
    }
    if (padding && typeof padding === "object") {
      const values = ["top", "right", "bottom", "left"].map((side) => (
        safePixelValue(padding[side], 120) ?? (side === "top" || side === "bottom" ? 12 : 20)
      ));
      anchor.style.padding = `${values[0]}px ${values[1]}px ${values[2]}px ${values[3]}px`;
    }
    if (borderRadius !== null) anchor.style.borderRadius = `${borderRadius}px`;
    if (color) anchor.style.backgroundColor = colorWithOpacity(color, opacity);
    else if (!anchor.style.backgroundColor && !hasClassStyles) {
      anchor.style.backgroundColor = "#087c83";
    }
    if (isSafeGradient(gradient)) anchor.style.backgroundImage = gradient;
  });
}

function serializeVisualSource(sourceDocument) {
  const outputDocument = sourceDocument.cloneNode(true);
  outputDocument.querySelectorAll(`[${editorNodeIdAttribute}]`).forEach((element) => {
    element.removeAttribute(editorNodeIdAttribute);
  });
  outputDocument.querySelectorAll(`[${sectionCellOriginalStylesAttribute}]`).forEach((element) => {
    element.removeAttribute(sectionCellOriginalStylesAttribute);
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
    if (!sourceColumns.length) return;
    const columnWidth = `${(100 / sourceColumns.length).toFixed(2)}%`;
    const table = outputDocument.createElement("table");
    table.setAttribute("role", "presentation");
    table.setAttribute("width", "100%");
    table.setAttribute("cellpadding", "0");
    table.setAttribute("cellspacing", "0");
    table.setAttribute("border", "0");
    table.style.width = "100%";
    table.style.cssText += `; ${columns.style.cssText}`;
    const row = outputDocument.createElement("tr");
    sourceColumns.forEach((sourceColumn) => {
      const cell = outputDocument.createElement("td");
      cell.setAttribute("width", columnWidth);
      cell.setAttribute("valign", "top");
      cell.style.width = columnWidth;
      cell.style.padding = "0 8px";
      if (sourceColumn.hasAttribute("bgcolor")) cell.setAttribute("bgcolor", sourceColumn.getAttribute("bgcolor"));
      cell.style.cssText += `; ${sourceColumn.style.cssText}`;
      cell.innerHTML = sourceColumn.innerHTML;
      row.append(cell);
    });
    const body = outputDocument.createElement("tbody");
    body.append(row);
    table.append(body);
    columns.replaceWith(table);
  });

  styleEmailButtons(outputDocument);

  return `<!doctype html>\n${outputDocument.documentElement.outerHTML}`;
}

function mergeVisualChanges(sourceDocument, editorHtml, sourceBlockIds, ignoredEditorIds) {
  const editorDocument = new DOMParser().parseFromString(editorHtml, "text/html");
  const visualBlocks = getVisualBlocks(editorDocument.body);
  const visualIds = new Set(
    visualBlocks.map((element) => element.getAttribute(editorNodeIdAttribute)).filter(Boolean)
  );
  visualBlocks.filter((element) => element.matches("ul, ol")).forEach((list) => {
    list.querySelectorAll(`[${editorNodeIdAttribute}]`).forEach((element) => {
      visualIds.add(element.getAttribute(editorNodeIdAttribute));
    });
  });
  let sourceMap = getSourceElementMap(sourceDocument);

  for (const id of sourceBlockIds) {
    const sourceElement = sourceMap.get(id);
    if (visualIds.has(id)) continue;
    const hasVisibleListContent = sourceElement?.matches("ul, ol") &&
      [...sourceElement.querySelectorAll(`[${editorNodeIdAttribute}]`)]
        .some((element) => visualIds.has(element.getAttribute(editorNodeIdAttribute)));
    if (!hasVisibleListContent) sourceElement?.remove();
  }

  const handledVisualIds = new Set();
  visualBlocks.forEach((editorElement, index) => {
    const id = editorElement.getAttribute(editorNodeIdAttribute);
    if (!id || handledVisualIds.has(id)) return;

    const sourceElement = sourceMap.get(id);
    if (editorElement.matches("ul, ol") && !sourceElement) {
      const sourceChildren = [...editorElement.querySelectorAll(`[${editorNodeIdAttribute}]`)]
        .map((element) => sourceMap.get(element.getAttribute(editorNodeIdAttribute)))
        .filter((element) => element?.parentNode);
      const firstSourceChild = sourceChildren[0];
      if (firstSourceChild) {
        const sourceList = firstSourceChild.closest("ul, ol");
        const replacementTarget = sourceList || firstSourceChild;
        const imported = sourceDocument.importNode(editorElement, true);
        replacementTarget.replaceWith(imported);
        sourceChildren.forEach((child) => {
          if (child !== replacementTarget && child.isConnected) child.remove();
        });
        sourceMap = getSourceElementMap(sourceDocument);
        return;
      }
    }

    if (sourceElement && !editorElement.matches("ul, ol")) {
      const sourceList = sourceElement.closest("ul, ol");
      if (sourceList) {
        const convertedBlocks = visualBlocks.filter((candidate) => {
          const candidateId = candidate.getAttribute(editorNodeIdAttribute);
          const mapped = sourceMap.get(candidateId);
          return mapped && sourceList.contains(mapped);
        });
        const fragment = sourceDocument.createDocumentFragment();
        convertedBlocks.forEach((candidate) => {
          fragment.append(sourceDocument.importNode(candidate, true));
          handledVisualIds.add(candidate.getAttribute(editorNodeIdAttribute));
        });
        sourceList.replaceWith(fragment);
        sourceMap = getSourceElementMap(sourceDocument);
        return;
      }
    }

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

function getEmailBackgroundSettings(value) {
  const parsed = new DOMParser().parseFromString(value, "text/html");
  const outerTable = parsed.body.querySelector("table[width='100%']");
  const candidates = [parsed.body, outerTable].filter(Boolean);
  const color = candidates
    .map((element) => (
      element.getAttribute("data-email-background") ||
      element.style.backgroundColor ||
      element.getAttribute("bgcolor")
    ))
    .map(safeHexColor)
    .find(Boolean) || defaultEmailBackground;
  const opacity = candidates
    .map((element) => element.getAttribute("data-email-background-opacity"))
    .find((item) => item !== null) ??
    colorOpacity(candidates.map((element) => element.style.backgroundColor).find(Boolean));
  return { color, opacity: safeOpacityValue(opacity) };
}

function applyEmailBackgroundToDocument(documentNode, color, opacity = 100) {
  const styledColor = colorWithOpacity(color, opacity);
  documentNode.body.setAttribute("data-email-background", color);
  documentNode.body.setAttribute("data-email-background-opacity", String(opacity));
  documentNode.body.style.backgroundColor = styledColor;
  const outerTable = documentNode.body.querySelector("table[width='100%']");
  if (outerTable) {
    outerTable.setAttribute("bgcolor", color);
    outerTable.setAttribute("data-email-background", color);
    outerTable.setAttribute("data-email-background-opacity", String(opacity));
    outerTable.style.backgroundColor = styledColor;
  }
}

function updateEmailBackgroundInHtml(value, color, opacity = 100) {
  const parsed = new DOMParser().parseFromString(value, "text/html");
  applyEmailBackgroundToDocument(parsed, color, opacity);
  const doctype = parsed.doctype ? "<!doctype html>\n" : "";
  return `${doctype}${parsed.documentElement.outerHTML}`;
}

function sanitizeForExport(value) {
  const parsed = new DOMParser().parseFromString(value, "text/html");
  removeUnsafeMarkup(parsed);
  return `<!doctype html>\n${parsed.documentElement.outerHTML}`;
}

function buildEmailHtml(content, backgroundColor, styles = "", backgroundOpacity = 100) {
  const safeBackground = isSafeColor(backgroundColor) ? backgroundColor : defaultEmailBackground;
  const styledBackground = colorWithOpacity(safeBackground, backgroundOpacity);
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

  styleEmailButtons(parsed);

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
    if (!sourceColumns.length) return;
    const columnWidth = `${(100 / sourceColumns.length).toFixed(2)}%`;
    const table = parsed.createElement("table");
    table.setAttribute("role", "presentation");
    table.setAttribute("width", "100%");
    table.setAttribute("cellpadding", "0");
    table.setAttribute("cellspacing", "0");
    table.setAttribute("border", "0");
    table.style.width = "100%";
    table.style.cssText += `; ${columns.style.cssText}`;
    const row = parsed.createElement("tr");
    sourceColumns.forEach((sourceColumn) => {
      const cell = parsed.createElement("td");
      cell.setAttribute("width", columnWidth);
      cell.setAttribute("valign", "top");
      cell.style.width = columnWidth;
      cell.style.padding = "0 8px";
      if (sourceColumn.hasAttribute("bgcolor")) cell.setAttribute("bgcolor", sourceColumn.getAttribute("bgcolor"));
      cell.style.cssText += `; ${sourceColumn.style.cssText}`;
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
    const rawColor = rule.getAttribute("data-email-divider-color") ||
      rule.style.borderTopColor ||
      "#d6e0e2";
    const color = safeHexColor(rawColor) || "#d6e0e2";
    const opacity = safeOpacityValue(
      rule.getAttribute("data-email-divider-opacity"),
      colorOpacity(rule.style.borderTopColor)
    );
    const width = safePixelValue(rule.getAttribute("data-email-divider-width") || rule.style.width, 100) ?? 100;
    rule.style.border = "0";
    rule.style.borderTop = `1px solid ${colorWithOpacity(color, opacity)}`;
    rule.style.margin = rule.style.margin || "20px 0";
    rule.style.width = `${width}%`;
  });

  const bodyHtml = parsed.body.innerHTML;
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Email preview</title>${styles ? `<style>${styles}</style>` : ""}</head>
<body style="margin:0;padding:0;background-color:${styledBackground};" data-email-background="${safeBackground}" data-email-background-opacity="${safeOpacityValue(backgroundOpacity)}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${safeBackground}" data-email-background="${safeBackground}" data-email-background-opacity="${safeOpacityValue(backgroundOpacity)}" style="width:100%;background-color:${styledBackground};">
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

function EmailColorControl({
  label,
  color,
  opacity = 100,
  disabled = false,
  compact = false,
  onColorChange,
  onOpacityChange
}) {
  const [isOpen, setIsOpen] = useState(false);
  const controlRef = useRef(null);

  useEffect(() => {
    if (!compact || !isOpen) return undefined;

    function handlePointerDown(event) {
      if (!controlRef.current?.contains(event.target)) setIsOpen(false);
    }

    function handleKeyDown(event) {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      controlRef.current?.querySelector("button")?.focus();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [compact, isOpen]);

  if (compact) {
    return (
      <div ref={controlRef} className="email-color-opacity-control is-compact">
        <button
          type="button"
          className="email-color-popup-trigger"
          aria-label={`${label} color options`}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          disabled={disabled}
          onClick={() => setIsOpen((open) => !open)}
        >
          <span aria-hidden="true" style={{ backgroundColor: colorWithOpacity(color, opacity) || "#ffffff" }} />
        </button>
        {isOpen && (
          <div className="email-color-popup" role="dialog" aria-label={`${label} settings`}>
            <label className="email-color-popup-picker">
              <span>Color</span>
              <input
                type="color"
                aria-label={`${label} color`}
                value={safeHexColor(color) || "#ffffff"}
                disabled={disabled}
                onChange={(event) => onColorChange(event.target.value)}
              />
            </label>
            <label className="email-color-opacity">
              <span>Opacity</span>
              <input
                type="range"
                aria-label={`${label} opacity`}
                min="0"
                max="100"
                step="1"
                value={safeOpacityValue(opacity)}
                disabled={disabled}
                onChange={(event) => onOpacityChange(Number(event.target.value))}
              />
              <output>{safeOpacityValue(opacity)}%</output>
            </label>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="email-color-opacity-control">
      <input
        type="color"
        aria-label={`${label} color`}
        value={safeHexColor(color) || "#ffffff"}
        disabled={disabled}
        onChange={(event) => onColorChange(event.target.value)}
      />
      <label className="email-color-opacity">
        <input
          type="range"
          aria-label={`${label} opacity`}
          min="0"
          max="100"
          step="1"
          value={safeOpacityValue(opacity)}
          disabled={disabled}
          onChange={(event) => onOpacityChange(Number(event.target.value))}
        />
        <output>{safeOpacityValue(opacity)}%</output>
      </label>
    </div>
  );
}

function getDesignTargets(editor) {
  const targets = [];
  const $from = editor.state.selection.$from;
  const targetDefinitions = {
    tableRow: { name: "section", label: "Section row", kind: "section" },
    emailContainer: { name: "container", label: "Container", kind: "container" },
    emailColumn: { name: "column", label: "Column", kind: "column" },
    emailColumns: { name: "columns", label: "Columns", kind: "columns" },
    horizontalRule: { name: "divider", label: "Divider", kind: "divider" }
  };

  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    const definition = targetDefinitions[node.type.name];
    if (!definition || targets.some((target) => target.name === definition.name)) continue;
    targets.push({
      ...definition,
      type: node.type.name,
      node,
      position: $from.before(depth),
      attrs: node.attrs
    });
  }

  const selectedNode = editor.state.selection.node;
  if (selectedNode?.type.name === "horizontalRule") {
    targets.unshift({
      ...targetDefinitions.horizontalRule,
      type: selectedNode.type.name,
      node: selectedNode,
      position: editor.state.selection.from,
      attrs: selectedNode.attrs
    });
  }

  const linkAttributes = editor.getAttributes("link");
  if (editor.isActive("link") && linkAttributes.emailButton) {
    targets.unshift({
      name: "button",
      label: "Button",
      kind: "button",
      type: "link",
      attrs: linkAttributes
    });
  }

  if (!targets.length) {
    const block = findCurrentTopLevelBlock(editor);
    if (block) {
      const label = block.node.type.name === "heading"
        ? "Heading"
        : block.node.type.name === "blockquote" ? "Quote" : "Content block";
      targets.push({
        name: "block",
        label,
        kind: "block",
        type: block.node.type.name,
        node: block.node,
        attrs: block.node.attrs
      });
    }
  }

  return targets;
}

function getTargetDesign(target) {
  if (target?.kind === "button") {
    return {
      backgroundColor: target.attrs.emailButtonBackground || null,
      backgroundOpacity: safeOpacityValue(target.attrs.emailButtonBackgroundOpacity),
      backgroundGradient: target.attrs.emailButtonGradient || null,
      borderColor: null,
      borderWidth: null,
      borderRadius: target.attrs.emailButtonBorderRadius ?? 6,
      height: null,
      heightMode: "min",
      padding: {
        top: 12,
        right: 20,
        bottom: 12,
        left: 20,
        ...(target.attrs.emailButtonPadding || {})
      }
    };
  }
  return target?.attrs.emailDesign || {
    backgroundColor: null,
    backgroundGradient: null,
    borderColor: null,
    borderWidth: null,
    borderRadius: null,
    dividerColor: null,
    dividerWidth: null,
    height: null,
    heightMode: "min",
    margin: {},
    padding: {}
  };
}

function parseLinearGradient(value) {
  const match = typeof value === "string"
    ? value.match(/^linear-gradient\(\s*(\d+(?:\.\d+)?)deg\s*,\s*(.+)\)$/i)
    : null;
  if (!match || !isSafeGradient(value)) {
    return {
      angle: 90,
      stops: [{ color: "#12a899" }, { color: "#176183" }]
    };
  }

  const stops = splitCssList(match[2]).map((part) => {
    const stop = part.match(/^(#[\da-f]{3,8}|rgba?\([^)]*\))(?:\s+(\d+(?:\.\d+)?)%)?$/i);
    const color = stop ? safeHexColor(stop[1]) : null;
    return color
      ? {
        color,
        opacity: colorOpacity(stop[1]),
        position: stop[2] ? Number(stop[2]) : null
      }
      : null;
  });
  if (stops.length < 2 || stops.length > 5 || stops.some((stop) => !stop)) {
    return {
      angle: 90,
      stops: [{ color: "#12a899" }, { color: "#176183" }]
    };
  }
  return { angle: Math.min(360, Number(match[1])), stops };
}

function makeLinearGradient(config) {
  const angle = Math.min(360, Math.max(0, Number(config.angle) || 0));
  const stops = config.stops.map((stop, index) => {
    const position = Math.round((index / (config.stops.length - 1)) * 100);
    return `${colorWithOpacity(safeHexColor(stop.color) || "#12a899", stop.opacity ?? 100)} ${position}%`;
  });
  return `linear-gradient(${angle}deg, ${stops.join(", ")})`;
}

function getFontSizeForSelection(editor) {
  const { state } = editor;
  const textStyleType = state.schema.marks.textStyle;
  const { from, to, empty } = state.selection;
  if (empty) {
    const marks = state.storedMarks || state.selection.$from.marks();
    return marks.find((mark) => mark.type === textStyleType)?.attrs.fontSize || "";
  }

  const values = new Set();
  state.doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return;
    const mark = node.marks.find((item) => item.type === textStyleType);
    values.add(mark?.attrs.fontSize || "");
  });
  if (!values.size) return "";
  return values.size === 1 ? [...values][0] : "mixed";
}

function findCurrentSection(editor) {
  const $from = editor.state.selection.$from;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name !== "tableRow") continue;
    const tableDepth = depth - 1;
    const table = $from.node(tableDepth);
    return {
      kind: "section",
      index: $from.index(tableDepth),
      count: table.childCount,
      node,
      parent: $from.node(Math.max(0, tableDepth - 1)),
      rowPosition: $from.before(depth),
      table,
      tableDepth,
      tablePosition: $from.before(tableDepth)
    };
  }

  const block = findCurrentTopLevelBlock(editor);
  return block ? { ...block, kind: "block", count: editor.state.doc.childCount } : null;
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

function moveCurrentSection(editor, direction) {
  const selected = findCurrentSection(editor);
  if (!selected) return;
  if (selected.kind !== "section") {
    moveCurrentBlock(editor, direction);
    return;
  }

  const targetIndex = selected.index + direction;
  if (targetIndex < 0 || targetIndex >= selected.count) return;
  const rows = [];
  selected.table.forEach((row) => rows.push(row));
  [rows[selected.index], rows[targetIndex]] = [rows[targetIndex], rows[selected.index]];
  const replacement = selected.table.type.create(
    selected.table.attrs,
    rows,
    selected.table.marks
  );
  const transaction = editor.state.tr.replaceWith(
    selected.tablePosition,
    selected.tablePosition + selected.table.nodeSize,
    replacement
  );
  let newRowPosition = selected.tablePosition + 1;
  for (let index = 0; index < targetIndex; index += 1) newRowPosition += rows[index].nodeSize;
  const nextPosition = Math.min(newRowPosition + 3, transaction.doc.content.size);
  editor.view.dispatch(transaction.setSelection(TextSelection.near(transaction.doc.resolve(nextPosition))));
  editor.view.focus();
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

function deleteCurrentSection(editor) {
  const selected = findCurrentSection(editor);
  if (!selected) return;
  if (selected.kind !== "section") {
    deleteCurrentBlock(editor);
    return;
  }

  let transaction = editor.state.tr;
  if (selected.count === 1) {
    if (selected.parent.type.name === "tableCell" || selected.parent.type.name === "tableHeader") {
      transaction = transaction.replaceWith(
        selected.tablePosition,
        selected.tablePosition + selected.table.nodeSize,
        editor.state.schema.nodes.paragraph.create()
      );
    } else {
      transaction = transaction.delete(
        selected.tablePosition,
        selected.tablePosition + selected.table.nodeSize
      );
    }
  } else {
    transaction = transaction.delete(
      selected.rowPosition,
      selected.rowPosition + selected.node.nodeSize
    );
  }

  if (transaction.doc.childCount === 0) {
    transaction.insert(0, editor.state.schema.nodes.paragraph.create());
  }
  editor.view.dispatch(transaction);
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

function duplicateCurrentSection(editor) {
  const selected = findCurrentSection(editor);
  if (!selected || selected.kind !== "section") return;

  const cloneWithFreshIds = (node) => {
    if (node.isText) return node;
    const children = [];
    node.forEach((child) => children.push(cloneWithFreshIds(child)));
    const attrs = sourceNodeTypes.includes(node.type.name)
      ? { ...node.attrs, sourceId: createEditorNodeId() }
      : node.attrs;
    return node.type.create(attrs, children.length ? children : null, node.marks);
  };
  const duplicate = cloneWithFreshIds(selected.node);
  const insertPosition = selected.rowPosition + selected.node.nodeSize;
  const transaction = editor.state.tr.insert(insertPosition, duplicate);
  const selectionPosition = Math.min(insertPosition + 3, transaction.doc.content.size);
  editor.view.dispatch(transaction.setSelection(
    TextSelection.near(transaction.doc.resolve(selectionPosition))
  ));
  editor.view.focus();
}

function insertEmailSection(editor, content) {
  const { schema, selection } = editor.state;
  const selected = findCurrentSection(editor);
  const currentRow = selected?.kind === "section" ? selected.node : null;
  const cellCount = Math.max(1, currentRow?.childCount || 1);
  const cells = [];

  for (let index = 0; index < cellCount; index += 1) {
    const sourceCell = currentRow?.child(index);
    const cellType = sourceCell?.type || schema.nodes.tableCell;
    const paragraph = schema.nodes.paragraph.create();
    const cellContent = index === 0 ? content : paragraph;
    const cellAttrs = sourceCell
      ? {
        colspan: sourceCell.attrs.colspan,
        rowspan: 1,
        colwidth: sourceCell.attrs.colwidth
      }
      : null;
    cells.push(cellType.create(cellAttrs, [cellContent]));
  }

  const row = schema.nodes.tableRow.create(null, cells);
  let transaction = editor.state.tr;
  let selectionPosition;

  if (selected?.kind === "section") {
    const insertPosition = selected.rowPosition + selected.node.nodeSize;
    transaction = transaction.insert(insertPosition, row);
    selectionPosition = insertPosition + 3;
  } else {
    const table = schema.nodes.table.create(null, [row]);
    const $from = editor.state.selection.$from;
    let layoutDepth = 0;
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      if (["emailContainer", "emailColumn"].includes($from.node(depth).type.name)) {
        layoutDepth = depth;
        break;
      }
    }

    let insertPosition;
    if (layoutDepth) {
      const layout = $from.node(layoutDepth);
      const childIndex = $from.index(layoutDepth);
      insertPosition = $from.before(layoutDepth) + 1;
      for (let index = 0; index <= childIndex; index += 1) {
        insertPosition += layout.child(index).nodeSize;
      }
    } else {
      const currentBlock = findCurrentTopLevelBlock(editor);
      insertPosition = currentBlock
        ? currentBlock.start + currentBlock.node.nodeSize
        : selection.to;
    }
    transaction = transaction.insert(insertPosition, table);
    selectionPosition = insertPosition + 4;
  }

  const safePosition = Math.min(selectionPosition, transaction.doc.content.size);
  editor.view.dispatch(transaction.setSelection(
    TextSelection.near(transaction.doc.resolve(safePosition))
  ));
  editor.view.focus();
}

function createSectionContent(schema, type, columnCount = 2) {
  const paragraph = (text = "") => schema.nodes.paragraph.create(
    null,
    text ? schema.text(text) : null
  );
  switch (type) {
    case "divider":
      return schema.nodes.horizontalRule.create();
    case "spacer":
      return schema.nodes.emailSpacer.create({ height: 24 });
    case "columns":
      return schema.nodes.emailColumns.create(
        null,
        Array.from({ length: Math.min(4, Math.max(2, columnCount)) }, (_, index) => (
          schema.nodes.emailColumn.create(null, [paragraph(`Column ${index + 1}`)])
        ))
      );
    case "image":
    case "button":
      return paragraph();
    default:
      return paragraph("Write your email section here.");
  }
}

export default function EmailBuilder() {
  const [templates, setTemplates] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [activeTemplateId, setActiveTemplateId] = useState("");
  const [activeDraftId, setActiveDraftId] = useState("");
  const [activeTitle, setActiveTitle] = useState("");
  const [rawHtml, setRawHtml] = useState("");
  const [emailBackground, setEmailBackground] = useState(defaultEmailBackground);
  const [emailBackgroundOpacity, setEmailBackgroundOpacity] = useState(100);
  const [textColor, setTextColor] = useState("#18323a");
  const [textColorOpacity, setTextColorOpacity] = useState(100);
  const [highlightColor, setHighlightColor] = useState("#fff3a6");
  const [highlightOpacity, setHighlightOpacity] = useState(100);
  const [isHtmlMode, setIsHtmlMode] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [message, setMessage] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [isCreatingDraft, setIsCreatingDraft] = useState(false);
  const [templateTitle, setTemplateTitle] = useState("");
  const [showSaveTemplateDialog, setShowSaveTemplateDialog] = useState(false);
  const [insertDialog, setInsertDialog] = useState(null);
  const [structureDialog, setStructureDialog] = useState(null);
  const [insertLabel, setInsertLabel] = useState("");
  const [insertUrl, setInsertUrl] = useState("");
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [isNewSectionTarget, setIsNewSectionTarget] = useState(false);
  const [editorRevision, setEditorRevision] = useState(0);
  const [fontSizeInput, setFontSizeInput] = useState("");
  const [fontSizeIsMixed, setFontSizeIsMixed] = useState(false);
  const [designPanelOpen, setDesignPanelOpen] = useState(true);
  const [selectedStyleTargetName, setSelectedStyleTargetName] = useState("");
  const [gradientConfig, setGradientConfig] = useState({
    angle: 90,
    stops: [{ color: "#12a899", opacity: 100 }, { color: "#176183", opacity: 100 }]
  });
  const fileInputRef = useRef(null);
  const previewScrollTopRef = useRef(0);
  const newSectionTargetRef = useRef(false);
  const htmlModeRef = useRef(false);
  const suppressVisualSyncRef = useRef(false);
  const backgroundRef = useRef(defaultEmailBackground);
  const backgroundOpacityRef = useRef(100);
  const stylesRef = useRef("");
  const sourceDocumentRef = useRef(null);
  const sourceBlockIdsRef = useRef(new Set());
  const ignoredEditorIdsRef = useRef(new Set());
  const saveSequence = useRef(0);
  const copiedEmailTimeoutRef = useRef(null);
  const [isEmailCopied, setIsEmailCopied] = useState(false);

  useEffect(() => () => {
    if (copiedEmailTimeoutRef.current) clearTimeout(copiedEmailTimeoutRef.current);
  }, []);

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
        : buildEmailHtml(
          currentEditor.getHTML(),
          backgroundRef.current,
          stylesRef.current,
          backgroundOpacityRef.current
        ));
    }
  });

  const previewHtml = useMemo(() => makeResponsivePreviewHtml(rawHtml), [rawHtml]);
  const designTargets = editor ? getDesignTargets(editor) : [];
  const selectedDesignTarget = designTargets.find((target) => target.name === selectedStyleTargetName)
    || designTargets[0]
    || null;
  const selectedDesign = getTargetDesign(selectedDesignTarget);

  useEffect(() => {
    if (!editor) return undefined;
    const refreshEditorState = ({ transaction } = {}) => {
      setEditorRevision((revision) => revision + 1);
      const currentFontSize = getFontSizeForSelection(editor);
      setFontSizeIsMixed(currentFontSize === "mixed");
      if (currentFontSize !== "mixed") {
        setFontSizeInput(currentFontSize.replace(/px$/i, ""));
      }
      const activeTextColor = editor.getAttributes("textStyle").color;
      if (activeTextColor && safeHexColor(activeTextColor)) {
        setTextColor(safeHexColor(activeTextColor));
        setTextColorOpacity(colorOpacity(activeTextColor));
      }
      const activeHighlightColor = editor.getAttributes("highlight").color;
      if (activeHighlightColor && safeHexColor(activeHighlightColor)) {
        setHighlightColor(safeHexColor(activeHighlightColor));
        setHighlightOpacity(colorOpacity(activeHighlightColor));
      }

      const targets = getDesignTargets(editor);
      if (transaction?.selectionSet) {
        setSelectedStyleTargetName(targets[0]?.name || "");
      } else {
        setSelectedStyleTargetName((current) => (
          targets.some((target) => target.name === current)
            ? current
            : targets[0]?.name || ""
        ));
      }
    };
    editor.on("transaction", refreshEditorState);
    refreshEditorState();
    return () => editor.off("transaction", refreshEditorState);
  }, [editor]);

  useEffect(() => {
    if (selectedDesign.backgroundGradient) {
      setGradientConfig(parseLinearGradient(selectedDesign.backgroundGradient));
      return;
    }
    const firstColor = safeHexColor(selectedDesign.backgroundColor) || "#12a899";
    setGradientConfig({
      angle: 90,
      stops: [{ color: firstColor }, { color: "#176183" }]
    });
  }, [editorRevision, selectedStyleTargetName]);

  useEffect(() => {
    if (!message) return undefined;
    const timeout = window.setTimeout(() => setMessage(""), 8000);
    return () => window.clearTimeout(timeout);
  }, [message]);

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
    backgroundOpacityRef.current = emailBackgroundOpacity;
  }, [emailBackground, emailBackgroundOpacity]);

  useEffect(() => {
    htmlModeRef.current = isHtmlMode;
  }, [isHtmlMode]);

  useEffect(() => {
    editor?.setEditable(Boolean(activeDraftId));
  }, [editor, activeDraftId]);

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

  const loadHtmlIntoEditor = useCallback((html, background = null) => {
    if (!editor) return;
    const backgroundSettings = getEmailBackgroundSettings(html);
    const nextBackground = background || backgroundSettings.color;
    previewScrollTopRef.current = 0;
    htmlModeRef.current = false;
    setIsHtmlMode(false);
    backgroundRef.current = nextBackground;
    backgroundOpacityRef.current = backgroundSettings.opacity;
    stylesRef.current = getEmailStyles(html);
    setEmailBackground(nextBackground);
    setEmailBackgroundOpacity(backgroundSettings.opacity);
    setVisualEditorContent(html);
    setRawHtml(html);
  }, [editor, setVisualEditorContent]);

  function handlePreviewFrameLoad(event) {
    const frameWindow = event.currentTarget.contentWindow;
    if (!frameWindow) return;
    const restoreScroll = () => frameWindow.scrollTo(0, previewScrollTopRef.current);
    frameWindow.addEventListener("scroll", () => {
      previewScrollTopRef.current = frameWindow.scrollY;
    }, { passive: true });
    restoreScroll();
    frameWindow.requestAnimationFrame(restoreScroll);
  }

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

  async function saveAsTemplate(event) {
    event.preventDefault();
    const title = templateTitle.trim();
    if (!title || !rawHtml.trim()) return;

    setErrorMessage("");
    setIsSavingTemplate(true);
    try {
      const fileName = `${title
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
        .replace(/\s+/g, "-")
        .slice(0, 200) || "email-template"}.html`;
      const body = new FormData();
      body.append("file", new Blob([sanitizeForExport(rawHtml)], { type: "text/html" }), fileName);
      body.append("title", title);
      const template = await requestJson(await fetch("/api/email-builder/templates", {
        method: "POST",
        body
      }));
      setTemplates((current) => [template, ...current]);
      setShowSaveTemplateDialog(false);
      setMessage(`${template.title} was saved to the template library.`);
    } catch (error) {
      setErrorMessage(error.message || "Unable to save this template.");
    } finally {
      setIsSavingTemplate(false);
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

  async function createWorkspaceDraft() {
    if (!editor || isCreatingDraft) return;
    setErrorMessage("");
    setIsCreatingDraft(true);
    try {
      const draft = await requestJson(await fetch("/api/email-builder/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "New Template", html: newTemplateHtml })
      }));
      setDrafts((current) => [draft, ...current]);
      setActiveTemplateId("");
      setActiveDraftId(draft.id);
      setActiveTitle(draft.title);
      setSaveMessage("All changes saved");
      loadHtmlIntoEditor(draft.html);
      setMessage("A new workspace email is ready to edit.");
    } catch (error) {
      setErrorMessage(error.message || "Unable to create a new workspace email.");
    } finally {
      setIsCreatingDraft(false);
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

  function updateEmailBackground(value, opacity = emailBackgroundOpacity) {
    if (!isSafeColor(value)) return;
    const safeOpacity = safeOpacityValue(opacity);
    backgroundRef.current = value;
    backgroundOpacityRef.current = safeOpacity;
    setEmailBackground(value);
    setEmailBackgroundOpacity(safeOpacity);
    if (!isHtmlMode && sourceDocumentRef.current) {
      applyEmailBackgroundToDocument(sourceDocumentRef.current, value, safeOpacity);
      setRawHtml(serializeVisualSource(sourceDocumentRef.current));
    } else {
      setRawHtml(updateEmailBackgroundInHtml(rawHtml, value, safeOpacity));
    }
  }

  function updateTextColor(value, opacity = textColorOpacity) {
    if (!isSafeColor(value) || !editor) return;
    
    const safeOpacity = safeOpacityValue(opacity);
    setTextColor(value);
    setTextColorOpacity(safeOpacity);
    editor.chain().setColor(colorWithOpacity(value, safeOpacity)).run();
  }

  function updateHighlightColor(value, opacity = highlightOpacity) {
    if (!isSafeColor(value) || !editor) return;
    
    const safeOpacity = safeOpacityValue(opacity);
    setHighlightColor(value);
    setHighlightOpacity(safeOpacity);
    editor.chain().setHighlight({ color: colorWithOpacity(value, safeOpacity) }).run();
  }

  function applySelectedDesign(patch) {
    if (!editor || !selectedDesignTarget) return;
    if (selectedDesignTarget.kind === "button") {
      const linkPatch = {};
      if (Object.prototype.hasOwnProperty.call(patch, "backgroundColor")) {
        linkPatch.emailButtonBackground = patch.backgroundColor;
      }
      if (Object.prototype.hasOwnProperty.call(patch, "backgroundOpacity")) {
        linkPatch.emailButtonBackgroundOpacity = patch.backgroundOpacity;
      }
      if (Object.prototype.hasOwnProperty.call(patch, "backgroundGradient")) {
        linkPatch.emailButtonGradient = patch.backgroundGradient;
      }
      if (Object.prototype.hasOwnProperty.call(patch, "borderRadius")) {
        linkPatch.emailButtonBorderRadius = patch.borderRadius;
      }
      if (patch.padding) {
        linkPatch.emailButtonPadding = {
          top: 12,
          right: 20,
          bottom: 12,
          left: 20,
          ...(selectedDesignTarget.attrs.emailButtonPadding || {}),
          ...patch.padding
        };
      }
      editor.chain().extendMarkRange("link").updateAttributes("link", linkPatch).run();
      return;
    }

    const currentDesign = getTargetDesign(selectedDesignTarget);
    const nextDesign = { ...currentDesign, ...patch };
    if (patch.padding) {
      nextDesign.padding = { ...currentDesign.padding, ...patch.padding };
    }

    if (selectedDesignTarget.kind === "section") {
      const { node, position } = selectedDesignTarget;
      const transaction = editor.state.tr.setNodeMarkup(position, undefined, {
        ...node.attrs,
        emailDesign: nextDesign
      });
      let cellPosition = position + 1;
      node.forEach((cell) => {
        if (cell.type.name === "tableCell" || cell.type.name === "tableHeader") {
          transaction.setNodeMarkup(cellPosition, undefined, {
            ...cell.attrs,
            emailDesign: nextDesign
          });
        }
        cellPosition += cell.nodeSize;
      });
      editor.view.dispatch(transaction);
      return;
    }

    editor.chain().updateAttributes(selectedDesignTarget.type, {
      emailDesign: nextDesign
    }).run();
  }

  function applyBackgroundColor(value, opacity = selectedDesign.backgroundOpacity ?? 100) {
    if (!safeHexColor(value)) return;
    applySelectedDesign({
      backgroundColor: value,
      backgroundOpacity: safeOpacityValue(opacity),
      backgroundGradient: null
    });
  }

  function updateGradient(nextConfig) {
    setGradientConfig(nextConfig);
    const gradient = makeLinearGradient(nextConfig);
    applySelectedDesign({
      backgroundColor: safeHexColor(nextConfig.stops[0]?.color) || "#12a899",
      backgroundOpacity: safeOpacityValue(nextConfig.stops[0]?.opacity),
      backgroundGradient: gradient
    });
  }

  function updatePadding(side, value) {
    const currentPadding = selectedDesign.padding || {};
    const nextPadding = { ...currentPadding };
    if (value === "") {
      delete nextPadding[side];
    } else {
      const number = Number(value);
      if (!Number.isFinite(number) || number < 0 || number > 1600) return;
      nextPadding[side] = number;
    }
    applySelectedDesign({ padding: nextPadding });
  }

  function updateMargin(side, value) {
    const currentMargin = selectedDesign.margin || {};
    const nextMargin = { ...currentMargin };
    if (value === "") {
      delete nextMargin[side];
    } else {
      const number = Number(value);
      if (!Number.isFinite(number) || number < 0 || number > 1600) return;
      nextMargin[side] = number;
    }
    applySelectedDesign({ margin: nextMargin });
  }

  function updateButtonPadding(side, value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || number > 120) return;
    applySelectedDesign({
      padding: { ...selectedDesign.padding, [side]: number }
    });
  }

  function updateHeight(value) {
    if (value === "") {
      applySelectedDesign({ height: null });
      return;
    }
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || number > 1600) return;
    applySelectedDesign({ height: number });
  }

  function updateBorderDimension(property, value, maximum) {
    if (value === "") return;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || number > maximum) return;
    if (property === "dividerWidth") {
      applySelectedDesign({
        dividerColor: safeHexColor(selectedDesign.dividerColor) || "#d6e0e2",
        dividerWidth: number
      });
      return;
    }
    applySelectedDesign({ [property]: number });
  }

  function applyFontSize(value) {
    if (!editor) return;
    const trimmedValue = value.trim();
    if (trimmedValue === "") {
      editor.chain().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run();
      setErrorMessage("");
      return;
    }
    const size = Number(trimmedValue);
    if (!Number.isFinite(size) || size < 6 || size > 96) return;
    editor.chain().setMark("textStyle", { fontSize: `${size}px` }).run();
    setErrorMessage("");
  }

  function closeInsertDialog() {
    if (newSectionTargetRef.current && editor) {
      deleteCurrentSection(editor);
    }
    newSectionTargetRef.current = false;
    setIsNewSectionTarget(false);
    setInsertDialog(null);
    setIsEditingExisting(false);
  }

  function insertSection(type) {
    if (!editor) return;
    if (type === "rows" || type === "columns") {
      setStructureDialog({
        type,
        count: type === "rows" ? 1 : 2
      });
      return;
    }
    if (type === "container") {
      const paragraph = editor.state.schema.nodes.paragraph.create(
        null,
        editor.state.schema.text("Add content inside this container.")
      );
      editor.chain().focus().insertContent({
        type: "emailContainer",
        attrs: {
          emailDesign: {
            backgroundColor: null,
            backgroundGradient: null,
            height: null,
            heightMode: "min",
            padding: { left: 12, right: 12 }
          }
        },
        content: [paragraph.toJSON()]
      }).run();
      return;
    }

    newSectionTargetRef.current = false;
    setIsNewSectionTarget(false);
    if (type === "text") {
      editor.chain().focus().insertContent({
        type: "paragraph",
        content: [{ type: "text", text: "Write your email here." }]
      }).run();
      return;
    }
    if (type === "divider") {
      editor.chain().focus().setHorizontalRule().run();
      return;
    }
    if (type === "spacer") {
      editor.chain().focus().insertContent({
        type: "emailSpacer",
        attrs: { height: 24 }
      }).run();
      return;
    }
    if (!["image", "button"].includes(type)) return;

    setInsertUrl("");
    setInsertLabel(type === "image" ? "Describe the image" : type === "button" ? "Learn more" : "Link text");
    setIsEditingExisting(false);
    setInsertDialog(type);
  }

  function saveStructureDialog(event) {
    event.preventDefault();
    if (!editor || !structureDialog) return;
    const count = Number(structureDialog.count);
    const maximum = structureDialog.type === "rows" ? 10 : 4;
    const minimum = structureDialog.type === "rows" ? 1 : 2;
    if (!Number.isInteger(count) || count < minimum || count > maximum) {
      setErrorMessage(`Choose between ${minimum} and ${maximum} ${structureDialog.type === "rows" ? "rows" : "columns"}.`);
      return;
    }

    if (structureDialog.type === "rows") {
      for (let index = 0; index < count; index += 1) {
        insertEmailSection(editor, createSectionContent(editor.state.schema, "text"));
      }
    } else {
      insertEmailSection(editor, createSectionContent(editor.state.schema, "columns", count));
    }
    setStructureDialog(null);
    setErrorMessage("");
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
    if (newSectionTargetRef.current) {
      if (insertDialog === "image") {
        editor.chain().focus().setImage({ src: insertUrl.trim(), alt: safeText, title: safeText }).run();
      } else {
        const mark = {
          type: "link",
          attrs: {
            href: insertUrl.trim(),
            target: "_blank",
            emailButton: insertDialog === "button"
          }
        };
        const marks = [mark];
        if (insertDialog === "button") {
          marks.push({ type: "textStyle", attrs: { color: "#ffffff" } });
        }
        editor.chain().focus().insertContent({
          type: "text",
          text: safeText,
          marks
        }).run();
      }
    } else if (insertDialog === "image") {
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
    newSectionTargetRef.current = false;
    setIsNewSectionTarget(false);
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

  async function copyPreviewEmail() {
    if (!rawHtml.trim()) return;
    try {
      const emailHtml = sanitizeForExport(rawHtml);
      const emailDocument = new DOMParser().parseFromString(emailHtml, "text/html");
      const plainText = emailDocument.body.innerText || emailDocument.body.textContent || "";
      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([emailHtml], { type: "text/html" }),
            "text/plain": new Blob([plainText], { type: "text/plain" })
          })
        ]);
        setMessage("Email preview copied to the clipboard.");
      } else {
        if (!navigator.clipboard?.writeText) {
          throw new Error("Clipboard access is unavailable in this browser.");
        }
        await navigator.clipboard.writeText(plainText);
        setMessage("Email preview copied as plain text.");
      }
      setErrorMessage("");
      setIsEmailCopied(true);
      if (copiedEmailTimeoutRef.current) clearTimeout(copiedEmailTimeoutRef.current);
      copiedEmailTimeoutRef.current = setTimeout(() => {
        setIsEmailCopied(false);
        copiedEmailTimeoutRef.current = null;
      }, 2500);
    } catch (error) {
      setErrorMessage(error.message || "Unable to copy the email preview. Check your browser clipboard permissions.");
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
  const selectedSection = editor ? findCurrentSection(editor) : null;
  const canEditDesign = Boolean(editor && activeDraftId && !isHtmlMode && selectedDesignTarget);
  const canEditDimensions = canEditDesign;
  const canEditBorder = canEditDesign && selectedDesignTarget.kind !== "button";

  return (
    <div className="email-builder-page">
      <header className="email-builder-heading">
        <div>
          <h1>Email Builder</h1>
          <p>Create a new email from scratch or start from a shared template.</p>
        </div>
      </header>

      {errorMessage && <div className="email-builder-alert" role="alert">{errorMessage}</div>}
      {message && !errorMessage && <div key={message} className="email-builder-notice" role="status"><FiCheck aria-hidden="true" />{message}</div>}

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
              <div className="email-workspace-heading-actions">
                <span className="email-count">{drafts.length}</span>
                <button
                  type="button"
                  className="email-secondary-button email-create-workspace-button"
                  onClick={createWorkspaceDraft}
                  disabled={!editor || isLoading || isCreatingDraft}
                >
                  <FiPlus aria-hidden="true" />
                  {isCreatingDraft ? "Creating…" : "Create"}
                </button>
              </div>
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

        <section
          className={`email-workbench${activeDraftId ? "" : " is-template-preview"}`}
          aria-label={activeDraftId ? "Email editor" : "Email template preview"}
        >
          {!hasEmail ? (
            <div className="email-empty-canvas">
              <span className="email-empty-icon"><FiMail aria-hidden="true" /></span>
              <h2>Start building an email</h2>
              <p>Create a fresh email from the Workspace list, select an editable template, or upload your own HTML, EML, or text email.</p>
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
                  {activeDraftId ? (
                    <input
                      className="email-title-input"
                      value={activeTitle}
                      maxLength={160}
                      onChange={(event) => setActiveTitle(event.target.value)}
                      aria-label="Email title"
                    />
                  ) : (
                    <strong className="email-template-title">{activeTitle || "Untitled template"}</strong>
                  )}
                </div>
                <div className="email-workbench-actions">
                  {activeDraftId ? (
                    <>
                      <span className={`email-save-state${saveMessage.includes("Could") ? " is-error" : ""}`} role="status">{saveMessage}</span>
                      <button
                        type="button"
                        className="email-secondary-button"
                        onClick={() => {
                          setTemplateTitle(activeTitle);
                          setShowSaveTemplateDialog(true);
                        }}
                        disabled={!rawHtml.trim() || isSavingTemplate}
                      >
                        <FiFileText aria-hidden="true" /> Save as template
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="email-secondary-button"
                        onClick={copyPreviewEmail}
                        disabled={!rawHtml.trim()}
                        title="Copy the full email preview"
                      >
                        {isEmailCopied ? <FiCheck aria-hidden="true" /> : <FiCopy aria-hidden="true" />}
                        {isEmailCopied ? "Copied" : "Copy email"}
                      </button>
                      <button type="button" className="email-primary-button" onClick={cloneToWorkspace} disabled={!rawHtml.trim()}>
                        <FiCopy aria-hidden="true" /> Clone to workspace
                      </button>
                    </>
                  )}
                </div>
              </div>

              {!activeDraftId && (
                <div className="email-template-note">
                  <FiAlertCircle aria-hidden="true" />
                  <span><b>This is a shared template!</b> Clone it to your workspace to make changes.</span>
                </div>
              )}

              <div className="email-editor-toolbar" aria-label="Email formatting tools">
                <div className="email-toolbar-group">
                  <ToolbarButton label="Undo" disabled={!editor?.can().undo()} onClick={() => editor?.chain().focus().undo().run()}><FiRotateCcw /></ToolbarButton>
                  <ToolbarButton label="Redo" disabled={!editor?.can().redo()} onClick={() => editor?.chain().focus().redo().run()}><FiRotateCw /></ToolbarButton>
                </div>
                <div className="email-toolbar-divider" />
                <select
                  aria-label="Text style"
                  className="email-toolbar-select email-block-style-select"
                  value={editor?.isActive("heading", { level: 1 }) ? "h1"
                    : editor?.isActive("heading", { level: 2 }) ? "h2"
                      : editor?.isActive("heading", { level: 3 }) ? "h3"
                        : editor?.isActive("heading", { level: 4 }) ? "h4"
                          : editor?.isActive("heading", { level: 5 }) ? "h5"
                            : editor?.isActive("heading", { level: 6 }) ? "h6"
                              : "paragraph"}
                  disabled={!editor || !hasEmail || isHtmlMode}
                  onChange={(event) => {
                    if (event.target.value === "paragraph") {
                      editor?.chain().focus().setParagraph().run();
                    } else {
                      editor?.chain().focus().setHeading({ level: Number(event.target.value.slice(1)) }).run();
                    }
                  }}
                >
                  <option value="paragraph">Paragraph</option>
                  <option value="h1">Heading 1</option>
                  <option value="h2">Heading 2</option>
                  <option value="h3">Heading 3</option>
                  <option value="h4">Heading 4</option>
                  <option value="h5">Heading 5</option>
                  <option value="h6">Heading 6</option>
                </select>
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
                <div className="email-font-size-control" title="Font size">
                  <div>
                    <input
                      id="email-font-size"
                      aria-label="Font size in pixels"
                      title="Font size"
                      type="number"
                      min="6"
                      max="96"
                      step="1"
                      value={fontSizeInput}
                      placeholder={fontSizeIsMixed ? "Mixed" : "16"}
                      disabled={!editor || !hasEmail || isHtmlMode}
                      onChange={(event) => {
                        const value = event.target.value;
                        setFontSizeInput(value);
                        setFontSizeIsMixed(false);
                        applyFontSize(value);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          applyFontSize(fontSizeInput);
                        }
                      }}
                      onBlur={() => {
                        const size = Number(fontSizeInput);
                        if (fontSizeInput.trim() && (!Number.isFinite(size) || size < 6 || size > 96)) {
                          setErrorMessage("Font size must be between 6 and 96 pixels.");
                        }
                      }}
                    />
                    <span>px</span>
                  </div>
                </div>
                <div className="email-toolbar-divider" />
                <div className="email-toolbar-group">
                  <ToolbarButton label="Bold" active={Boolean(editor?.isActive("bold"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleBold().run()}><FiBold /></ToolbarButton>
                  <ToolbarButton label="Italic" active={Boolean(editor?.isActive("italic"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleItalic().run()}><FiItalic /></ToolbarButton>
                  <ToolbarButton label="Underline" active={Boolean(editor?.isActive("underline"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleUnderline().run()}><FiUnderline /></ToolbarButton>
                  <ToolbarButton label="Strikethrough" active={Boolean(editor?.isActive("strike"))} disabled={!editor} onClick={() => editor?.chain().focus().toggleStrike().run()}><span className="email-strike-icon">S</span></ToolbarButton>
                </div>
                <div className="email-toolbar-divider" />
                <div className="email-toolbar-group">
                  <div className="email-color-tool" title="Text color">
                    <span>A</span>
                    <EmailColorControl
                      label="Text color"
                      color={textColor}
                      opacity={textColorOpacity}
                      compact
                      disabled={!editor}
                      onColorChange={(color) => updateTextColor(color)}
                      onOpacityChange={(opacity) => updateTextColor(textColor, opacity)}
                    />
                  </div>
                  <div className="email-color-tool is-highlight" title="Text background color">
                    <span>▰</span>
                    <EmailColorControl
                      label="Text background color"
                      color={highlightColor}
                      opacity={highlightOpacity}
                      compact
                      disabled={!editor}
                      onColorChange={(color) => updateHighlightColor(color)}
                      onOpacityChange={(opacity) => updateHighlightColor(highlightColor, opacity)}
                    />
                  </div>
                  <div className="email-color-tool is-email-color" title="Email background color">
                    <span>▧</span>
                    <EmailColorControl
                      label="Email background color"
                      color={emailBackground}
                      opacity={emailBackgroundOpacity}
                      compact
                      disabled={!editor}
                      onColorChange={(color) => updateEmailBackground(color)}
                      onOpacityChange={(opacity) => updateEmailBackground(emailBackground, opacity)}
                    />
                  </div>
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
                    newSectionTargetRef.current = false;
                    setIsNewSectionTarget(false);
                    setInsertDialog("link");
                  }}><FiLink /></ToolbarButton>
                  <ToolbarButton label="Edit selected image" disabled={!editor?.isActive("image")} onClick={() => {
                    const attributes = editor?.getAttributes("image");
                    setInsertLabel(attributes?.alt || "");
                    setInsertUrl(attributes?.src || "");
                    setIsEditingExisting(true);
                    newSectionTargetRef.current = false;
                    setIsNewSectionTarget(false);
                    setInsertDialog("image");
                  }}><FiImage /></ToolbarButton>
                </div>
                <div className="email-toolbar-divider" />
                <div className="email-toolbar-group email-section-controls">
                  <label className="email-add-section-label" htmlFor="email-add-layout">Add layout</label>
                  <select id="email-add-layout" className="email-toolbar-select" defaultValue="" disabled={!editor || !hasEmail || isHtmlMode} onChange={(event) => {
                    if (event.target.value) insertSection(event.target.value);
                    event.target.value = "";
                  }}>
                    <option value="" disabled>Choose…</option>
                    <option value="rows">Section rows…</option>
                    <option value="columns">Columns…</option>
                    <option value="container">Container</option>
                  </select>
                  <label className="email-add-section-label" htmlFor="email-add-content">Add content</label>
                  <select id="email-add-content" className="email-toolbar-select" defaultValue="" disabled={!editor || !hasEmail || isHtmlMode} onChange={(event) => {
                    if (event.target.value) insertSection(event.target.value);
                    event.target.value = "";
                  }}>
                    <option value="" disabled>Choose…</option>
                      <optgroup label="Content elements">
                        <option value="text">Text</option>
                        <option value="image">Image</option>
                        <option value="button">Button</option>
                        <option value="divider">Divider</option>
                        <option value="spacer">Spacer</option>
                      </optgroup>
                  </select>
                    <ToolbarButton label="Duplicate section below" disabled={!editor || !hasEmail || isHtmlMode || selectedSection?.kind !== "section"} onClick={() => duplicateCurrentSection(editor)}><FiCopy /></ToolbarButton>
                  <ToolbarButton label="Move section up" disabled={!editor || !hasEmail || isHtmlMode || !selectedSection || selectedSection.index === 0} onClick={() => moveCurrentSection(editor, -1)}><FiArrowUp /></ToolbarButton>
                  <ToolbarButton label="Move section down" disabled={!editor || !hasEmail || isHtmlMode || !selectedSection || selectedSection.index >= selectedSection.count - 1} onClick={() => moveCurrentSection(editor, 1)}><FiArrowDown /></ToolbarButton>
                  <ToolbarButton label="Delete section" disabled={!editor || !hasEmail || isHtmlMode || !selectedSection} onClick={() => deleteCurrentSection(editor)}><FiTrash2 /></ToolbarButton>
                </div>
              </div>

              <section className="email-design-panel" aria-label="Selected element design" data-selection-revision={editorRevision}>
                <div className="email-design-panel-heading">
                  <div>
                    <span className="email-builder-eyebrow">DESIGN INSPECTOR</span>
                    <strong>{selectedDesignTarget?.label || "Select a layout element"}</strong>
                    {isNewSectionTarget && <small>New row section</small>}
                  </div>
                  <div className="email-design-target">
                    <label htmlFor="email-design-target">Style target</label>
                    <select
                      id="email-design-target"
                      value={selectedDesignTarget?.name || ""}
                      disabled={!designTargets.length || isHtmlMode}
                      onChange={(event) => setSelectedStyleTargetName(event.target.value)}
                    >
                      {designTargets.map((target) => (
                        <option key={target.name} value={target.name}>{target.label}</option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    className="email-design-collapse"
                    aria-expanded={designPanelOpen}
                    onClick={() => setDesignPanelOpen((open) => !open)}
                  >
                    {designPanelOpen ? "Hide controls" : "Show controls"}
                  </button>
                </div>

                {designPanelOpen && (
                  <div className="email-design-controls">
                    <div className="email-design-group">
                      <h3>Background</h3>
                      <div className="email-design-color">
                        <span>{selectedDesignTarget?.kind === "button" ? "Button fill" : "Fill color"}</span>
                        <EmailColorControl
                          label={selectedDesignTarget?.kind === "button" ? "Button fill" : "Selected element background"}
                          color={selectedDesign.backgroundColor}
                          opacity={selectedDesign.backgroundOpacity ?? 100}
                          disabled={!canEditDesign}
                          onColorChange={(color) => applyBackgroundColor(
                            color,
                            selectedDesign.backgroundOpacity ?? 100
                          )}
                          onOpacityChange={(opacity) => applyBackgroundColor(
                            selectedDesign.backgroundColor || "#ffffff",
                            opacity
                          )}
                        />
                      </div>
                      <label className="email-gradient-toggle">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedDesign.backgroundGradient)}
                          disabled={!canEditDesign}
                          onChange={(event) => {
                            if (event.target.checked) {
                              const color = safeHexColor(selectedDesign.backgroundColor) || gradientConfig.stops[0].color;
                              updateGradient({
                                ...gradientConfig,
                                stops: [{
                                  color,
                                  opacity: selectedDesign.backgroundOpacity ?? 100
                                }, ...gradientConfig.stops.slice(1)]
                              });
                            } else {
                              applySelectedDesign({ backgroundGradient: null });
                            }
                          }}
                        />
                        <span>Use linear gradient</span>
                      </label>
                      {selectedDesign.backgroundGradient && (
                        <div className="email-gradient-controls">
                          <label>
                            <span>Angle</span>
                            <div className="email-unit-input">
                              <input
                                aria-label="Gradient angle in degrees"
                                type="number"
                                min="0"
                                max="360"
                                step="15"
                                value={gradientConfig.angle}
                                disabled={!canEditDesign}
                                onChange={(event) => {
                                  const angle = Number(event.target.value);
                                  if (angle >= 0 && angle <= 360) updateGradient({ ...gradientConfig, angle });
                                }}
                              />
                              <span>deg</span>
                            </div>
                          </label>
                          <div className="email-gradient-stops">
                            {gradientConfig.stops.map((stop, index) => (
                              <div key={`gradient-stop-${index}`} className="email-gradient-stop">
                                <span>Stop {index + 1}</span>
                                <EmailColorControl
                                  label={`Gradient stop ${index + 1}`}
                                  color={stop.color}
                                  opacity={stop.opacity ?? 100}
                                  disabled={!canEditDesign}
                                  onColorChange={(color) => {
                                    const stops = gradientConfig.stops.map((item, stopIndex) => (
                                      stopIndex === index ? { ...item, color } : item
                                    ));
                                    updateGradient({ ...gradientConfig, stops });
                                  }}
                                  onOpacityChange={(opacity) => {
                                    const stops = gradientConfig.stops.map((item, stopIndex) => (
                                      stopIndex === index ? { ...item, opacity } : item
                                    ));
                                    updateGradient({ ...gradientConfig, stops });
                                  }}
                                />
                                {gradientConfig.stops.length > 2 && (
                                  <button
                                    type="button"
                                    aria-label={`Remove gradient stop ${index + 1}`}
                                    disabled={!canEditDesign}
                                    onClick={() => updateGradient({
                                      ...gradientConfig,
                                      stops: gradientConfig.stops.filter((_, stopIndex) => stopIndex !== index)
                                    })}
                                  >
                                    <FiX aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            ))}
                            {gradientConfig.stops.length < 5 && (
                              <button
                                type="button"
                                className="email-gradient-add-stop"
                                disabled={!canEditDesign}
                                onClick={() => updateGradient({
                                  ...gradientConfig,
                                  stops: [
                                    ...gradientConfig.stops,
                                    { color: gradientConfig.stops[gradientConfig.stops.length - 1]?.color || "#176183" }
                                  ]
                                })}
                              >
                                <FiPlus aria-hidden="true" /> Add stop
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                      {selectedDesignTarget?.kind !== "button" && selectedDesignTarget?.type !== "horizontalRule" && (
                        <label>
                          <span>Border radius</span>
                          <div className="email-unit-input">
                            <input
                              aria-label="Border radius in pixels"
                              type="number"
                              min="0"
                              max="100"
                              value={selectedDesign.borderRadius ?? 0}
                              disabled={!canEditBorder}
                              onChange={(event) => updateBorderDimension("borderRadius", event.target.value, 100)}
                            />
                            <span>px</span>
                          </div>
                        </label>
                      )}
                      {selectedDesignTarget?.type !== "horizontalRule" && (
                        <>
                          <label className="email-gradient-toggle">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedDesign.borderColor && selectedDesign.borderWidth > 0)}
                              disabled={!canEditBorder}
                              onChange={(event) => {
                                if (event.target.checked) {
                                  applySelectedDesign({
                                    borderColor: safeHexColor(selectedDesign.borderColor) || "#18323a",
                                    borderWidth: safePixelValue(selectedDesign.borderWidth, 20) || 1
                                  });
                                } else {
                                  applySelectedDesign({
                                    borderColor: null,
                                    borderWidth: null
                                  });
                                }
                              }}
                            />
                            <span>Add border</span>
                          </label>
                          {selectedDesign.borderColor && selectedDesign.borderWidth > 0 && (
                        <div className="email-border-controls">
                          <div className="email-design-color">
                            <span>Border color</span>
                            <EmailColorControl
                              label="Border"
                              color={selectedDesign.borderColor}
                              opacity={selectedDesign.borderOpacity ?? 100}
                              disabled={!canEditBorder}
                              onColorChange={(color) => applySelectedDesign({
                                borderColor: color,
                                borderOpacity: selectedDesign.borderOpacity ?? 100
                              })}
                              onOpacityChange={(borderOpacity) => applySelectedDesign({
                                borderColor: selectedDesign.borderColor || "#18323a",
                                borderOpacity
                              })}
                            />
                          </div>
                          <div className="email-dimension-row">
                            <label>
                              <span>Border size</span>
                              <div className="email-unit-input">
                                <input
                                  aria-label="Border size in pixels"
                                  type="number"
                                  min="0"
                                  max="20"
                                  value={selectedDesign.borderWidth}
                                  disabled={!canEditBorder}
                                  onChange={(event) => updateBorderDimension("borderWidth", event.target.value, 20)}
                                />
                                <span>px</span>
                              </div>
                            </label>
                          </div>
                        </div>
                          )}
                        </>
                      )}
                    </div>

                    <div className="email-design-group">
                      <h3>{selectedDesignTarget?.kind === "button" ? "Button size & spacing" : "Size & spacing"}</h3>
                      {selectedDesignTarget?.kind === "button" ? (
                        <div className="email-dimension-row email-button-dimension-row">
                          {[
                            ["top", "Vertical padding"],
                            ["right", "Horizontal padding"]
                          ].map(([side, label]) => (
                            <label key={side}>
                              <span>{label}</span>
                              <div className="email-unit-input">
                                <input
                                  aria-label={`Button ${label.toLowerCase()} in pixels`}
                                  type="number"
                                  min="0"
                                  max="120"
                                  value={selectedDesign.padding?.[side] ?? ""}
                                  disabled={!canEditDimensions}
                                  onChange={(event) => updateButtonPadding(side, event.target.value)}
                                />
                                <span>px</span>
                              </div>
                            </label>
                          ))}
                          <label>
                            <span>Corner radius</span>
                            <div className="email-unit-input">
                              <input
                                aria-label="Button corner radius in pixels"
                                type="number"
                                min="0"
                                max="100"
                                value={selectedDesign.borderRadius ?? 6}
                                disabled={!canEditDimensions}
                                onChange={(event) => updateBorderDimension("borderRadius", event.target.value, 100)}
                              />
                              <span>px</span>
                            </div>
                          </label>
                        </div>
                      ) : selectedDesignTarget?.type === "horizontalRule" ? (
                        <>
                          <div className="email-dimension-row">
                            <div className="email-design-color">
                              <span>Divider color</span>
                              <EmailColorControl
                                label="Divider"
                                color={selectedDesign.dividerColor}
                                opacity={selectedDesign.dividerOpacity ?? 100}
                                disabled={!canEditDimensions}
                                onColorChange={(color) => applySelectedDesign({
                                  dividerColor: color,
                                  dividerOpacity: selectedDesign.dividerOpacity ?? 100,
                                  dividerWidth: selectedDesign.dividerWidth ?? 100
                                })}
                                onOpacityChange={(dividerOpacity) => applySelectedDesign({
                                  dividerColor: selectedDesign.dividerColor || "#d6e0e2",
                                  dividerOpacity,
                                  dividerWidth: selectedDesign.dividerWidth ?? 100
                                })}
                              />
                            </div>
                            <label>
                              <span>Divider width</span>
                              <div className="email-unit-input">
                                <input
                                  aria-label="Divider width in percent"
                                  type="number"
                                  min="1"
                                  max="100"
                                  value={selectedDesign.dividerWidth ?? 100}
                                  disabled={!canEditDimensions}
                                  onChange={(event) => updateBorderDimension("dividerWidth", event.target.value, 100)}
                                />
                                <span>%</span>
                              </div>
                            </label>
                          </div>
                          <div className="email-spacing-subsection email-spacing-margin">
                            <strong>Margin</strong>
                            <div className="email-padding-grid" aria-label="Margin in pixels">
                              {["top", "bottom", "left", "right"].map((side) => (
                                <label key={side}>
                                  <span>{side[0].toUpperCase() + side.slice(1)}</span>
                                  <div className="email-unit-input">
                                    <input
                                      aria-label={`${side} margin in pixels`}
                                      type="number"
                                      min="0"
                                      max="1600"
                                      value={selectedDesign.margin?.[side] ?? ""}
                                      placeholder="Auto"
                                      disabled={!canEditDimensions}
                                      onChange={(event) => updateMargin(side, event.target.value)}
                                    />
                                    <span>px</span>
                                  </div>
                                </label>
                              ))}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="email-dimension-row">
                            <label>
                              <span>Height</span>
                              <div className="email-unit-input">
                                <input
                                  aria-label="Selected element height in pixels"
                                  type="number"
                                  min="0"
                                  max="1600"
                                  value={selectedDesign.height ?? ""}
                                  placeholder="Auto"
                                  disabled={!canEditDimensions}
                                  onChange={(event) => updateHeight(event.target.value)}
                                />
                                <span>px</span>
                              </div>
                            </label>
                            <label>
                              <span>Height behavior</span>
                              <select
                                value={selectedDesign.heightMode || "min"}
                                disabled={!canEditDimensions || selectedDesign.height === null}
                                onChange={(event) => applySelectedDesign({ heightMode: event.target.value })}
                              >
                                <option value="min">Minimum</option>
                                <option value="fixed">Fixed</option>
                              </select>
                            </label>
                          </div>
                          <div className="email-spacing-subsection">
                            <strong>Padding</strong>
                            <div className="email-padding-grid" aria-label="Padding in pixels">
                              {["top", "bottom", "left", "right"].map((side) => (
                                <label key={side}>
                                  <span>{side[0].toUpperCase() + side.slice(1)}</span>
                                  <div className="email-unit-input">
                                    <input
                                      aria-label={`${side} padding in pixels`}
                                      type="number"
                                      min="0"
                                      max="1600"
                                      value={selectedDesign.padding?.[side] ?? ""}
                                      placeholder="Auto"
                                      disabled={!canEditDimensions}
                                      onChange={(event) => updatePadding(side, event.target.value)}
                                    />
                                    <span>px</span>
                                  </div>
                                </label>
                              ))}
                            </div>
                          </div>
                          <div className="email-spacing-subsection email-spacing-margin">
                            <strong>Margin</strong>
                            <div className="email-padding-grid" aria-label="Margin in pixels">
                              {["top", "bottom", "left", "right"].map((side) => (
                                <label key={side}>
                                  <span>{side[0].toUpperCase() + side.slice(1)}</span>
                                  <div className="email-unit-input">
                                    <input
                                      aria-label={`${side} margin in pixels`}
                                      type="number"
                                      min="0"
                                      max="1600"
                                      value={selectedDesign.margin?.[side] ?? ""}
                                      placeholder="Auto"
                                      disabled={!canEditDimensions}
                                      onChange={(event) => updateMargin(side, event.target.value)}
                                    />
                                    <span>px</span>
                                  </div>
                                </label>
                              ))}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </section>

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
                    <div className="email-canvas-toolbar-actions">
                      <button
                        type="button"
                        className="email-secondary-button email-preview-copy-button"
                        onClick={copyHtml}
                        disabled={!rawHtml.trim()}
                        title="Copy the email HTML source"
                      >
                        <FiCopy aria-hidden="true" /> Copy HTML
                      </button>
                      <div className="email-canvas-background">
                        <span>Background</span>
                        <EmailColorControl
                          label="Email background"
                          color={emailBackground}
                          opacity={emailBackgroundOpacity}
                          onColorChange={(color) => updateEmailBackground(color)}
                          onOpacityChange={(opacity) => updateEmailBackground(emailBackground, opacity)}
                        />
                      </div>
                    </div>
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
                    <div className="email-preview-actions">
                      <button
                        type="button"
                        className="email-secondary-button email-preview-copy-button"
                        onClick={copyPreviewEmail}
                        disabled={!rawHtml.trim()}
                        title="Copy the full email preview"
                      >
                        {isEmailCopied ? <FiCheck aria-hidden="true" /> : <FiCopy aria-hidden="true" />}
                        {isEmailCopied ? "Copied" : "Copy email"}
                      </button>
                      <span className="email-preview-device">600 px</span>
                    </div>
                  </div>
                  <iframe
                    className="email-preview-frame"
                    title="Live email preview"
                    sandbox="allow-same-origin"
                    onLoad={handlePreviewFrameLoad}
                    srcDoc={previewHtml || "<!doctype html><html><body></body></html>"}
                  />
                </section>
              </div>
              {!activeDraftId && (
                <section className="email-template-preview" aria-label="Email template preview">
                  <iframe
                    className="email-template-preview-frame"
                    title="Email template preview"
                    sandbox=""
                    srcDoc={previewHtml || "<!doctype html><html><body></body></html>"}
                  />
                </section>
              )}
            </>
          )}
        </section>
      </div>

      {showSaveTemplateDialog && (
        <div className="email-dialog-backdrop" role="presentation">
          <form className="email-dialog" role="dialog" aria-modal="true" aria-labelledby="email-save-template-title" onSubmit={saveAsTemplate}>
            <div className="email-dialog-heading">
              <div>
                <span className="email-builder-eyebrow">TEMPLATE LIBRARY</span>
                <h2 id="email-save-template-title">Save as a new template</h2>
              </div>
              <button
                type="button"
                className="email-icon-button"
                onClick={() => setShowSaveTemplateDialog(false)}
                aria-label="Close dialog"
                disabled={isSavingTemplate}
              >
                <FiX aria-hidden="true" />
              </button>
            </div>
            <label>
              <span>Template name</span>
              <input
                type="text"
                required
                maxLength={160}
                value={templateTitle}
                onChange={(event) => setTemplateTitle(event.target.value)}
                autoFocus
              />
            </label>
            <div className="email-dialog-actions">
              <button
                type="button"
                className="email-secondary-button"
                onClick={() => setShowSaveTemplateDialog(false)}
                disabled={isSavingTemplate}
              >
                Cancel
              </button>
              <button type="submit" className="email-primary-button" disabled={isSavingTemplate || !templateTitle.trim()}>
                <FiFileText aria-hidden="true" /> {isSavingTemplate ? "Saving…" : "Save template"}
              </button>
            </div>
          </form>
        </div>
      )}

      {structureDialog && (
        <div className="email-dialog-backdrop" role="presentation">
          <form className="email-dialog" role="dialog" aria-modal="true" aria-labelledby="email-structure-title" onSubmit={saveStructureDialog}>
            <div className="email-dialog-heading">
              <div>
                <span className="email-builder-eyebrow">ADD LAYOUT</span>
                <h2 id="email-structure-title">
                  {structureDialog.type === "rows" ? "Add section rows" : "Choose the number of columns"}
                </h2>
              </div>
              <button type="button" className="email-icon-button" onClick={() => setStructureDialog(null)} aria-label="Close dialog">
                <FiX aria-hidden="true" />
              </button>
            </div>
            <label>
              <span>{structureDialog.type === "rows" ? "Number of rows (1–10)" : "Number of columns (2–4)"}</span>
              <input
                type="number"
                required
                min={structureDialog.type === "rows" ? 1 : 2}
                max={structureDialog.type === "rows" ? 10 : 4}
                step="1"
                value={structureDialog.count}
                onChange={(event) => setStructureDialog((current) => ({ ...current, count: event.target.value }))}
                autoFocus
              />
            </label>
            <div className="email-dialog-actions">
              <button type="button" className="email-secondary-button" onClick={() => setStructureDialog(null)}>Cancel</button>
              <button type="submit" className="email-primary-button"><FiPlus aria-hidden="true" /> Add layout</button>
            </div>
          </form>
        </div>
      )}

      {insertDialog && (
        <div className="email-dialog-backdrop" role="presentation">
          <form className="email-dialog" role="dialog" aria-modal="true" aria-labelledby="email-insert-title" onSubmit={saveInsertDialog}>
            <div className="email-dialog-heading">
              <div>
                <span className="email-builder-eyebrow">ADD CONTENT</span>
                <h2 id="email-insert-title">
                  {insertDialog === "image"
                    ? isEditingExisting ? "Edit image" : "Add an image"
                    : insertDialog === "button" ? "Add a button" : "Add a link"}
                </h2>
              </div>
              <button type="button" className="email-icon-button" onClick={closeInsertDialog} aria-label="Close dialog"><FiX aria-hidden="true" /></button>
            </div>
            <label>
              <span>{insertDialog === "image" ? "Image URL" : "Destination URL"}</span>
              <input type="text" inputMode="url" required value={insertUrl} onChange={(event) => setInsertUrl(event.target.value)} placeholder="https://example.com/…" />
            </label>
            <label>
              <span>{insertDialog === "image" ? "Alternative text" : insertDialog === "button" ? "Button label" : "Link text"}</span>
              <input type="text" maxLength={200} required value={insertLabel} onChange={(event) => setInsertLabel(event.target.value)} />
            </label>
            <div className="email-dialog-actions">
              <button type="button" className="email-secondary-button" onClick={closeInsertDialog}>Cancel</button>
              <button type="submit" className="email-primary-button"><FiPlus aria-hidden="true" /> {isEditingExisting ? "Save changes" : "Add"}</button>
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

