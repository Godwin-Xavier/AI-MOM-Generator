import { GoogleGenAI } from '@google/genai';
import { NextResponse } from 'next/server';

const getAiInstance = () => {
  const apiKey = process.env.GEMINI_API_KEY || 'fake-key-for-build';
  return new GoogleGenAI({ apiKey });
};

/* Shared sanitiser — removes stray bullets before headings */
function sanitizeMomHtml(html: string): string {
  // 1. Remove whitespace-only <li> (covers &nbsp; / &#160; / <br> variants)
  html = html.replace(/<li[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/li>/gi, '');

  // 2. Unwrap <li> that contain a heading — extracts heading + all sibling content
  html = html.replace(/<li[^>]*>\s*(<h[1-6][^>]*>[\s\S]*?)<\/li>/gi, '$1');

  // 3. Strip <ul>/<ol> wrappers that no longer contain any <li> children
  //    (zombie wrappers left after step 2 unwrapped all their items)
  html = html.replace(/<(ul|ol)([^>]*)>([\s\S]*?)<\/\1>/gi, (_m, _tag, _a, inner) =>
    /<li[\s>]/i.test(inner) ? _m : inner
  );

  // 4. Second empty-<li> pass
  html = html.replace(/<li[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/li>/gi, '');

  // 5. Final empty-list pass
  html = html.replace(/<(ul|ol)[^>]*>[\s\u00a0]*<\/(ul|ol)>/gi, '');

  return html;
}

export async function POST(req: Request) {
  try {
    const { prompt, currentMom, imageBase64, imageMimeType } = await req.json();

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json({ error: 'GEMINI_API_KEY is not set in environment.' }, { status: 500 });
    }

    const ai = getAiInstance();

    /*
     * System instruction: document context + editing rules.
     * Kept separate from user turn so that when an image is present,
     * the model clearly distinguishes "here is the document" from
     * "here is what the user sees and wants changed".
     */
    const systemInstruction = `You are an expert editor for Minutes of Meeting (MOM) documents.

TASK: Apply the user's requested edit to the MOM HTML below and return the complete, updated HTML.

RULES:
- Output ONLY the raw, updated HTML — no markdown fences, no explanations, no comments.
- When the user provides a screenshot, study it carefully. The screenshot shows the EXACT section or elements they want to change. Apply the edit only to those specific elements, not to similarly-named sections elsewhere in the document.
- Preserve all existing formatting and structure — only change what the user explicitly requests.
- If the user says "number these" or "give a title and number each point", create an <h3> or <strong> title followed by an <ol> list containing those items, replacing the original inline items.

CURRENT MOM HTML:
---
${currentMom}
---`;

    /*
     * User turn: image first (if present), then the text request.
     * Placing the image before the text helps Gemini anchor the visual
     * context before reading the instruction.
     */
    let contents;

    if (imageBase64 && imageMimeType) {
      const userText = `I am attaching a screenshot that shows the specific part of the document I want you to edit. Look at the screenshot carefully — it highlights exactly which elements I mean.

My request: ${prompt}

Apply this change ONLY to the elements visible in the screenshot. Do not modify any other section of the document.`;

      contents = [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: imageMimeType, data: imageBase64 } },
            { text: userText },
          ],
        },
      ];
    } else {
      contents = `Apply this edit to the document: ${prompt}`;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      config: { systemInstruction },
      contents,
    });

    let htmlContent = response.text || '';
    htmlContent = htmlContent.replace(/```html\n?/gi, '').replace(/```\n?/g, '').trim();
    htmlContent = sanitizeMomHtml(htmlContent);

    return NextResponse.json({ content: htmlContent });
  } catch (error) {
    console.error('Error editing MOM:', error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Failed to edit MOM',
    }, { status: 500 });
  }
}
