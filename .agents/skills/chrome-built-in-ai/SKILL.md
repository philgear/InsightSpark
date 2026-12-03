---
name: chrome-built-in-ai
description: Chrome Built-in AI Prompt API (window.ai), Gemini Nano on-device execution, and Local Gemma (Ollama) fallback ladders for zero-network confidential operation.
license: Apache-2.0
metadata:
  version: v1
  publisher: insightspark
---

# Chrome Built-in AI & Local LLM Integration Skill

This skill outlines how InsightSpark achieves 100% offline, zero-network data privacy using Chrome's Prompt API (Gemini Nano) and Local Gemma via Ollama.

---

## 1. Multi-Engine Intelligence Hierarchy

InsightSpark uses a progressive fallback ladder:

```mermaid
graph TD
    Client["User Input"]
    CheckNano{"window.ai available?"}
    CheckOllama{"Local Ollama running?<br>(localhost:11434)"}
    Cloud{"Gemini Cloud API<br>(2.5 Flash / Pro)"}
    
    Client --> CheckNano
    CheckNano -->|"Yes (Zero-Network)"| Nano["Gemini Nano (On-Device)"]
    CheckNano -->|"No"| CheckOllama
    CheckOllama -->|"Yes (Localhost)"| Ollama["Local Gemma 2"]
    CheckOllama -->|"No"| Cloud
```

---

## 2. Chrome Prompt API (`window.ai`) Integration

### A. Feature Detection & Capability Check
```typescript
async function checkChromeAiAvailability(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const aiObj = (window as any).ai || (window as any).model;
  if (!aiObj?.languageModel) return false;
  
  try {
    const capabilities = await aiObj.languageModel.capabilities();
    return capabilities.available === 'readily';
  } catch {
    return false;
  }
}
```

### B. Session Lifecycle
Always clone or destroy sessions after completion to avoid memory leaks:
```typescript
const session = await (window as any).ai.languageModel.create({
  systemPrompt: "You are a positive psychology companion..."
});

try {
  const result = await session.prompt(userInput);
  return result;
} finally {
  session.destroy();
}
```

---

## 3. Local Gemma Bridge (Ollama)

When running on `localhost:11434`:
- Endpoint: `POST http://localhost:11434/api/generate`
- Default model: `gemma2:9b` or `gemma2:2b`
- System instructions are prepended to the prompt with `format: 'json'` enforced.

---

## 4. Paired Contract (Side A <-> Side B)

- **Side A — Use when:** Configuring, debugging, or testing zero-network on-device inference (`window.ai` / Gemini Nano) or local Ollama fallback routing in `src/services/gemini.service.ts` and `src/utils/webgpu-engine.ts`.
- **Side A — Verification gate:** Run `npm run test` (verifying `tests/strategy-parity.test.js` and `tests/chaos.test.js`) and `npm run lint` before completing changes.
- **Side B — Don't use when:** Building cloud-only `@google/genai` server proxy endpoints (`server.js`), editing HL7 FHIR schemas, or bypassing pre-flight `scanForPII` checks. Never assume `window.ai` exists on headless CI or non-Chrome browsers; always degrade cleanly through the fallback ladder.
