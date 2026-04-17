import { GoogleGenAI } from '@google/genai';
import { NextResponse } from 'next/server';

const getAiInstance = () => {
  const apiKey = process.env.GEMINI_API_KEY || 'fake-key-for-build';
  return new GoogleGenAI({ apiKey });
};

/* ─────────────────────────────────────────────────────────────
   HTML SANITISER
   Removes artefacts the model sometimes introduces:
   • Empty <li> elements  → deleted
   • Empty <ul>/<ol>       → deleted
   • <li> wrapping a heading (<h1>–<h6>) → unwrapped (keep inner HTML)
   This prevents stray bullet-points appearing before section headings.
───────────────────────────────────────────────────────────── */
function sanitizeMomHtml(html: string): string {
  // 1. Remove whitespace-only <li> (covers &nbsp; / &#160; / <br> variants too)
  html = html.replace(/<li[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/li>/gi, '');

  // 2. Unwrap <li> that contain a heading — extracts heading + all sibling content
  html = html.replace(/<li[^>]*>\s*(<h[1-6][^>]*>[\s\S]*?)<\/li>/gi, '$1');

  // 3. Strip <ul>/<ol> wrappers that no longer contain any <li> children
  //    (zombie wrappers left after step 2 unwrapped all their items)
  html = html.replace(/<(ul|ol)([^>]*)>([\s\S]*?)<\/\1>/gi, (_m, _tag, _a, inner) =>
    /<li[\s>]/i.test(inner) ? _m : inner
  );

  // 4. Second empty-<li> pass (newly revealed after unwrapping)
  html = html.replace(/<li[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/li>/gi, '');

  // 5. Final empty-list pass
  html = html.replace(/<(ul|ol)[^>]*>[\s\u00a0]*<\/(ul|ol)>/gi, '');

  return html;
}

export async function POST(req: Request) {
  try {
    const { transcript, templatePrompt, metadata } = await req.json();

    if (!transcript) {
      return NextResponse.json({ error: 'Transcript missing' }, { status: 400 });
    }
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json({ error: 'GEMINI_API_KEY is not set. Go to Settings ⚙️ to add it.' }, { status: 500 });
    }

    const ai = getAiInstance();

    const metaBlock = metadata
      ? `\nKnown meeting metadata (use these exact values where provided):\n- Title: ${metadata.title || '(infer a fitting title from the discussion)'}\n- Date: ${metadata.date || '(infer if mentioned, or use today)'}\n- Location: ${metadata.location || '(infer if mentioned)'}\n- Attendees: ${metadata.attendees || '(extract every participant from the transcript)'}\n`
      : '';

    const templateBlock = templatePrompt
      ? `\nAdditional template style instructions:\n${templatePrompt}\n`
      : '';

    /* ── Badge HTML snippets for the model to use verbatim ── */
    const BADGE = {
      /* Priority */
      HIGH:    `<span style="display:inline-block;background:#fee2e2;color:#991b1b;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:800;letter-spacing:0.04em;">HIGH</span>`,
      MEDIUM:  `<span style="display:inline-block;background:#fef3c7;color:#92400e;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:800;letter-spacing:0.04em;">MEDIUM</span>`,
      LOW:     `<span style="display:inline-block;background:#d1fae5;color:#065f46;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:800;letter-spacing:0.04em;">LOW</span>`,
      /* Status */
      NOT_STARTED:  `<span style="display:inline-block;background:#e0e7ff;color:#3730a3;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:700;">NOT STARTED</span>`,
      IN_PROGRESS:  `<span style="display:inline-block;background:#fef9c3;color:#713f12;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:700;">IN PROGRESS</span>`,
      COMPLETED:    `<span style="display:inline-block;background:#d1fae5;color:#065f46;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:700;">COMPLETED</span>`,
      /* Decision type */
      STRATEGIC:    `<span style="display:inline-block;background:#ede9fe;color:#5b21b6;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:700;">STRATEGIC</span>`,
      OPERATIONAL:  `<span style="display:inline-block;background:#e0f2fe;color:#0369a1;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:700;">OPERATIONAL</span>`,
      TECHNICAL:    `<span style="display:inline-block;background:#f0fdf4;color:#166534;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:700;">TECHNICAL</span>`,
      FINANCIAL:    `<span style="display:inline-block;background:#fff7ed;color:#9a3412;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:700;">FINANCIAL</span>`,
      /* Risk severity */
      CRITICAL:     `<span style="display:inline-block;background:#fecaca;color:#7f1d1d;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:800;letter-spacing:0.04em;">CRITICAL</span>`,
      RISK_HIGH:    `<span style="display:inline-block;background:#fed7aa;color:#9a3412;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:800;">HIGH</span>`,
      RISK_MEDIUM:  `<span style="display:inline-block;background:#fef9c3;color:#713f12;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:700;">MEDIUM</span>`,
      RISK_LOW:     `<span style="display:inline-block;background:#d1fae5;color:#065f46;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:700;">LOW</span>`,
    };

    const prompt = `You are a world-class enterprise corporate secretary AI. Your job is to transform raw meeting transcripts into stunning, visually rich, highly detailed Minutes of Meeting (MOM) documents that executives actually enjoy reading.

TASK: Produce a complete, professional, visually engaging MOM document in clean HTML from the transcript below. Go deep — extract every decision, concern, nuance, and commitment. Do NOT summarise vaguely; reconstruct the full context and substance of every discussion.
${metaBlock}${templateBlock}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
VISUAL BADGE SYSTEM — USE THESE EXACT HTML SNIPPETS (copy verbatim):

PRIORITY badges (for Action Items table, Priority column):
  High   → ${BADGE.HIGH}
  Medium → ${BADGE.MEDIUM}
  Low    → ${BADGE.LOW}

STATUS badges (for Action Items table, Status column):
  Not started  → ${BADGE.NOT_STARTED}
  In progress  → ${BADGE.IN_PROGRESS}
  Completed    → ${BADGE.COMPLETED}

DECISION TYPE badges (for Key Decisions table, Type column):
  Strategic   → ${BADGE.STRATEGIC}
  Operational → ${BADGE.OPERATIONAL}
  Technical   → ${BADGE.TECHNICAL}
  Financial   → ${BADGE.FINANCIAL}

RISK SEVERITY badges (for Risks table, Severity column):
  Critical → ${BADGE.CRITICAL}
  High     → ${BADGE.RISK_HIGH}
  Medium   → ${BADGE.RISK_MEDIUM}
  Low      → ${BADGE.RISK_LOW}

Choose the most appropriate badge for each row based on the transcript content.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

REQUIRED DOCUMENT STRUCTURE (follow this order exactly):

━━ SECTION 1: TITLE ━━
<h1>[Meeting Title — specific, descriptive, not generic]</h1>

━━ SECTION 2: MEETING INFORMATION ━━
Render as a clean two-column <table> (label | value). Include ALL of:
  • Date & Time
  • Location / Platform
  • Facilitator / Chair
  • Note Taker
  • Attendees Present (full names and roles where known)
  • Apologies / Absent (omit row if none inferable)
  • Meeting Duration (estimate from transcript length/context if not stated)
  • Meeting Type (e.g. Project Review / Strategy Session / Standup / Client Meeting)

━━ SECTION 3: TL;DR ━━
Output a styled blockquote as the quick-glance summary:
<blockquote>
<strong>⚡ TL;DR</strong><br>
[2–3 crisp sentences capturing the single most important outcome of this meeting. Make it punchy and executive-ready.]
</blockquote>

━━ SECTION 4: MEETING AT A GLANCE ━━
<h2>📊 Meeting at a Glance</h2>
Output a single-row summary <table> with columns:
  Agenda Items | Decisions Made | Action Items | Risks Identified | High-Priority Actions
Fill each cell with the actual count (a bold number) from the transcript.

━━ SECTION 5: EXECUTIVE SUMMARY ━━
<h2>📋 Executive Summary</h2>
Write a 2–3 sentence overview paragraph, then use a bullet list for key outcomes:
  <p>[Purpose and overall context of the meeting. 2–3 sentences.]</p>
  <ul>
    <li><strong>[Theme/Area]:</strong> [outcome or decision summary]</li>
    <li><strong>[Theme/Area]:</strong> [outcome or decision summary]</li>
    <li><strong>[Theme/Area]:</strong> [outcome or decision summary]</li>
  </ul>
Then add:
  <p><strong>Meeting Outcome:</strong> [One-line verdict: e.g. "Productive — 3 strategic decisions confirmed with clear ownership."]</p>
  <p><strong>Primary Focus Area:</strong> [The dominant theme e.g. Q3 product roadmap prioritisation]</p>
  <p><strong>Follow-Up Required By:</strong> [The earliest due date among action items, or "See Action Items below"]</p>

━━ SECTION 6: AGENDA & DISCUSSION ━━
<h2>🗂 Agenda &amp; Discussion</h2>

*** ABSOLUTE CRITICAL RULE ***
Each agenda topic MUST be written as a plain <h3> element.
NEVER wrap <h3> inside any list element (<ul>/<ol>/<li>).

CORRECT structure (repeat for EVERY topic):
  <h3>[Number]. [Topic Title]</h3>
  <p>[Opening context: who raised it and why. 1–2 sentences.]</p>
  <ul>
    <li><strong>[Key point]:</strong> [specific detail from discussion — name speakers, dates, numbers where available]</li>
    <li><strong>[Key point]:</strong> [another discussion detail]</li>
    <li><strong>[Key point]:</strong> [another discussion detail]</li>
  </ul>
  <p><strong>Outcome:</strong> [what was agreed, deferred, or needs follow-up. 1–2 sentences.]</p>
  <blockquote><strong>💡 Decision:</strong> [The specific decision reached, or "No formal decision — to be revisited at next meeting."  if none was made.]</blockquote>

WRONG structure (NEVER do this — you will be penalised):
  <ul><li><h3>...</h3></li></ul>  ← ABSOLUTELY FORBIDDEN
  <p>Long paragraph with 5+ sentences jammed together</p> ← UNACCEPTABLE, use bullet points instead

━━ SECTION 7: KEY DECISIONS ━━
<h2>✅ Key Decisions</h2>
Render as a <table> with columns: # | Decision | Type | Decided By | Impact | Date
  • # — sequential number
  • Decision — full, unambiguous statement of what was decided (at least 1–2 sentences)
  • Type — use the badge: ${BADGE.STRATEGIC} / ${BADGE.OPERATIONAL} / ${BADGE.TECHNICAL} / ${BADGE.FINANCIAL}
  • Decided By — name(s) of the decision-maker(s)
  • Impact — brief description of what changes as a result of this decision
  • Date — meeting date or "As of [meeting date]"

━━ SECTION 8: ACTION ITEMS ━━
<h2>📌 Action Items</h2>
Render as a <table> with columns: # | Action Item | Owner | Due Date | Priority | Status
  • # — sequential number
  • Action Item — a specific, actionable task statement (start with a verb: "Submit", "Review", "Schedule", "Draft", etc.). Include enough context so the owner can act without re-reading the transcript.
  • Owner — full name or "TBD" if unclear
  • Due Date — specific date if mentioned, else "TBD" or a reasonable estimate
  • Priority — use the EXACT badge HTML:
      High   → ${BADGE.HIGH}
      Medium → ${BADGE.MEDIUM}
      Low    → ${BADGE.LOW}
  • Status — use the EXACT badge HTML: ${BADGE.NOT_STARTED} for all new items (or ${BADGE.IN_PROGRESS} if already underway per transcript)

━━ SECTION 9: RISKS & BLOCKERS ━━
<h2>⚠️ Risks &amp; Blockers</h2>
Include this section ONLY if risks or blockers were mentioned.
Render as a <table> with columns: # | Risk / Blocker | Owner | Severity | Mitigation / Notes
  • Severity — use the EXACT badge HTML from the RISK SEVERITY section above
  • Mitigation — describe any mitigation plan discussed, or "Not yet identified"

━━ SECTION 10: NEXT STEPS ━━
<h2>🎯 Next Steps</h2>
Render as a <ul> list. For each item use this format:
  <li><strong>[Owner Name]</strong> — [Specific action]. <em>(Due: [date or "TBD"])</em></li>
Then add a paragraph:
  <p><strong>📅 Next Meeting:</strong> [Date, time, and platform if mentioned, else "To be scheduled."]</p>
  <p><strong>📎 Distributed To:</strong> [List of people this document should be shared with, or "All attendees"]</p>

━━ SECTION 11: CLOSING ━━
<hr>

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
GLOBAL FORMATTING RULES:
1. Allowed HTML tags: <h1> <h2> <h3> <p> <ul> <ol> <li> <table> <thead> <tbody> <tr> <th> <td> <strong> <em> <hr> <blockquote> <br> <span>
2. USE <ul>/<ol>/<li> LIBERALLY throughout all sections to create scannable, structured content. Use bullet lists to break down discussion points, key takeaways, and summaries. Use ordered lists when sequence matters. NEVER wrap <h2>/<h3> inside a <li>.
3. <span> is allowed ONLY for the badge HTML snippets defined above — copy them verbatim.
4. All tables MUST have <thead> with <th> cells and <tbody> with <td> cells.
5. Write in past tense, authoritative third-person voice (e.g. "The team agreed…", "Sarah proposed…").
6. Be substantive: aim for 600–1200 words of body content. Extract every meaningful detail from the transcript.
7. Infer reasonable context where the transcript is ambiguous — do not leave cells blank when you can make a reasonable inference.
8. Use <strong> to highlight owner names, key terms, and important numbers within paragraphs.
9. Do NOT wrap output in markdown code fences. Return raw HTML only.
10. Do NOT include a footer, signature line, or "Minutes prepared by…" text anywhere.
11. AVOID dense paragraphs with more than 3 sentences. Break content into bullet points for readability.
12. Each <li> should be 1–2 sentences max. If a point is complex, sub-nest with a child <ul> or <ol>.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

TRANSCRIPT:
${transcript}`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    let htmlContent = response.text || '';
    // Strip code fences in case the model wraps output
    htmlContent = htmlContent.replace(/```html\n?/gi, '').replace(/```\n?/g, '').trim();
    // Sanitise model artefacts (stray bullets before headings, empty lists, etc.)
    htmlContent = sanitizeMomHtml(htmlContent);

    return NextResponse.json({ content: htmlContent });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to generate MOM';
    console.error('Error generating MOM:', error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
