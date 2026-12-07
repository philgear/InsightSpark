---
name: chrome-built-in-ai
description: Chrome Built-in AI Prompt API (window.ai), Transformers.js WebGPU ONNX, Google LiteRT-LM (localhost:9379), and Local Gemma 4 (Ollama) fallback ladders for zero-network confidential operation.
license: Apache-2.0
metadata:
  version: v1
  publisher: insightspark
---

# Chrome Built-in AI & Local LLM Integration Skill

This skill outlines how InsightSpark achieves 100% offline, zero-network data privacy using Chrome's Prompt API (Gemini Nano), Transformers.js WebGPU ONNX, Google LiteRT-LM (`localhost:9379`), and Local Gemma 4 via Ollama (`localhost:11434`).

---

## 1. Multi-Engine Intelligence Hierarchy

InsightSpark uses a progressive fallback ladder:

```mermaid
graph TD
    Client["User Input"]
    CheckNano{"window.ai available?"}
    CheckWebGPU{"WebGPU ONNX ready?<br>(/assets/ort/)"}
    CheckLiteRT{"LiteRT-LM running?<br>(localhost:9379)"}
    CheckOllama{"Local Ollama running?<br>(localhost:11434)"}
    Cloud{"Gemini 4 & Hosted Gemma 4<br>(gemini-4-hydrogen / gemma-4-31b-it)"}
    
    Client --> CheckNano
    CheckNano -->|"Yes (Zero-Network)"| Nano["Gemini Nano (On-Device)"]
    CheckNano -->|"No"| CheckWebGPU
    CheckWebGPU -->|"Yes (In-Browser GPU)"| WebGPU["SmolLM3-3B / Gemma 4 E2B ONNX"]
    CheckWebGPU -->|"No"| CheckLiteRT
    CheckLiteRT -->|"Yes (Localhost)"| LiteRT["Google LiteRT-LM"]
    CheckLiteRT -->|"No"| CheckOllama
    CheckOllama -->|"Yes (Localhost)"| Ollama["Local Gemma 4 (pivotpulse / gemma4:e4b)"]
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

## 3. Local Inference Bridges (LiteRT-LM & Ollama)

- **Google LiteRT-LM (`http://127.0.0.1:9379` / `LITERT_LM_HOST`):** OpenAI-compatible local inference endpoint for on-device Gemma weights.
- **Local Ollama (`http://localhost:11434` / `OLLAMA_HOST`):**
  - Endpoint: `POST http://localhost:11434/api/generate` (or `/api/chat`)
  - Default models: `pivotpulse` or `gemma4:e4b`
  - **KV-Cache Sovereignty:** Always isolate static system instructions in the top-level `system` parameter (never concatenate system instructions into user prompt text) with `format: 'json'` enforced.

---

## 4. Paired Contract (Side A <-> Side B)

- **Side A — Use when:** Configuring, debugging, or testing zero-network on-device inference (`window.ai` / Gemini Nano) or local Ollama fallback routing in `src/services/gemini.service.ts` and `src/utils/webgpu-engine.ts`.
- **Side A — Verification gate:** Run `npm run test` (verifying `tests/strategy-parity.test.js` and `tests/chaos.test.js`) and `npm run lint` before completing changes.
- **Side B — Don't use when:** Building cloud-only `@google/genai` server proxy endpoints (`server.js`), editing HL7 FHIR schemas, or bypassing pre-flight `scanForPII` checks. Never assume `window.ai` exists on headless CI or non-Chrome browsers; always degrade cleanly through the fallback ladder.
