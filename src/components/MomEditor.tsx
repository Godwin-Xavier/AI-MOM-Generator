"use client";

import { useEditor, EditorContent, NodeViewWrapper, ReactNodeViewRenderer, NodeViewProps } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle } from '@tiptap/extension-text-style';
import { FontFamily } from '@tiptap/extension-font-family';
import { Color } from '@tiptap/extension-color';
import { Image as TiptapImage } from '@tiptap/extension-image';
import { BulletList } from '@tiptap/extension-bullet-list';
import { OrderedList } from '@tiptap/extension-ordered-list';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { Extension } from '@tiptap/core';
import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Bold, Italic, Strikethrough, Heading1, Heading2, Heading3,
  List, ListOrdered, Minus, Quote, Code, Undo2, Redo2,
  Pilcrow, Type, ChevronDown, AlignLeft, AlignCenter, AlignRight,
  Maximize2, ImagePlus, ALargeSmall, Palette, X,
} from 'lucide-react';

/* ─────────────────────────────────────────────────────────────
   CUSTOM FONT SIZE EXTENSION (built on TextStyle — no new pkg)
───────────────────────────────────────────────────────────── */
declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (size: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
  }
}
const FontSize = Extension.create({
  name: 'fontSize',
  addOptions() { return { types: ['textStyle'] }; },
  addGlobalAttributes() {
    return [{
      types: this.options.types,
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (el: HTMLElement) => {
            const style = el.getAttribute('style') || '';
            const match = style.match(/font-size:\s*([^;]+)/);
            return match ? match[1].trim() : null;
          },
          renderHTML: (attrs: Record<string, string>) =>
            attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {},
        },
      },
    }];
  },
  addCommands() {
    return {
      setFontSize: (size: string) => ({ chain }) =>
        chain().setMark('textStyle', { fontSize: size }).run(),
      unsetFontSize: () => ({ chain }) =>
        chain().unsetMark('textStyle').run(),
    };
  },
});

/* ─────────────────────────────────────────────────────────────
   FONT SIZE PRESETS
───────────────────────────────────────────────────────────── */
const FONT_SIZES = ['10','11','12','13','14','16','18','20','24','28','32','36','48','64','72','96'];

/* ─────────────────────────────────────────────────────────────
   FONT OPTIONS
───────────────────────────────────────────────────────────── */
const FONTS = [
  { label: 'Default',       value: '' },
  { label: 'Arial',         value: 'Arial, sans-serif' },
  { label: 'Calibri',       value: 'Calibri, sans-serif' },
  { label: 'Georgia',       value: 'Georgia, serif' },
  { label: 'Helvetica',     value: 'Helvetica, sans-serif' },
  { label: 'Times New Roman', value: '"Times New Roman", serif' },
  { label: 'Trebuchet MS',  value: '"Trebuchet MS", sans-serif' },
  { label: 'Verdana',       value: 'Verdana, sans-serif' },
  { label: 'Courier New',   value: '"Courier New", monospace' },
  { label: 'Garamond',      value: 'Garamond, serif' },
  { label: 'Palatino',      value: '"Palatino Linotype", serif' },
];

/* ─────────────────────────────────────────────────────────────
   COLOUR PALETTE (Outlook / Word style)
───────────────────────────────────────────────────────────── */
const COLOR_PALETTE = [
  // Row 1 — blacks & whites
  ['#000000','#1e293b','#334155','#64748b','#94a3b8','#cbd5e1','#e2e8f0','#f1f5f9','#f8fafc','#ffffff'],
  // Row 2 — reds / oranges
  ['#7f1d1d','#991b1b','#dc2626','#ef4444','#f87171','#fed7aa','#fdba74','#fb923c','#f97316','#ea580c'],
  // Row 3 — yellows / greens
  ['#713f12','#a16207','#ca8a04','#eab308','#fde047','#bbf7d0','#86efac','#4ade80','#22c55e','#16a34a'],
  // Row 4 — blues / indigos
  ['#1e3a5f','#1d4ed8','#2563eb','#3b82f6','#60a5fa','#bfdbfe','#a5f3fc','#67e8f9','#06b6d4','#0891b2'],
  // Row 5 — purples / pinks
  ['#3b0764','#6d28d9','#7c3aed','#8b5cf6','#a78bfa','#e9d5ff','#f9a8d4','#f472b6','#ec4899','#be185d'],
];

/* ─────────────────────────────────────────────────────────────
   BULLET & NUMBER LIST STYLE OPTIONS (Outlook-style)
───────────────────────────────────────────────────────────── */
const BULLET_STYLES = [
  { label: 'Disc',   value: 'disc',   icon: '●' },
  { label: 'Circle', value: 'circle', icon: '○' },
  { label: 'Square', value: 'square', icon: '■' },
];

const NUMBER_STYLES = [
  { label: 'Decimal',     value: 'decimal',     example: '1, 2, 3' },
  { label: 'Lower Alpha', value: 'lower-alpha', example: 'a, b, c' },
  { label: 'Upper Alpha', value: 'upper-alpha', example: 'A, B, C' },
  { label: 'Lower Roman', value: 'lower-roman', example: 'i, ii, iii' },
  { label: 'Upper Roman', value: 'upper-roman', example: 'I, II, III' },
];

/* ─────────────────────────────────────────────────────────────
   CUSTOM BULLET LIST — supports list-style-type attribute
───────────────────────────────────────────────────────────── */
const CustomBulletList = BulletList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyleType: {
        default: 'disc',
        parseHTML: (element: HTMLElement) => {
          const style = element.getAttribute('style') || '';
          const match = style.match(/list-style-type:\s*([^;]+)/);
          if (match) return match[1].trim();
          return element.getAttribute('data-list-style') || 'disc';
        },
        renderHTML: (attributes: Record<string, string>) => ({
          style: `list-style-type: ${attributes.listStyleType}`,
          'data-list-style': attributes.listStyleType,
        }),
      },
    };
  },
});

/* ─────────────────────────────────────────────────────────────
   CUSTOM ORDERED LIST — supports list-style-type attribute
───────────────────────────────────────────────────────────── */
const CustomOrderedList = OrderedList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyleType: {
        default: 'decimal',
        parseHTML: (element: HTMLElement) => {
          const style = element.getAttribute('style') || '';
          const match = style.match(/list-style-type:\s*([^;]+)/);
          if (match) return match[1].trim();
          return element.getAttribute('data-list-style') || 'decimal';
        },
        renderHTML: (attributes: Record<string, string>) => ({
          style: `list-style-type: ${attributes.listStyleType}`,
          'data-list-style': attributes.listStyleType,
        }),
      },
    };
  },
});

/* ─────────────────────────────────────────────────────────────
   CUSTOM IMAGE EXTENSION — adds style attribute + NodeView
───────────────────────────────────────────────────────────── */
const CustomImage = TiptapImage.extend({
  draggable: true,

  addAttributes() {
    return {
      ...this.parent?.(),
      style: {
        default: 'display:block;max-width:100%;margin:8px 0;',
        parseHTML: (el) => el.getAttribute('style') ?? 'display:block;max-width:100%;margin:8px 0;',
        renderHTML: (attrs) => ({ style: attrs.style ?? '' }),
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView);
  },
});

/* Alignment presets for the image toolbar */
const IMG_ALIGNMENTS = [
  {
    id: 'left',
    label: 'Float left (text wraps right)',
    icon: <AlignLeft size={13} />,
    style: 'float:left;margin:0 18px 12px 0;max-width:45%;display:inline;clear:left;',
  },
  {
    id: 'center',
    label: 'Center',
    icon: <AlignCenter size={13} />,
    style: 'display:block;margin:12px auto;max-width:75%;float:none;clear:both;',
  },
  {
    id: 'right',
    label: 'Float right (text wraps left)',
    icon: <AlignRight size={13} />,
    style: 'float:right;margin:0 0 12px 18px;max-width:45%;display:inline;clear:right;',
  },
  {
    id: 'full',
    label: 'Full width',
    icon: <Maximize2 size={13} />,
    style: 'display:block;max-width:100%;margin:12px 0;float:none;clear:both;',
  },
];

const IMG_SIZES = [
  { label: 'S', pct: '25%' },
  { label: 'M', pct: '50%' },
  { label: 'L', pct: '75%' },
  { label: 'XL', pct: '100%' },
];

function changeMaxWidth(style: string, pct: string): string {
  if (/max-width:[^;]+/.test(style)) {
    return style.replace(/max-width:[^;]+/, `max-width:${pct}`);
  }
  return style + `max-width:${pct};`;
}

/* ─────────────────────────────────────────────────────────────
   IMAGE NODE VIEW COMPONENT
───────────────────────────────────────────────────────────── */
function ImageNodeView({ node, updateAttributes, selected }: NodeViewProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const attrs = node.attrs as { src: string; alt?: string; style?: string };
  const { src, alt, style = 'display:block;max-width:100%;margin:8px 0;' } = attrs;

  /* Apply CSS text directly to the img element so floats etc. work */
  useEffect(() => {
    if (!imgRef.current) return;
    imgRef.current.style.cssText = style;
    imgRef.current.style.outline = selected ? '2.5px solid #4f46e5' : 'none';
    imgRef.current.style.outlineOffset = '2px';
    imgRef.current.style.cursor = 'default';
  }, [style, selected]);

  const activeAlign = IMG_ALIGNMENTS.find(a => style === a.style)?.id ?? null;

  return (
    <NodeViewWrapper as="div" data-drag-handle style={{ display: 'block', overflow: 'hidden' }}>
      <div contentEditable={false} style={{ display: 'inline-block', position: 'relative', maxWidth: '100%' }}>
        {/* Floating toolbar — visible only when the image is selected */}
        {selected && (
          <div
            style={{
              position: 'absolute',
              top: -48,
              left: '50%',
              transform: 'translateX(-50%)',
              background: '#1e293b',
              borderRadius: 10,
              padding: '5px 10px',
              display: 'flex',
              alignItems: 'center',
              gap: 3,
              zIndex: 200,
              boxShadow: '0 6px 24px rgba(0,0,0,0.45)',
              whiteSpace: 'nowrap',
            }}
          >
            {/* Alignment buttons */}
            {IMG_ALIGNMENTS.map(a => (
              <button
                key={a.id}
                onClick={() => updateAttributes({ style: a.style })}
                title={a.label}
                style={{
                  background: activeAlign === a.id ? '#4f46e5' : 'transparent',
                  color: activeAlign === a.id ? 'white' : '#94a3b8',
                  border: 'none',
                  borderRadius: 6,
                  padding: '3px 7px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  transition: 'background 0.15s',
                }}
              >
                {a.icon}
              </button>
            ))}

            <div style={{ width: 1, height: 18, background: '#334155', margin: '0 3px' }} />

            {/* Size presets */}
            {IMG_SIZES.map(sz => (
              <button
                key={sz.label}
                onClick={() => updateAttributes({ style: changeMaxWidth(style, sz.pct) })}
                title={`Resize to ${sz.pct}`}
                style={{
                  background: 'transparent',
                  color: '#94a3b8',
                  border: 'none',
                  borderRadius: 5,
                  padding: '2px 6px',
                  cursor: 'pointer',
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.02em',
                }}
              >
                {sz.label}
              </button>
            ))}
          </div>
        )}

        {/* The actual image */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src={src}
          alt={alt ?? ''}
          draggable={false}
        />
      </div>
    </NodeViewWrapper>
  );
}

/* ─────────────────────────────────────────────────────────────
   SHARED TOOLBAR BUTTON
───────────────────────────────────────────────────────────── */
interface MomEditorProps {
  content: string;
  onContentChange: (html: string) => void;
  className?: string;
}

const ToolbarBtn = ({
  onClick, active, children, title, disabled,
}: { onClick: () => void; active?: boolean; children: React.ReactNode; title: string; disabled?: boolean }) => (
  <button
    onClick={onClick}
    title={title}
    disabled={disabled}
    className="h-8 w-8 rounded-md flex items-center justify-center transition-all disabled:opacity-30 shrink-0"
    style={active
      ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
      : { color: 'var(--text-tertiary)' }}
    onMouseEnter={(e) => { if (!active && !disabled) (e.currentTarget.style.background = 'var(--bg-muted)'); }}
    onMouseLeave={(e) => { if (!active && !disabled) (e.currentTarget.style.background = 'transparent'); }}
  >
    {children}
  </button>
);

const Divider = () => <div className="w-px h-5 mx-1 shrink-0" style={{ background: 'var(--border-default)' }} />;

/* ─────────────────────────────────────────────────────────────
   MAIN EDITOR COMPONENT
───────────────────────────────────────────────────────────── */
export function MomEditor({ content, onContentChange, className }: MomEditorProps) {
  const isUpdatingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const colorInputRef = useRef<HTMLInputElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const [headingOpen, setHeadingOpen]   = useState(false);
  const [fontOpen, setFontOpen]         = useState(false);
  const [fontSizeOpen, setFontSizeOpen] = useState(false);
  const [colorOpen, setColorOpen]       = useState(false);
  const [bulletOpen, setBulletOpen]     = useState(false);
  const [numberOpen, setNumberOpen]     = useState(false);
  const [activeColor, setActiveColor]   = useState('#000000');

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        bulletList: false,
        orderedList: false,
      }),
      CustomBulletList,
      CustomOrderedList,
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
      TextStyle,
      FontFamily,
      FontSize,
      Color,
      CustomImage.configure({ inline: false, allowBase64: true }),
    ],
    content,
    immediatelyRender: false,
    onUpdate: ({ editor }) => {
      isUpdatingRef.current = true;
      onContentChange(editor.getHTML());
    },
    editorProps: {
      attributes: { class: 'focus:outline-none' },
    },
  });

  useEffect(() => {
    if (editor && content !== editor.getHTML() && !isUpdatingRef.current) {
      editor.commands.setContent(content);
    }
    isUpdatingRef.current = false;
  }, [content, editor]);

  /* Close all dropdowns when clicking outside */
  useEffect(() => {
    const close = (e: MouseEvent) => { 
      if (toolbarRef.current?.contains(e.target as Node)) return;
      setHeadingOpen(false); setFontOpen(false); setFontSizeOpen(false); setColorOpen(false); setBulletOpen(false); setNumberOpen(false); 
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  /* ── Image insertion via file upload ── */
  const insertImage = useCallback((file: File) => {
    if (!editor || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const src = e.target?.result as string;
      editor.chain().focus().setImage({ src }).run();
    };
    reader.readAsDataURL(file);
  }, [editor]);

  /* ── Paste images into the editor ── */
  useEffect(() => {
    if (!editor) return;
    const handle = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const img = items.find(i => i.type.startsWith('image/'));
      if (!img) return;
      e.preventDefault();
      const blob = img.getAsFile();
      if (blob) insertImage(blob);
    };
    const el = editor.view.dom;
    el.addEventListener('paste', handle);
    return () => el.removeEventListener('paste', handle);
  }, [editor, insertImage]);

  /* ── Drag-and-drop images from desktop ── */
  useEffect(() => {
    if (!editor) return;
    const el = editor.view.dom as HTMLElement;
    const onDrop = (e: DragEvent) => {
      const files = Array.from(e.dataTransfer?.files ?? []).filter(f => f.type.startsWith('image/'));
      if (files.length === 0) return;
      e.preventDefault();
      files.forEach(insertImage);
    };
    const onDragover = (e: DragEvent) => { e.preventDefault(); };
    el.addEventListener('drop', onDrop);
    el.addEventListener('dragover', onDragover);
    return () => { el.removeEventListener('drop', onDrop); el.removeEventListener('dragover', onDragover); };
  }, [editor, insertImage]);

  if (!editor) return null;

  /* ── Derived state ── */
  const currentHeading =
    editor.isActive('heading', { level: 1 }) ? 'H1' :
    editor.isActive('heading', { level: 2 }) ? 'H2' :
    editor.isActive('heading', { level: 3 }) ? 'H3' : 'Body';

  const currentFont = FONTS.find(f => editor.isActive('textStyle', { fontFamily: f.value }))?.label ?? 'Default';

  /* Read active font size from the current selection marks */
  const currentFontSize: string | null = (() => {
    const { from, to } = editor.state.selection;
    let size: string | null = null;
    editor.state.doc.nodesBetween(from, to === from ? to + 1 : to, node => {
      if (size) return false;
      node.marks.forEach(m => {
        if (m.type.name === 'textStyle' && m.attrs.fontSize) size = m.attrs.fontSize;
      });
    });
    return size;
  })();

  const applyColor = (color: string) => {
    setActiveColor(color);
    editor.chain().focus().setMark('textStyle', { color }).run();
    setColorOpen(false);
  };

  /* ── List style helpers — deeply patch lists overlapping the selection ── */
  const applyBulletStyle = (style: string) => {
    let tr = editor.state.tr;
    let found = false;

    // Helper to find and patch bulletLists
    const patchLists = (targetTr: any) => {
      let patched = false;
      const { $from, $to } = editor.state.selection;
      
      // 1. Check if selection is inside a bullet list
      let isInsideList = false;
      for (let d = $from.depth; d > 0; d--) {
        if ($from.node(d).type.name === 'bulletList') {
          isInsideList = true;
          break;
        }
      }

      if (isInsideList) {
        // Find the parent bullet list and update its style
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name === 'bulletList') {
            targetTr.setNodeMarkup($from.before(d), undefined, { ...$from.node(d).attrs, listStyleType: style });
            patched = true;
            break;
          }
        }
      } else {
        // Find any bullet lists that overlap with the selection
        editor.state.doc.nodesBetween(editor.state.selection.from, editor.state.selection.to, (node, pos) => {
          if (node.type.name === 'bulletList') {
            targetTr.setNodeMarkup(pos, undefined, { ...node.attrs, listStyleType: style });
            patched = true;
          }
        });
      }
      
      return patched;
    };

    found = patchLists(tr);

    if (found) {
      editor.view.dispatch(tr);
      editor.commands.focus();
    } else {
      // Toggle first, then patch the newly created lists
      editor.commands.toggleBulletList();
      setTimeout(() => {
        let newTr = editor.state.tr;
        patchLists(newTr);
        if (newTr.docChanged) {
          editor.view.dispatch(newTr);
        }
        editor.commands.focus();
      }, 10);
    }
    setBulletOpen(false);
  };

  const applyNumberStyle = (style: string) => {
    let tr = editor.state.tr;
    let found = false;

    const patchLists = (targetTr: any) => {
      let patched = false;
      const { $from, $to } = editor.state.selection;
      
      // 1. Check if selection is inside an ordered list
      let isInsideList = false;
      for (let d = $from.depth; d > 0; d--) {
        if ($from.node(d).type.name === 'orderedList') {
          isInsideList = true;
          break;
        }
      }

      if (isInsideList) {
        // Find the parent ordered list and update its style
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name === 'orderedList') {
            targetTr.setNodeMarkup($from.before(d), undefined, { ...$from.node(d).attrs, listStyleType: style });
            patched = true;
            break;
          }
        }
      } else {
        // Find any ordered lists that overlap with the selection
        editor.state.doc.nodesBetween(editor.state.selection.from, editor.state.selection.to, (node, pos) => {
          if (node.type.name === 'orderedList') {
            targetTr.setNodeMarkup(pos, undefined, { ...node.attrs, listStyleType: style });
            patched = true;
          }
        });
      }
      
      return patched;
    };

    found = patchLists(tr);

    if (found) {
      editor.view.dispatch(tr);
      editor.commands.focus();
    } else {
      editor.commands.toggleOrderedList();
      setTimeout(() => {
        let newTr = editor.state.tr;
        patchLists(newTr);
        if (newTr.docChanged) {
          editor.view.dispatch(newTr);
        }
        editor.commands.focus();
      }, 10);
    }
    setNumberOpen(false);
  };

  return (
    <div className={`w-full flex flex-col overflow-hidden ${className}`}>
      {/* ── TOOLBAR ── */}
      <div
        ref={toolbarRef}
        className="flex items-center gap-0.5 px-2 h-auto min-h-[52px] border-b shrink-0 flex-wrap py-1.5"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
        onMouseDown={(e) => e.preventDefault()} // Prevent editor losing focus
      >
        {/* ── Undo / Redo ── */}
        <ToolbarBtn title="Undo (⌘Z)" onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()}>
          <Undo2 size={15} />
        </ToolbarBtn>
        <ToolbarBtn title="Redo (⌘⇧Z)" onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()}>
          <Redo2 size={15} />
        </ToolbarBtn>

        <Divider />

        {/* ── Heading dropdown ── */}
        <div className="relative">
          <button
            onClick={() => { setHeadingOpen(v => !v); setFontOpen(false); setFontSizeOpen(false); setColorOpen(false); }}
            className="h-8 px-2.5 rounded-md flex items-center gap-1 text-xs font-semibold transition-all shrink-0"
            style={{ color: 'var(--text-secondary)', minWidth: 60 }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-muted)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          >
            <Type size={13} /> {currentHeading} <ChevronDown size={11} />
          </button>
          {headingOpen && (
            <div className="surface-elevated absolute top-10 left-0 w-36 rounded-lg p-1 z-30 animate-fade-in"
              style={{ boxShadow: 'var(--shadow-lg)' }}>
              {[
                { lbl: 'Body',      icon: <Pilcrow size={13} />,   fn: () => editor.chain().focus().setParagraph().run() },
                { lbl: 'Heading 1', icon: <Heading1 size={13} />,  fn: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
                { lbl: 'Heading 2', icon: <Heading2 size={13} />,  fn: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
                { lbl: 'Heading 3', icon: <Heading3 size={13} />,  fn: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
              ].map((o, i) => (
                <button key={i}
                  onClick={() => { o.fn(); setHeadingOpen(false); }}
                  className="btn-ghost w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs text-left">
                  <span style={{ color: 'var(--accent)' }}>{o.icon}</span> {o.lbl}
                </button>
              ))}
            </div>
          )}
        </div>

        <Divider />

        {/* ── Font family dropdown ── */}
        <div className="relative">
          <button
            onClick={() => { setFontOpen(v => !v); setHeadingOpen(false); setFontSizeOpen(false); setColorOpen(false); }}
            className="h-8 px-2.5 rounded-md flex items-center gap-1 text-xs font-semibold transition-all shrink-0"
            style={{ color: 'var(--text-secondary)', minWidth: 96 }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-muted)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            title="Font family"
          >
            <ALargeSmall size={13} />
            <span className="truncate max-w-[72px]">{currentFont}</span>
            <ChevronDown size={11} />
          </button>
          {fontOpen && (
            <div className="surface-elevated absolute top-10 left-0 w-52 rounded-lg p-1 z-30 animate-fade-in"
              style={{ boxShadow: 'var(--shadow-lg)' }}>
              {FONTS.map((f) => (
                <button key={f.value}
                  onClick={() => {
                    if (f.value) editor.chain().focus().setFontFamily(f.value).run();
                    else editor.chain().focus().unsetFontFamily().run();
                    setFontOpen(false);
                  }}
                  className="btn-ghost w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm text-left"
                  style={{ fontFamily: f.value || 'inherit', color: 'var(--text-primary)' }}
                >
                  {f.label}
                  {currentFont === f.label && <span className="ml-auto text-xs" style={{ color: 'var(--accent)' }}>✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── Font size dropdown ── */}
        <div className="relative">
          <button
            onClick={() => { setFontSizeOpen(v => !v); setFontOpen(false); setHeadingOpen(false); setColorOpen(false); }}
            className="h-8 px-2 rounded-md flex items-center gap-1 text-xs font-semibold transition-all shrink-0"
            style={{ color: 'var(--text-secondary)', minWidth: 52 }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-muted)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            title="Font size"
          >
            <span className="font-mono text-[11px]">{currentFontSize ? String(currentFontSize).replace('px','') : '—'}
            </span>
            <ChevronDown size={10} />
          </button>
          {fontSizeOpen && (
            <div className="surface-elevated absolute top-10 left-0 rounded-lg z-30 animate-fade-in"
              style={{ boxShadow: 'var(--shadow-lg)', width: 72 }}>
              <div className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-1.5" style={{ color: 'var(--text-muted)' }}>Size</div>
              <div className="overflow-y-auto" style={{ maxHeight: 240 }}>
                {FONT_SIZES.map(sz => (
                  <button key={sz}
                    onClick={() => { editor.chain().focus().setFontSize(`${sz}px`).run(); setFontSizeOpen(false); }}
                    className="btn-ghost w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs"
                  >
                    <span className="font-mono">{sz}</span>
                    {currentFontSize === `${sz}px` && <span style={{ color: 'var(--accent)' }}>✓</span>}
                  </button>
                ))}
              </div>
              <div className="border-t px-2 py-1.5" style={{ borderColor: 'var(--border-default)' }}>
                <button
                  onClick={() => { editor.chain().focus().unsetFontSize().run(); setFontSizeOpen(false); }}
                  className="btn-ghost w-full text-xs px-1 py-1 rounded text-center"
                >Reset</button>
              </div>
            </div>
          )}
        </div>

        <Divider />

        {/* ── Text formatting ── */}
        <ToolbarBtn title="Bold (⌘B)" onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')}>
          <Bold size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Italic (⌘I)" onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')}>
          <Italic size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Strikethrough" onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')}>
          <Strikethrough size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Inline code" onClick={() => editor.chain().focus().toggleCode().run()} active={editor.isActive('code')}>
          <Code size={14} />
        </ToolbarBtn>

        <Divider />

        {/* ── Font color picker ── */}
        <div className="relative">
          <button
            onClick={() => { setColorOpen(v => !v); setHeadingOpen(false); setFontOpen(false); }}
            title="Font color"
            className="h-8 px-2 rounded-md flex flex-col items-center justify-center gap-0.5 transition-all shrink-0"
            style={{ color: 'var(--text-tertiary)' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-muted)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          >
            <Palette size={14} />
            {/* Color swatch showing the active color */}
            <div style={{ width: 14, height: 3, borderRadius: 2, background: activeColor }} />
          </button>

          {colorOpen && (
            <div
              className="surface-elevated absolute top-10 left-0 rounded-xl p-3 z-30 animate-fade-in"
              style={{ boxShadow: 'var(--shadow-xl)', minWidth: 220 }}
            >
              <div className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--text-tertiary)' }}>
                Font Colour
              </div>

              {/* Color grid */}
              {COLOR_PALETTE.map((row, ri) => (
                <div key={ri} className="flex gap-1 mb-1">
                  {row.map(c => (
                    <button
                      key={c}
                      onClick={() => applyColor(c)}
                      title={c}
                      style={{
                        width: 18, height: 18, borderRadius: 3,
                        background: c,
                        border: activeColor === c ? '2px solid #4f46e5' : '1px solid rgba(0,0,0,0.12)',
                        cursor: 'pointer',
                        padding: 0,
                        flexShrink: 0,
                      }}
                    />
                  ))}
                </div>
              ))}

              {/* Custom color row */}
              <div className="flex items-center gap-2 mt-2 pt-2 border-t" style={{ borderColor: 'var(--border-default)' }}>
                <input
                  ref={colorInputRef}
                  type="color"
                  value={activeColor}
                  onChange={e => applyColor(e.target.value)}
                  style={{ width: 28, height: 28, borderRadius: 6, border: 'none', cursor: 'pointer', padding: 0, background: 'none' }}
                  title="Custom colour"
                />
                <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Custom colour</span>
                <button
                  onClick={() => { editor.chain().focus().unsetColor().run(); setColorOpen(false); }}
                  className="ml-auto text-xs btn-ghost px-2 py-1 rounded"
                >
                  Reset
                </button>
              </div>
            </div>
          )}
        </div>

        <Divider />

        {/* ── Bullet list with style dropdown ── */}
        <div className="relative flex items-center">
          <ToolbarBtn title="Bullet list" onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')}>
            <List size={14} />
          </ToolbarBtn>
          <button
            onClick={() => { setBulletOpen(v => !v); setNumberOpen(false); setHeadingOpen(false); setFontOpen(false); setColorOpen(false); }}
            className="h-8 w-4 flex items-center justify-center transition-all shrink-0 rounded-r-md -ml-1"
            style={{ color: 'var(--text-tertiary)' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-muted)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            title="Bullet style"
          >
            <ChevronDown size={9} />
          </button>
          {bulletOpen && (
            <div className="surface-elevated absolute top-10 left-0 w-44 rounded-lg p-1 z-30 animate-fade-in"
              style={{ boxShadow: 'var(--shadow-lg)' }}>
              <div className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-1.5" style={{ color: 'var(--text-muted)' }}>
                Bullet Style
              </div>
              {BULLET_STYLES.map(s => (
                <button key={s.value}
                  onClick={() => applyBulletStyle(s.value)}
                  className="btn-ghost w-full flex items-center gap-3 px-2.5 py-1.5 rounded-md text-xs text-left">
                  <span style={{ fontSize: 16, lineHeight: 1, width: 20, textAlign: 'center', color: 'var(--accent)' }}>{s.icon}</span>
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── Numbered list with style dropdown ── */}
        <div className="relative flex items-center">
          <ToolbarBtn title="Numbered list" onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')}>
            <ListOrdered size={14} />
          </ToolbarBtn>
          <button
            onClick={() => { setNumberOpen(v => !v); setBulletOpen(false); setHeadingOpen(false); setFontOpen(false); setColorOpen(false); }}
            className="h-8 w-4 flex items-center justify-center transition-all shrink-0 rounded-r-md -ml-1"
            style={{ color: 'var(--text-tertiary)' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-muted)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            title="Number style"
          >
            <ChevronDown size={9} />
          </button>
          {numberOpen && (
            <div className="surface-elevated absolute top-10 left-0 w-52 rounded-lg p-1 z-30 animate-fade-in"
              style={{ boxShadow: 'var(--shadow-lg)' }}>
              <div className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-1.5" style={{ color: 'var(--text-muted)' }}>
                Number Style
              </div>
              {NUMBER_STYLES.map(s => (
                <button key={s.value}
                  onClick={() => applyNumberStyle(s.value)}
                  className="btn-ghost w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-xs text-left">
                  <span className="font-mono text-[11px] w-14 shrink-0" style={{ color: 'var(--accent)' }}>{s.example}</span>
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── Blockquote ── */}
        <ToolbarBtn title="Blockquote" onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive('blockquote')}>
          <Quote size={14} />
        </ToolbarBtn>

        <Divider />

        {/* ── Insert image ── */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={e => {
            const file = e.target.files?.[0];
            if (file) insertImage(file);
            e.target.value = '';
          }}
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          title="Insert image (or drag & drop / paste an image into the document)"
          className="h-8 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-semibold transition-all shrink-0"
          style={{ color: 'var(--accent)', background: 'var(--accent-soft)' }}
          onMouseEnter={e => (e.currentTarget.style.opacity = '0.85')}
          onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
        >
          <ImagePlus size={14} /> Image
        </button>

        <Divider />

        {/* ── Horizontal rule ── */}
        <ToolbarBtn title="Divider line" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
          <Minus size={14} />
        </ToolbarBtn>

        <div className="flex-1" />
        <div className="text-[10px] font-semibold uppercase tracking-widest px-2 shrink-0" style={{ color: 'var(--text-muted)' }}>
          Rich Text Editor
        </div>
      </div>

      {/* ── EDITOR BODY ── */}
      <div className="flex-1 overflow-y-auto custom-scrollbar" style={{ background: 'var(--bg-canvas)' }}>
        <div className="mx-auto my-8 surface-elevated rounded-xl" style={{ maxWidth: 900, boxShadow: 'var(--shadow-md)' }}>
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
