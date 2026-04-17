import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const envPath = path.join(process.cwd(), '.env.local');

const readEnvFile = (): Record<string, string> => {
  try {
    const content = fs.readFileSync(envPath, 'utf-8');
    const vars: Record<string, string> = {};
    content.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        const eqIndex = trimmed.indexOf('=');
        if (eqIndex > 0) {
          vars[trimmed.substring(0, eqIndex)] = trimmed.substring(eqIndex + 1);
        }
      }
    });
    return vars;
  } catch {
    return {};
  }
};

const writeEnvFile = (vars: Record<string, string>) => {
  const content = Object.entries(vars)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  fs.writeFileSync(envPath, content + '\n', 'utf-8');
};

export async function GET() {
  const vars = readEnvFile();
  // Mask the keys for security — only expose whether they are set
  return NextResponse.json({
    GEMINI_API_KEY: vars.GEMINI_API_KEY ? '••••' + vars.GEMINI_API_KEY.slice(-4) : '',
    OPENAI_API_KEY: vars.OPENAI_API_KEY ? '••••' + vars.OPENAI_API_KEY.slice(-4) : '',
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const existing = readEnvFile();

    if (body.GEMINI_API_KEY && !body.GEMINI_API_KEY.startsWith('••••')) {
      existing.GEMINI_API_KEY = body.GEMINI_API_KEY;
    }
    if (body.OPENAI_API_KEY && !body.OPENAI_API_KEY.startsWith('••••')) {
      existing.OPENAI_API_KEY = body.OPENAI_API_KEY;
    }

    writeEnvFile(existing);

    // Also update the runtime env so keys are immediately available without restart
    if (body.GEMINI_API_KEY && !body.GEMINI_API_KEY.startsWith('••••')) {
      process.env.GEMINI_API_KEY = body.GEMINI_API_KEY;
    }
    if (body.OPENAI_API_KEY && !body.OPENAI_API_KEY.startsWith('••••')) {
      process.env.OPENAI_API_KEY = body.OPENAI_API_KEY;
    }

    return NextResponse.json({ success: true, message: 'API keys saved successfully.' });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to save keys' }, { status: 500 });
  }
}
