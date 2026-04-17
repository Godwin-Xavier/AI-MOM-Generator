"use client";

import { useState, useEffect, useRef, useCallback } from 'react';
import { MomEditor } from '@/components/MomEditor';
import { exportToDocx, exportToPdf, exportToHtml, exportToMarkdown } from '@/lib/exportUtils';
import {
  FileDown, FileText, Send, Sparkles, Settings, X, Key,
  CheckCircle2, AlertCircle, MessageSquareText, ClipboardPaste,
  Zap, Sun, Moon, Users, Calendar, Clock, Copy, Printer,
  FileSearch, Wand2, Languages, ListChecks, FileCode2,
  PanelLeftClose, PanelLeftOpen, History, LayoutTemplate,
  ChevronDown, Save, Search, Command, Hash, Plus,
  CheckCircle, Circle, Loader2, Download, Trash2, Upload, ImagePlus, Mail
} from 'lucide-react';

/* ═══════════════════════════════════════════════════════════════
   TYPES
   ═══════════════════════════════════════════════════════════════ */
type Template = {
  id: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  prompt: string;
};

type SavedDoc = {
  id: string;
  title: string;
  content: string;
  transcript: string;
  metadata: DocMetadata;
  updatedAt: number;
};

type DocMetadata = {
  title: string;
  date: string;
  attendees: string;
  location: string;
};

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

type ChatMessage = {
  role: string;
  content: string;
  imageBase64?: string;
  imageMimeType?: string;
};

/* ═══════════════════════════════════════════════════════════════
   TEMPLATES
   ═══════════════════════════════════════════════════════════════ */
const TEMPLATES: Template[] = [
  {
    id: 'standard',
    name: 'Standard Minutes',
    description: 'Classic meeting minutes structure',
    icon: <FileText size={14} />,
    prompt: 'Use sections: Meeting Title & Date, Attendees, Agenda, Discussion Summary, Key Decisions, Action Items (with owners & due dates), Next Steps.',
  },
  {
    id: 'executive',
    name: 'Executive Briefing',
    description: 'Concise, leadership-focused',
    icon: <Zap size={14} />,
    prompt: 'Use an executive tone. Sections: Headline Outcome, Strategic Decisions, Risks & Blockers, Financial Implications, Action Items. Keep prose brisk and KPI-driven.',
  },
  {
    id: 'standup',
    name: 'Daily Standup',
    description: 'Yesterday / Today / Blockers',
    icon: <ListChecks size={14} />,
    prompt: 'Structure by person. For each: Yesterday, Today, Blockers. End with "Team Action Items" and "Dependencies".',
  },
  {
    id: 'retrospective',
    name: 'Retrospective',
    description: 'What went well / improve',
    icon: <History size={14} />,
    prompt: 'Sections: Went Well, Didn\'t Go Well, Learnings, Experiments to Try, Action Items. Use bullet points.',
  },
  {
    id: 'oneonone',
    name: '1:1 Notes',
    description: 'Manager / report sync',
    icon: <Users size={14} />,
    prompt: 'Sections: Wins, Challenges, Feedback (both directions), Career Growth, Follow-ups. Warm, supportive tone.',
  },
  {
    id: 'client',
    name: 'Client Meeting',
    description: 'External, formal',
    icon: <FileSearch size={14} />,
    prompt: 'Formal client-facing tone. Sections: Attendees (separate client & internal), Objectives, Discussion Highlights, Agreed Deliverables (with dates), Open Questions, Next Meeting.',
  },
];

const QUICK_ACTIONS = [
  { label: 'Tighten prose', icon: <Wand2 size={13} />, prompt: 'Tighten the prose. Cut filler, make sentences direct and scannable. Preserve all facts.' },
  { label: 'Extract action items', icon: <ListChecks size={13} />, prompt: 'Extract every action item into a dedicated "Action Items" section at the end. Columns: Owner | Task | Due. If owner or due date is missing, write "TBD".' },
  { label: 'Add risks section', icon: <AlertCircle size={13} />, prompt: 'Add a "Risks & Blockers" section listing any issues, risks, or blockers mentioned. Use bullets.' },
  { label: 'Formal tone', icon: <FileCode2 size={13} />, prompt: 'Rewrite in a more formal business tone suitable for executive circulation.' },
  { label: 'Summarize TL;DR', icon: <Zap size={13} />, prompt: 'Add a "TL;DR" section at the very top with a 3-bullet executive summary.' },
  { label: 'Translate: Spanish', icon: <Languages size={13} />, prompt: 'Translate the entire document into Spanish while preserving HTML structure.' },
];

/* ═══════════════════════════════════════════════════════════════
   SETTINGS MODAL
   ═══════════════════════════════════════════════════════════════ */
function SettingsModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [geminiKey, setGeminiKey] = useState('');
  const [openaiKey, setOpenaiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetch('/api/settings').then(r => r.json()).then(d => {
        setGeminiKey(d.GEMINI_API_KEY || '');
        setOpenaiKey(d.OPENAI_API_KEY || '');
      }).catch(() => {});
    }
  }, [isOpen]);

  const handleSave = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ GEMINI_API_KEY: geminiKey, OPENAI_API_KEY: openaiKey }),
      });
      const data = await res.json();
      if (data.success) setStatus({ type: 'success', message: 'API keys saved. Active immediately.' });
      else setStatus({ type: 'error', message: data.error || 'Failed to save.' });
    } catch {
      setStatus({ type: 'error', message: 'Network error.' });
    } finally { setSaving(false); }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="surface-elevated rounded-2xl w-full max-w-lg p-7 relative animate-slide-up"
        style={{ boxShadow: 'var(--shadow-xl)' }}
        onClick={e => e.stopPropagation()}
      >
        <button onClick={onClose} className="btn-ghost absolute top-4 right-4 p-1.5 rounded-lg">
          <X size={18} />
        </button>
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ background: 'var(--accent-soft)' }}>
            <Key size={20} style={{ color: 'var(--accent)' }} />
          </div>
          <div>
            <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>API Configuration</h2>
            <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Stored locally in .env.local · never sent anywhere else</p>
          </div>
        </div>

        <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-tertiary)' }}>
          Gemini API Key <span style={{ color: 'var(--danger)' }}>*</span>
        </label>
        <input type="password" value={geminiKey} onChange={e => setGeminiKey(e.target.value)} placeholder="AIzaSy..."
          className="input-base w-full p-3 rounded-lg mb-4 text-sm" />

        <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-tertiary)' }}>
          OpenAI API Key <span className="font-normal normal-case" style={{ color: 'var(--text-muted)' }}>(optional)</span>
        </label>
        <input type="password" value={openaiKey} onChange={e => setOpenaiKey(e.target.value)} placeholder="sk-..."
          className="input-base w-full p-3 rounded-lg mb-5 text-sm" />

        {status && (
          <div className={`flex items-center gap-2 text-sm mb-4 p-3 rounded-lg border`}
            style={{
              background: status.type === 'success' ? 'var(--success-soft)' : 'var(--danger-soft)',
              color: status.type === 'success' ? 'var(--success)' : 'var(--danger)',
              borderColor: status.type === 'success' ? 'var(--success-soft)' : 'var(--danger-soft)',
            }}>
            {status.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            {status.message}
          </div>
        )}

        <button onClick={handleSave} disabled={saving} className="btn-primary w-full py-3 rounded-lg">
          {saving ? 'Saving…' : 'Save Configuration'}
        </button>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   COMMAND PALETTE
   ═══════════════════════════════════════════════════════════════ */
function CommandPalette({
  isOpen, onClose, actions,
}: {
  isOpen: boolean;
  onClose: () => void;
  actions: { label: string; onSelect: () => void; icon?: React.ReactNode; hint?: string }[];
}) {
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!isOpen) {
      const t = setTimeout(() => setQ(''), 0);
      return () => clearTimeout(t);
    }
  }, [isOpen]);
  if (!isOpen) return null;
  const filtered = actions.filter(a => a.label.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 backdrop-blur-sm pt-[15vh] p-4" onClick={onClose}>
      <div className="surface-elevated rounded-xl w-full max-w-xl overflow-hidden animate-slide-up"
        style={{ boxShadow: 'var(--shadow-xl)' }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: 'var(--border-default)' }}>
          <Search size={16} style={{ color: 'var(--text-tertiary)' }} />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Type a command or search…"
            className="flex-1 bg-transparent outline-none text-sm" style={{ color: 'var(--text-primary)' }} />
          <span className="kbd">ESC</span>
        </div>
        <div className="max-h-[50vh] overflow-y-auto custom-scrollbar p-1.5">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm" style={{ color: 'var(--text-tertiary)' }}>No matches.</div>
          ) : filtered.map((a, i) => (
            <button key={i} onClick={() => { a.onSelect(); onClose(); }}
              className="btn-ghost w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left text-sm">
              <span style={{ color: 'var(--accent)' }}>{a.icon}</span>
              <span className="flex-1">{a.label}</span>
              {a.hint && <span className="kbd">{a.hint}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   MAIN PAGE
   ═══════════════════════════════════════════════════════════════ */
const DEFAULT_HTML = `<h1>Welcome to AntiGravity MOM</h1>
<p>Paste a transcript on the left and press <strong>Generate Minutes</strong>, or pick a template to begin. Use the AI assistant on the right to refine the document.</p>
<h2>Quick tips</h2>
<ul>
  <li>Press <strong>⌘K</strong> (or <strong>Ctrl+K</strong>) to open the command palette.</li>
  <li>Use <strong>Quick Actions</strong> below the chat for one-click rewrites.</li>
  <li>Your document autosaves locally — find it under <strong>Recent</strong>.</li>
</ul>`;

export default function Home() {
  /* ── State ── */
  const [transcript, setTranscript] = useState('');
  const [editorContent, setEditorContent] = useState(DEFAULT_HTML);
  const [chatMessage, setChatMessage] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isChatting, setIsChatting] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [pastedImage, setPastedImage] = useState<{ base64: string; mimeType: string } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState('standard');
  const [mainTab, setMainTab] = useState<'editor' | 'preview'>('editor');
  const [metadata, setMetadata] = useState<DocMetadata>({
    title: 'Untitled Meeting',
    date: new Date().toISOString().slice(0, 10),
    attendees: '',
    location: 'Virtual',
  });
  const [savedDocs, setSavedDocs] = useState<SavedDoc[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [toast, setToast] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const copyEmailRef = useRef<(() => void) | null>(null);

  /* ── Init theme & load recent docs ── */
  useEffect(() => {
    const t = (localStorage.getItem('ag-theme') as 'light' | 'dark') ||
      (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    setTheme(t);
    applyTheme(t);
    try {
      const raw = localStorage.getItem('ag-docs');
      if (raw) setSavedDocs(JSON.parse(raw));
    } catch {}
  }, []);

  const applyTheme = (t: 'light' | 'dark') => {
    if (t === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  };
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    localStorage.setItem('ag-theme', next);
  };

  /* ── Autosave ── */
  useEffect(() => {
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    setSaveStatus('saving');
    autosaveTimer.current = setTimeout(() => {
      try {
        localStorage.setItem('ag-current', JSON.stringify({ editorContent, transcript, metadata }));
        setSaveStatus('saved');
      } catch {
        setSaveStatus('error');
      }
    }, 800);
    return () => { if (autosaveTimer.current) clearTimeout(autosaveTimer.current); };
  }, [editorContent, transcript, metadata]);

  /* ── Restore last session once ── */
  useEffect(() => {
    try {
      const raw = localStorage.getItem('ag-current');
      if (raw) {
        const d = JSON.parse(raw);
        if (d.editorContent) setEditorContent(sanitizeHtml(d.editorContent));
        if (d.transcript) setTranscript(d.transcript);
        if (d.metadata) setMetadata(d.metadata);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Keyboard shortcuts ── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(p => !p);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveDoc();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        // copyAsRichHtml is stable — reads editorContent via ref below
        copyEmailRef.current?.();
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setExportOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Chat auto-scroll ── */
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory, isChatting]);

  /* ── Toast ── */
  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  /* ── Client-side HTML sanitiser (DOM-based — catches every Gemini pattern) ── */
  const sanitizeHtml = (html: string): string => {
    if (typeof document === 'undefined') return html;
    const div = document.createElement('div');
    div.innerHTML = html;

    // Pass 1: Unwrap any <li> that contains a heading anywhere inside it.
    // Iterate over a static array because we mutate the DOM mid-loop.
    Array.from(div.querySelectorAll('li')).forEach(li => {
      if (li.querySelector('h1, h2, h3, h4, h5, h6')) {
        const parent = li.parentNode;
        if (!parent) return;
        while (li.firstChild) parent.insertBefore(li.firstChild, li);
        parent.removeChild(li);
      }
    });

    // Pass 2: Remove <li> elements with no visible text content.
    Array.from(div.querySelectorAll('li')).forEach(li => {
      if (!(li.textContent ?? '').trim()) li.remove();
    });

    // Pass 3: Unwrap <ul>/<ol> that have no <li> children left
    // (zombie wrappers left behind by passes 1 & 2).
    Array.from(div.querySelectorAll('ul, ol')).forEach(list => {
      if (!list.querySelector('li')) {
        const parent = list.parentNode;
        if (!parent) return;
        while (list.firstChild) parent.insertBefore(list.firstChild, list);
        parent.removeChild(list);
      }
    });

    return div.innerHTML;
  };

  /* ── File upload ── */
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setTranscript(ev.target?.result as string);
      showToast(`Loaded: ${file.name}`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  /* ── Chat image paste ── */
  const handleChatPaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items);
    const imageItem = items.find(item => item.type.startsWith('image/'));
    if (!imageItem) return;
    e.preventDefault();
    const blob = imageItem.getAsFile();
    if (!blob) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setPastedImage({ base64: dataUrl.split(',')[1], mimeType: imageItem.type });
    };
    reader.readAsDataURL(blob);
  };

  /* ── Actions ── */
  const handleGenerate = async () => {
    if (!transcript.trim()) return;
    setIsGenerating(true);
    try {
      const template = TEMPLATES.find(t => t.id === activeTemplate);
      const res = await fetch('/api/generate-mom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript,
          templatePrompt: template?.prompt,
          metadata,
        }),
      });
      const data = await res.json();
      if (data.content) {
        setEditorContent(sanitizeHtml(data.content));
        showToast('Minutes generated');
      } else {
        showToast(data.error || 'Generation failed');
      }
    } catch {
      showToast('Network error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleChat = async (override?: string) => {
    const msg = override ?? chatMessage;
    if (!msg.trim() && !pastedImage) return;
    const image = override ? null : pastedImage;
    if (!override) {
      setChatMessage('');
      setPastedImage(null);
    }
    setChatHistory(p => [...p, {
      role: 'user',
      content: msg,
      imageBase64: image?.base64,
      imageMimeType: image?.mimeType,
    }]);
    setIsChatting(true);
    try {
      const res = await fetch('/api/chat-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: msg,
          currentMom: editorContent,
          imageBase64: image?.base64,
          imageMimeType: image?.mimeType,
        }),
      });
      const data = await res.json();
      if (data.content) {
        setEditorContent(sanitizeHtml(data.content));
        setChatHistory(p => [...p, { role: 'assistant', content: '✓ Document updated.' }]);
      } else {
        setChatHistory(p => [...p, { role: 'assistant', content: 'Error: ' + (data.error || 'Unknown') }]);
      }
    } catch {
      setChatHistory(p => [...p, { role: 'assistant', content: 'Connection error.' }]);
    } finally {
      setIsChatting(false);
    }
  };

  const handleSaveDoc = useCallback(() => {
    const id = Date.now().toString(36);
    const doc: SavedDoc = {
      id,
      title: metadata.title || 'Untitled',
      content: editorContent,
      transcript,
      metadata,
      updatedAt: Date.now(),
    };
    const updated = [doc, ...savedDocs].slice(0, 20);
    setSavedDocs(updated);
    localStorage.setItem('ag-docs', JSON.stringify(updated));
    showToast('Saved to Recent');
  }, [editorContent, transcript, metadata, savedDocs]);

  const handleLoadDoc = (d: SavedDoc) => {
    setEditorContent(d.content);
    setTranscript(d.transcript);
    setMetadata(d.metadata);
    showToast(`Loaded: ${d.title}`);
  };
  const handleDeleteDoc = (id: string) => {
    const updated = savedDocs.filter(d => d.id !== id);
    setSavedDocs(updated);
    localStorage.setItem('ag-docs', JSON.stringify(updated));
  };

  const handleCopy = async () => {
    try {
      const tmp = document.createElement('div');
      tmp.innerHTML = editorContent;
      await navigator.clipboard.writeText(tmp.innerText);
      showToast('Copied to clipboard');
    } catch { showToast('Copy failed'); }
  };

  /* ── Convert MOM HTML → email-safe inline-styled HTML ── */
  const convertToEmailHtml = (html: string): string => {
    const wrap = document.createElement('div');
    wrap.innerHTML = html;

    const s = (el: Element, css: string) => { (el as HTMLElement).style.cssText = css; };

    const walk = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      switch (tag) {
        case 'h1':
          s(el, 'font-family:Arial,Calibri,sans-serif;font-size:22px;font-weight:800;color:#0f172a;margin:0 0 14px 0;padding-bottom:8px;border-bottom:2px solid #4f46e5;line-height:1.3;');
          break;
        case 'h2':
          s(el, 'font-family:Arial,Calibri,sans-serif;font-size:17px;font-weight:700;color:#4f46e5;margin:20px 0 10px 0;line-height:1.3;');
          break;
        case 'h3':
          s(el, 'font-family:Arial,Calibri,sans-serif;font-size:14px;font-weight:600;color:#1e293b;margin:14px 0 6px 0;');
          break;
        case 'p':
          s(el, 'font-family:Arial,Calibri,sans-serif;font-size:13px;color:#334155;margin:0 0 9px 0;line-height:1.65;');
          break;
        case 'table':
          s(el, 'border-collapse:collapse;width:100%;margin:14px 0;font-family:Arial,Calibri,sans-serif;font-size:12px;');
          break;
        case 'th':
          s(el, 'border:1px solid #d4d9e4;padding:8px 12px;background-color:#f1f3f9;font-weight:700;color:#4f46e5;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;');
          break;
        /* 'td' is handled below with badge-aware logic */
        case 'tbody': {
          // Apply zebra-stripe inline so it survives email clients
          Array.from(el.querySelectorAll(':scope > tr')).forEach((tr, i) => {
            (tr as HTMLElement).style.backgroundColor = i % 2 === 1 ? '#f8fafc' : '';
          });
          break;
        }
        case 'ul':
          s(el, 'padding-left:22px;margin:6px 0 10px 0;font-family:Arial,Calibri,sans-serif;');
          break;
        case 'ol':
          s(el, 'padding-left:22px;margin:6px 0 10px 0;font-family:Arial,Calibri,sans-serif;');
          break;
        case 'li':
          s(el, 'font-family:Arial,Calibri,sans-serif;font-size:13px;color:#334155;margin:3px 0;line-height:1.55;');
          break;
        case 'strong': case 'b':
          s(el, 'font-weight:700;color:#0f172a;');
          break;
        case 'em': case 'i':
          s(el, 'font-style:italic;color:#8b5cf6;');
          break;
        case 'blockquote':
          s(el, 'border-left:3px solid #4f46e5;padding:8px 16px;margin:12px 0;color:#64748b;font-style:italic;background-color:#f8f9fe;');
          break;
        case 'hr':
          s(el, 'border:none;border-top:1px solid #e4e7ef;margin:22px 0;');
          break;
        case 'code':
          s(el, 'font-family:monospace;background-color:#f1f3f9;color:#4f46e5;padding:2px 5px;border-radius:3px;font-size:12px;');
          break;
        case 'a':
          s(el, 'color:#4f46e5;text-decoration:underline;');
          break;
        case 'span': {
          // Badge spans already carry inline styles from the AI output.
          // Preserve them and ensure display:inline-block is set for email clients.
          const existing = (el as HTMLElement).style.cssText;
          if (existing && existing.includes('border-radius')) {
            // It's a badge pill — ensure display:inline-block is set (some clients strip it)
            (el as HTMLElement).style.display = 'inline-block';
            (el as HTMLElement).style.fontFamily = 'Arial,Calibri,sans-serif';
          }
          break;
        }
        case 'td': {
          // If the <td> contains a badge span, centre-align it
          const badge = el.querySelector('span[style*="border-radius"]');
          s(el, `border:1px solid #d4d9e4;padding:8px 12px;color:#334155;font-size:12px;vertical-align:middle;line-height:1.5;${badge ? 'text-align:center;' : ''}`);
          break;
        }
      }
      Array.from(el.children).forEach(walk);
    };

    Array.from(wrap.children).forEach(walk);

    return `<div style="font-family:Arial,Calibri,sans-serif;max-width:760px;color:#0f172a;line-height:1.6;font-size:13px;padding:0;">${wrap.innerHTML}</div>`;
  };

  /* ── Copy as rich HTML for Gmail / Outlook ── */
  const copyAsRichHtml = async () => {
    try {
      const emailHtml = convertToEmailHtml(editorContent);
      const plainText = (() => { const d = document.createElement('div'); d.innerHTML = editorContent; return d.innerText; })();

      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([emailHtml], { type: 'text/html' }),
          'text/plain': new Blob([plainText], { type: 'text/plain' }),
        }),
      ]);
      showToast('✓ Copied — paste directly into Gmail or Outlook');
    } catch {
      // Fallback for restricted browser contexts
      try {
        const d = document.createElement('div');
        d.innerHTML = editorContent;
        await navigator.clipboard.writeText(d.innerText);
        showToast('Copied as plain text (browser blocked rich copy)');
      } catch {
        showToast('Copy failed');
      }
    }
  };
  // Keep ref current so ⌘E handler always uses the latest closure
  useEffect(() => { copyEmailRef.current = copyAsRichHtml; });

  const handlePrint = () => {
    const win = window.open('', '_blank', 'width=900,height=1200');
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>${metadata.title}</title>
<style>body{font-family:-apple-system,Inter,sans-serif;max-width:780px;margin:40px auto;padding:0 40px;color:#111;line-height:1.7}
h1{border-bottom:1px solid #ccc;padding-bottom:8px}h2{margin-top:28px}ul{padding-left:22px}
blockquote{border-left:3px solid #4f46e5;padding-left:14px;color:#555;font-style:italic}
.meta{color:#555;font-size:13px;margin-bottom:24px}
</style></head><body>
<div class="meta"><strong>${metadata.title}</strong> · ${metadata.date} · ${metadata.location}${metadata.attendees ? ' · ' + metadata.attendees : ''}</div>
${editorContent}</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  /* ── Derived: word count + reading time ── */
  const [wordCount, setWordCount] = useState(0);
  const [readMin, setReadMin] = useState(1);
  const [actionItems, setActionItems] = useState<string[]>([]);

  useEffect(() => {
    const pt = (() => {
      const d = document.createElement('div'); d.innerHTML = editorContent; return d.innerText || '';
    })();
    const wc = pt.trim() ? pt.trim().split(/\s+/).length : 0;
    setWordCount(wc);
    setReadMin(Math.max(1, Math.round(wc / 220)));
    const matches = pt.match(/(?:action\s*item[s]?:?|todo:?|TBD)[^\n]*/gi) || [];
    setActionItems(matches.slice(0, 6));
  }, [editorContent]);

  /* ── Command palette actions ── */
  const paletteActions = [
    { label: 'Generate Minutes', icon: <Sparkles size={14} />, onSelect: handleGenerate, hint: '↵' },
    { label: 'Save to Recent', icon: <Save size={14} />, onSelect: handleSaveDoc, hint: '⌘S' },
    { label: 'Copy for Email (Gmail / Outlook)', icon: <Mail size={14} />, onSelect: copyAsRichHtml, hint: '⌘E' },
    { label: 'Copy document as plain text', icon: <Copy size={14} />, onSelect: handleCopy },
    { label: 'Print / Preview', icon: <Printer size={14} />, onSelect: handlePrint },
    { label: 'Export as DOCX', icon: <FileText size={14} />, onSelect: () => exportToDocx(editorContent, `${metadata.title || 'mom'}.docx`) },
    { label: 'Export as PDF', icon: <FileDown size={14} />, onSelect: () => exportToPdf(editorContent, metadata, `${metadata.title || 'mom'}.pdf`) },
    { label: 'Export as Markdown', icon: <FileCode2 size={14} />, onSelect: () => exportToMarkdown(editorContent, `${metadata.title || 'mom'}.md`) },
    { label: 'Export as HTML', icon: <FileCode2 size={14} />, onSelect: () => exportToHtml(editorContent, metadata, `${metadata.title || 'mom'}.html`) },
    { label: theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode', icon: theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />, onSelect: toggleTheme },
    { label: 'Open Settings', icon: <Settings size={14} />, onSelect: () => setSettingsOpen(true) },
    ...QUICK_ACTIONS.map(q => ({ label: `AI: ${q.label}`, icon: q.icon, onSelect: () => handleChat(q.prompt) })),
  ];

  /* ─────────────────────────── RENDER ─────────────────────────── */
  return (
    <div className="h-screen flex flex-col overflow-hidden" style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <CommandPalette isOpen={paletteOpen} onClose={() => setPaletteOpen(false)} actions={paletteActions} />

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 animate-slide-up">
          <div className="surface-elevated px-4 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2"
            style={{ boxShadow: 'var(--shadow-lg)' }}>
            <CheckCircle2 size={15} style={{ color: 'var(--success)' }} />
            {toast}
          </div>
        </div>
      )}

      {/* ═══ TOP BAR ═══ */}
      <header className="flex items-center h-14 px-4 border-b shrink-0 z-30"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
        <div className="flex items-center gap-3 pr-4 border-r" style={{ borderColor: 'var(--border-default)' }}>
          <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 4px 12px rgba(99, 102, 241, 0.3)' }}>
            <Zap size={17} className="text-white" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>AntiGravity MOM</div>
            <div className="text-[10px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-tertiary)' }}>Enterprise · v2.0</div>
          </div>
        </div>

        {/* Breadcrumb / Title */}
        <div className="flex items-center gap-2 px-4 text-sm min-w-0 flex-1">
          <span style={{ color: 'var(--text-tertiary)' }}>Workspace</span>
          <span style={{ color: 'var(--text-muted)' }}>/</span>
          <input
            value={metadata.title}
            onChange={e => setMetadata({ ...metadata, title: e.target.value })}
            className="bg-transparent outline-none font-semibold truncate max-w-[320px] focus:ring-0 rounded px-1"
            style={{ color: 'var(--text-primary)' }}
          />
          <span className={`chip ${saveStatus === 'saved' ? 'chip-success' : ''}`}>
            {saveStatus === 'saving' && <Loader2 size={10} className="animate-spin" />}
            {saveStatus === 'saved' && <CheckCircle size={10} />}
            {saveStatus === 'error' && <AlertCircle size={10} />}
            {saveStatus === 'saving' ? 'Saving' : saveStatus === 'saved' ? 'Saved' : 'Autosave'}
          </span>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1.5">
          <button onClick={() => setPaletteOpen(true)}
            className="btn-secondary hidden md:flex items-center gap-2 px-3 h-9 rounded-lg text-xs">
            <Search size={13} />
            <span style={{ color: 'var(--text-tertiary)' }}>Search or run command</span>
            <span className="kbd ml-4">⌘K</span>
          </button>

          <div className="h-6 w-px mx-1" style={{ background: 'var(--border-default)' }} />

          <button onClick={handleSaveDoc} title="Save (⌘S)" className="btn-ghost h-9 w-9 rounded-lg flex items-center justify-center">
            <Save size={15} />
          </button>
          <button onClick={handleCopy} title="Copy text" className="btn-ghost h-9 w-9 rounded-lg flex items-center justify-center">
            <Copy size={15} />
          </button>
          <button onClick={handlePrint} title="Print" className="btn-ghost h-9 w-9 rounded-lg flex items-center justify-center">
            <Printer size={15} />
          </button>

          {/* Copy for Email — dedicated button */}
          <button
            onClick={copyAsRichHtml}
            title="Copy for Email — paste directly into Gmail or Outlook (⌘E)"
            className="btn-secondary flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-medium"
            style={{ color: 'var(--accent)', borderColor: 'var(--accent-soft-strong)', background: 'var(--accent-soft)' }}
          >
            <Mail size={14} /> Copy for Email
          </button>

          {/* Export dropdown */}
          <div className="relative">
            <button onClick={() => setExportOpen(v => !v)}
              className="btn-secondary flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-medium">
              <Download size={14} /> Export <ChevronDown size={13} />
            </button>
            {exportOpen && (
              <div className="surface-elevated absolute right-0 top-11 w-60 rounded-lg p-1 animate-fade-in z-40"
                style={{ boxShadow: 'var(--shadow-lg)' }}>
                {/* Email copy — top of dropdown too */}
                <button onClick={() => { copyAsRichHtml(); setExportOpen(false); }}
                  className="btn-ghost w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm text-left border-b mb-1"
                  style={{ borderColor: 'var(--border-default)' }}>
                  <span style={{ color: 'var(--accent)' }}><Mail size={14} /></span>
                  <span className="flex-1">Copy for Email</span>
                  <span className="kbd text-[10px]">⌘E</span>
                </button>
                {[
                  { label: 'Word (.docx)', icon: <FileText size={14} />, fn: () => exportToDocx(editorContent, `${metadata.title || 'mom'}.docx`) },
                  { label: 'PDF (.pdf)', icon: <FileDown size={14} />, fn: () => exportToPdf(editorContent, metadata, `${metadata.title || 'mom'}.pdf`) },
                  { label: 'Markdown (.md)', icon: <FileCode2 size={14} />, fn: () => exportToMarkdown(editorContent, `${metadata.title || 'mom'}.md`) },
                  { label: 'HTML (.html)', icon: <FileCode2 size={14} />, fn: () => exportToHtml(editorContent, metadata, `${metadata.title || 'mom'}.html`) },
                ].map((o, i) => (
                  <button key={i} onClick={() => { o.fn(); setExportOpen(false); }}
                    className="btn-ghost w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm text-left">
                    <span style={{ color: 'var(--accent)' }}>{o.icon}</span> {o.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button onClick={toggleTheme} title="Toggle theme" className="btn-ghost h-9 w-9 rounded-lg flex items-center justify-center">
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button onClick={() => setSettingsOpen(true)} title="Settings" className="btn-ghost h-9 w-9 rounded-lg flex items-center justify-center">
            <Settings size={15} />
          </button>

          <div className="h-6 w-px mx-1" style={{ background: 'var(--border-default)' }} />
          <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
            style={{ background: 'linear-gradient(135deg, #f59e0b, #ef4444)' }}>
            DS
          </div>
        </div>
      </header>

      {/* ═══ BODY ═══ */}
      <div className="flex flex-1 overflow-hidden">
        {/* ─── LEFT SIDEBAR ─── */}
        <aside className={`${leftCollapsed ? 'w-14' : 'w-80'} shrink-0 border-r flex flex-col transition-all duration-200 overflow-hidden`}
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          {/* Collapse handle */}
          <div className="flex items-center justify-between px-3 h-11 border-b" style={{ borderColor: 'var(--border-default)' }}>
            {!leftCollapsed && <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-tertiary)' }}>Workspace</span>}
            <button onClick={() => setLeftCollapsed(v => !v)} className="btn-ghost h-7 w-7 rounded-md flex items-center justify-center">
              {leftCollapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
            </button>
          </div>

          {!leftCollapsed && (
            <div className="flex-1 overflow-y-auto custom-scrollbar">
              {/* Meeting Metadata */}
              <section className="p-4 border-b" style={{ borderColor: 'var(--border-default)' }}>
                <div className="text-[10px] font-bold uppercase tracking-widest mb-3 flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
                  <Hash size={11} /> Meeting Details
                </div>
                <div className="space-y-2.5">
                  <div>
                    <label className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 mb-1" style={{ color: 'var(--text-tertiary)' }}>
                      <Calendar size={10} /> Date
                    </label>
                    <input type="date" value={metadata.date} onChange={e => setMetadata({ ...metadata, date: e.target.value })}
                      className="input-base w-full px-2.5 py-1.5 rounded-md text-xs" />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 mb-1" style={{ color: 'var(--text-tertiary)' }}>
                      <Users size={10} /> Attendees
                    </label>
                    <input value={metadata.attendees} onChange={e => setMetadata({ ...metadata, attendees: e.target.value })}
                      placeholder="Alice, Bob, Carol…"
                      className="input-base w-full px-2.5 py-1.5 rounded-md text-xs" />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 mb-1" style={{ color: 'var(--text-tertiary)' }}>
                      <Clock size={10} /> Location
                    </label>
                    <input value={metadata.location} onChange={e => setMetadata({ ...metadata, location: e.target.value })}
                      placeholder="Virtual, Room 3B, Zoom…"
                      className="input-base w-full px-2.5 py-1.5 rounded-md text-xs" />
                  </div>
                </div>
              </section>

              {/* Templates */}
              <section className="p-4 border-b" style={{ borderColor: 'var(--border-default)' }}>
                <div className="text-[10px] font-bold uppercase tracking-widest mb-3 flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
                  <LayoutTemplate size={11} /> Templates
                </div>
                <div className="space-y-1">
                  {TEMPLATES.map(t => (
                    <button key={t.id} onClick={() => setActiveTemplate(t.id)}
                      className={`w-full flex items-start gap-2.5 p-2 rounded-lg text-left transition-all ${activeTemplate === t.id ? '' : 'btn-ghost'}`}
                      style={activeTemplate === t.id ? { background: 'var(--accent-soft)', color: 'var(--accent)' } : {}}>
                      <div className="mt-0.5 shrink-0">{t.icon}</div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate" style={activeTemplate === t.id ? {} : { color: 'var(--text-primary)' }}>{t.name}</div>
                        <div className="text-[10px] truncate" style={{ color: activeTemplate === t.id ? 'var(--accent)' : 'var(--text-tertiary)' }}>{t.description}</div>
                      </div>
                      {activeTemplate === t.id && <CheckCircle size={12} />}
                    </button>
                  ))}
                </div>
              </section>

              {/* Action Items Summary */}
              {actionItems.length > 0 && (
                <section className="p-4 border-b" style={{ borderColor: 'var(--border-default)' }}>
                  <div className="text-[10px] font-bold uppercase tracking-widest mb-3 flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
                    <ListChecks size={11} /> Detected Actions
                  </div>
                  <div className="space-y-1.5">
                    {actionItems.map((a, i) => (
                      <div key={i} className="flex gap-2 text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                        <Circle size={10} className="mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
                        <span className="line-clamp-2">{a.replace(/^(action\s*item[s]?:?|todo:?)\s*/i, '')}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Recent */}
              <section className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
                    <History size={11} /> Recent
                  </div>
                  <button onClick={handleSaveDoc} className="btn-ghost h-6 w-6 rounded-md flex items-center justify-center"
                    title="Save current">
                    <Plus size={12} />
                  </button>
                </div>
                {savedDocs.length === 0 ? (
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>No saved docs yet. Press <span className="kbd">⌘S</span> to save.</div>
                ) : (
                  <div className="space-y-1">
                    {savedDocs.map(d => (
                      <div key={d.id}
                        className="group flex items-center gap-2 p-2 rounded-lg btn-ghost cursor-pointer"
                        onClick={() => handleLoadDoc(d)}>
                        <FileText size={12} style={{ color: 'var(--accent)' }} />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>{d.title}</div>
                          <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                            {new Date(d.updatedAt).toLocaleDateString()} · {d.metadata.date}
                          </div>
                        </div>
                        <button onClick={(e) => { e.stopPropagation(); handleDeleteDoc(d.id); }}
                          className="opacity-0 group-hover:opacity-100 h-6 w-6 rounded flex items-center justify-center hover:bg-red-500/10"
                          style={{ color: 'var(--danger)' }}>
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </aside>

        {/* ─── CENTER COLUMN ─── */}
        <div className="flex-1 flex flex-col overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
          {/* Sub-tab bar */}
          <div className="flex items-center justify-between px-4 h-11 border-b shrink-0"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
            <div className="flex items-center gap-1">
              {[
                { id: 'editor', label: 'Editor', icon: <FileText size={13} /> },
                { id: 'preview', label: 'Preview', icon: <FileSearch size={13} /> },
              ].map(t => (
                <button key={t.id} onClick={() => setMainTab(t.id as 'editor' | 'preview')}
                  className={`flex items-center gap-1.5 px-3 h-8 rounded-md text-xs font-semibold transition-all`}
                  style={mainTab === t.id
                    ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                    : { color: 'var(--text-tertiary)' }}>
                  {t.icon} {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              <span className="flex items-center gap-1"><Hash size={11} /> {wordCount.toLocaleString()} words</span>
              <span className="flex items-center gap-1"><Clock size={11} /> {readMin} min read</span>
            </div>
          </div>

          {/* Split view */}
          <div className="flex-1 flex overflow-hidden">
            {/* Transcript input */}
            <div className="w-[340px] shrink-0 border-r flex flex-col"
              style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
              <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: 'var(--border-default)' }}>
                <h2 className="text-xs font-bold uppercase tracking-widest flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
                  <ClipboardPaste size={12} /> Transcript
                </h2>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md,.text"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    title="Upload .txt or .md file"
                    className="btn-ghost h-6 px-2 rounded-md text-[10px] font-semibold flex items-center gap-1"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Upload size={10} /> Upload
                  </button>
                  <span className="chip">{transcript.length.toLocaleString()} chars</span>
                </div>
              </div>
              <div className="flex-1 flex flex-col p-3 overflow-hidden">
                <textarea
                  className="input-base flex-1 w-full p-3 rounded-lg resize-none text-[13px] leading-relaxed custom-scrollbar"
                  placeholder={`Paste your meeting transcript here…\n\nExample:\nJohn: Let's discuss the Q2 roadmap.\nSarah: I think we should prioritize the mobile app.\nJohn: Agreed. Let's allocate 3 sprints for that.`}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                />
                <div className="flex gap-2 mt-3">
                  <button onClick={() => setTranscript('')} disabled={!transcript}
                    className="btn-secondary h-10 px-3 rounded-lg text-xs font-semibold disabled:opacity-40">
                    Clear
                  </button>
                  <button onClick={handleGenerate} disabled={isGenerating || !transcript}
                    className="btn-primary flex-1 h-10 rounded-lg text-sm flex justify-center items-center gap-2">
                    {isGenerating
                      ? <><Loader2 className="animate-spin" size={15} /> Generating…</>
                      : <><Sparkles size={15} /> Generate Minutes</>}
                  </button>
                </div>
                <div className="mt-3 p-2.5 rounded-lg text-[10px] leading-relaxed"
                  style={{ background: 'var(--bg-muted)', color: 'var(--text-tertiary)' }}>
                  <strong style={{ color: 'var(--text-secondary)' }}>Active template:</strong>{' '}
                  {TEMPLATES.find(t => t.id === activeTemplate)?.name}
                </div>
              </div>
            </div>

            {/* Editor / Preview */}
            <div className="flex-1 overflow-hidden flex flex-col" style={{ background: 'var(--bg-canvas)' }}>
              {mainTab === 'editor' ? (
                <MomEditor content={editorContent} onContentChange={setEditorContent} className="h-full" />
              ) : (
                <div className="flex-1 overflow-y-auto custom-scrollbar p-10 gradient-mesh">
                  <div className="max-w-3xl mx-auto surface-elevated rounded-xl p-10" style={{ boxShadow: 'var(--shadow-md)' }}>
                    <div className="flex justify-between items-start pb-5 mb-6 border-b" style={{ borderColor: 'var(--border-default)' }}>
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-widest mb-1" style={{ color: 'var(--accent)' }}>Minutes of Meeting</div>
                        <div className="text-2xl font-extrabold" style={{ color: 'var(--text-primary)' }}>{metadata.title}</div>
                      </div>
                      <div className="text-right text-xs space-y-0.5" style={{ color: 'var(--text-tertiary)' }}>
                        <div>{metadata.date}</div>
                        <div>{metadata.location}</div>
                        {metadata.attendees && <div className="max-w-[240px]">{metadata.attendees}</div>}
                      </div>
                    </div>
                    <div className="ProseMirror" style={{ padding: 0, minHeight: 0 }} dangerouslySetInnerHTML={{ __html: editorContent }} />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ─── RIGHT SIDEBAR: AI ASSISTANT ─── */}
        <aside className="w-[340px] shrink-0 border-l flex flex-col"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: 'var(--border-default)' }}>
            <h2 className="text-xs font-bold uppercase tracking-widest flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
              <MessageSquareText size={12} style={{ color: 'var(--violet)' }} /> AI Assistant
            </h2>
            <span className="chip chip-accent">Gemini 2.5</span>
          </div>

          {/* Quick actions */}
          <div className="px-3 pt-3 pb-2 border-b" style={{ borderColor: 'var(--border-default)' }}>
            <div className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--text-tertiary)' }}>Quick Actions</div>
            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_ACTIONS.map((q, i) => (
                <button key={i} onClick={() => handleChat(q.prompt)} disabled={isChatting}
                  className="btn-secondary flex items-center gap-1.5 px-2 py-2 rounded-md text-[11px] font-medium disabled:opacity-50">
                  <span style={{ color: 'var(--accent)' }}>{q.icon}</span>
                  <span className="truncate">{q.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Chat history */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
            {chatHistory.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-3">
                <div className="w-12 h-12 rounded-full flex items-center justify-center animate-pulse-ring"
                  style={{ background: 'var(--accent-soft)' }}>
                  <Sparkles size={20} style={{ color: 'var(--accent)' }} />
                </div>
                <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Refine your document with AI
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  Use a quick action above, or type an instruction.<br />
                  You can also <strong>paste a screenshot</strong> to reference a section.
                </p>
              </div>
            )}
            {chatHistory.map((m, i) => (
              <div key={i}
                className={`max-w-[92%] text-sm leading-relaxed animate-fade-in ${
                  m.role === 'user' ? 'ml-auto' : 'mr-auto'
                }`}>
                {m.imageBase64 && (
                  <img
                    src={`data:${m.imageMimeType};base64,${m.imageBase64}`}
                    alt="Screenshot"
                    className="max-w-full rounded-xl mb-1 border"
                    style={{ borderColor: 'var(--border-default)', maxHeight: 140, objectFit: 'cover' }}
                  />
                )}
                <div
                  className={`px-3.5 py-2.5 ${
                    m.role === 'user' ? 'rounded-2xl rounded-tr-sm text-white' : 'rounded-2xl rounded-tl-sm'
                  }`}
                  style={m.role === 'user'
                    ? { background: 'var(--accent)' }
                    : { background: 'var(--bg-muted)', color: 'var(--text-primary)', border: '1px solid var(--border-default)' }}>
                  {m.content}
                </div>
              </div>
            ))}
            {isChatting && (
              <div className="px-3.5 py-2.5 max-w-[70%] rounded-2xl rounded-tl-sm mr-auto flex gap-1.5 items-center"
                style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-default)' }}>
                <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: 'var(--text-muted)' }} />
                <span className="w-1.5 h-1.5 rounded-full animate-bounce [animation-delay:0.1s]" style={{ background: 'var(--text-muted)' }} />
                <span className="w-1.5 h-1.5 rounded-full animate-bounce [animation-delay:0.2s]" style={{ background: 'var(--text-muted)' }} />
              </div>
            )}
            <div ref={chatBottomRef} />
          </div>

          {/* Chat input */}
          <div className="p-3 border-t" style={{ borderColor: 'var(--border-default)' }}>
            {/* Pasted image preview */}
            {pastedImage && (
              <div className="relative mb-2 inline-block">
                <img
                  src={`data:${pastedImage.mimeType};base64,${pastedImage.base64}`}
                  alt="Pasted screenshot"
                  className="max-h-20 rounded-lg border"
                  style={{ borderColor: 'var(--accent)', maxWidth: '100%' }}
                />
                <button
                  onClick={() => setPastedImage(null)}
                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full flex items-center justify-center"
                  style={{ background: 'var(--danger)', color: 'white' }}
                  title="Remove image">
                  <X size={9} />
                </button>
                <div className="text-[9px] mt-0.5 font-medium" style={{ color: 'var(--accent)' }}>
                  Screenshot attached
                </div>
              </div>
            )}
            <div className="flex items-end gap-2">
              <div className="flex-1 relative">
                <textarea
                  rows={2}
                  value={chatMessage}
                  onChange={(e) => setChatMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleChat(); }
                  }}
                  onPaste={handleChatPaste}
                  placeholder="Ask AI to edit the document… or paste a screenshot"
                  className="input-base w-full px-3 py-2.5 rounded-lg text-sm resize-none leading-snug pr-10"
                />
                <span className="absolute bottom-1.5 right-2 text-[10px] kbd">↵</span>
              </div>
              <button onClick={() => handleChat()} disabled={isChatting || (!chatMessage.trim() && !pastedImage)}
                className="btn-primary h-11 w-11 rounded-lg flex items-center justify-center shrink-0">
                {pastedImage && !chatMessage.trim() ? <ImagePlus size={15} /> : <Send size={15} />}
              </button>
            </div>
            <p className="text-[9px] mt-1.5 text-center" style={{ color: 'var(--text-muted)' }}>
              Tip: Copy any screenshot then paste it here to reference a specific section
            </p>
          </div>
        </aside>
      </div>

      {/* ═══ STATUS BAR ═══ */}
      <footer className="flex items-center justify-between h-7 px-4 text-[10px] border-t shrink-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-tertiary)' }}>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--success)' }} /> Connected</span>
          <span>Gemini 2.5 Flash</span>
          <span>·</span>
          <span>{TEMPLATES.find(t => t.id === activeTemplate)?.name}</span>
        </div>
        <div className="flex items-center gap-3">
          <span>{wordCount.toLocaleString()} words</span>
          <span>{readMin} min read</span>
          <span className="flex items-center gap-1"><Command size={10} /> K for commands</span>
        </div>
      </footer>
    </div>
  );
}
