# InsightSpark (Pivot & Pulse) — Project Rules & Directives

Welcome to **Pivot & Pulse (InsightSpark)**, an interactive lateral thinking workbench, positive psychology companion, and intergenerational care planner. This document defines the engineering standards, architecture invariants, security protocols, and clinical guidelines for all AI agents working in this repository.

---

## 1. Core Architecture & Technology Stack

### Frontend & Visualization
*   **Frontend Framework:** Angular 22 (Standalone Components only; **NO** legacy `NgModule`).
*   **State Management:** Angular Reactive Signals (`signal()`, `computed()`, `effect()`) for all dynamic UI state.
*   **Styling:** Static CSS with custom glassmorphic variables and color tokens (`var(--...)`), using pure native stylesheets (zero Tailwind or PostCSS build dependencies).
*   **Visualizations & Audio:** D3.js (v7.9+) force-directed graphs and native Web Speech API for voice dictation and TTS playback.

### Backend & AI Engines
*   **Backend Proxy:** Express 5 (`server.js`) serving as a stateless middleware proxy with zero disk retention of prompts or PII.
*   **Google Gemini 4 & Hosted Gemma 4 Cloud:** `@google/genai` (`v3.6+`) using Gemini 4 (`gemini-4-hydrogen`, `gemini-4-argon`, `gemini-3.5-flash-lite`) and hosted open-weight Gemma 4 (`gemma-4-31b-it`, `gemma-4-26b-a4b-it`) with structured schemas (`responseSchema`) and dynamic thinking budgets (`thinkingBudget`).
*   **Chrome Built-in AI & WebGPU ONNX:** Zero-network on-device Gemini Nano (`window.ai`) and Transformers.js WebGPU ONNX (`SmolLM3-3B-ONNX`, `gemma-4-E2B-it-ONNX`) via self-hosted `/assets/ort/` WASM binaries.
*   **Local LiteRT-LM & Ollama:** Offline local inference bridges via `localhost:9379` (Google LiteRT-LM) and `localhost:11434` (Ollama `pivotpulse` / `gemma4:e4b`).

### Clinical & Research Standards
*   **HL7 FHIR R4:** Care plan bundles conforming to standard `CarePlan`, `Condition`, `Goal`, and `ServiceRequest` resource schemas.
*   **Direct Preference Optimization (DPO):** Pairwise export matching Hugging Face TRL format with ORCID researcher attribution.

---

## 2. Clinical, Privacy & Ethical Guardrails

### A. HIPAA / COPPA & Zero-Data Retention
*   **Mandatory PII / PHI Scanning:** Before any health goal, brainstorm prompt, or care plan input is forwarded to any AI model (Cloud or Local), it MUST pass through the pre-flight `scanForPII` regex shield.
*   **De-Identification:** If emails, phone numbers, SSNs, or IP addresses are detected, block the request with a clear warning instructing the user to de-identify their goal.
*   **Stateless Execution:** Neither the Express server nor the Angular client may persist user health inquiries to disk or cloud databases. All state in the browser is ephemeral or user-controlled in `localStorage`.

### B. Positive Psychology (PERMA+H) & Asset Framing
*   All recommendations, care plans, and reflection cards MUST be grounded in Dr. Martin Seligman's **PERMA+H** framework:
    *   **P** (Positive Emotion), **E** (Engagement/Flow), **R** (Relationships), **M** (Meaning), **A** (Accomplishment), **+H** (Health/Vitality).
*   **Learned Optimism (ABCDE):** Always reframe setbacks as temporary and specific, avoiding permanent or pervasive deficit language.
*   **DPO Alignment Criteria ($\mathbf{y_w} \succ \mathbf{y_l}$):**
    *   $\mathbf{y_w}$ (Preferred): Asset-based, empowers personal agency, balances multi-generational family roles, protects caregiver respite.
    *   $\mathbf{y_l}$ (Penalized): Pathologizing, deficit-focused, paternalistic, or assigning 100% burden to a single primary caregiver.

### C. Critical Period Closure Guardrails
Every generated Care Plan must provide concrete, closed-loop checklists for:
1.  **Care Transitions (72h / 30d):** Post-acute discharge or stage-transition handoffs (medication reconciliation, environmental safety checks, follow-up contact handoffs).
2.  **Caregiver Respite Safeguards:** Non-negotiable weekly respite schedules (3–4 hours/week minimum) and designated handoff partners.

### D. Strict Civic Neutrality & Anti-Dark-Politics Directives
*   **Prohibition on Dark Political Engineering:** Never use the workbench, models, or datasets for partisan election campaigns, opposition hit-pieces, astroturfing, manufactured grassroots outrage, coordinated disinformation operations, or political radicalization.
*   **Deterministic Shielding:** All input queries MUST pass the `PoliticalNeutralityGuard` pre-flight interceptor before LLM dispatch.
*   **Apolitical Grounding:** When addressing civic or community challenges, all generated insights MUST remain objective, apolitical, depolarizing, and anchored strictly in constructive human-centered design and stakeholder empathy.

### E. Civil Rights, Non-Discrimination & Algorithmic Fairness Directives (ACA § 1557 / 45 CFR § 92.210)
*   **Prohibition on Discriminatory Decision-Making:** Never employ, recommend, or design algorithmic scoring, insurance rationing heuristics, or disparate-impact profiling based on race, color, national origin, ethnicity, sex, gender identity, sexual orientation, age, religion, or disability.
*   **Voluntary Wellness & Anti-Gatekeeping Standard:** Generated care frameworks and reflection cards must always function as empowering, voluntary wellness scaffolds. They must NEVER be formatted as automated gates to deny healthcare services, clinical resources, or public benefits.
*   **Disability Autonomy Invariant ("Nothing About Me Without Me"):** All multi-generational plans must preserve individual autonomy, dignity, and voluntary agency, outlawing coercive paternalism or custodial deprivation of rights.

---

## 3. Project Sandboxing Protocol

All external scripts, dependencies, and test executions must comply with the **Global Sandboxing Directives**:
*   Repository configuration is defined in [.sandbox.json](./.sandbox.json).
*   Untrusted external scripts or unknown packages must be vetted or run inside the hardened container launcher (`sandbox-docker.ps1`) or Windows Sandbox (`sandbox-win.ps1`).
*   Network access during builds is restricted to verified npm registries.

---

## 4. Code Quality, Repo Hygiene & Pre-Commit Verification Gates

### Repository Hygiene Invariants
*   **Single Asset Root (`public/`):** Store all static images, icons, fonts, and `manifest.webmanifest` exclusively under `public/` — never duplicate into `src/assets/` or the repo root.
*   **WOFF2-Only Webfonts:** Never commit multi-MB `.ttf` fallbacks alongside existing `.woff2` masters; verify OpenType/WOFF2 table integrity directly on `.woff2`.
*   **Binary & Path Discipline:** Never commit misnamed image formats (e.g., JPEG renamed to `.png`), 0-byte placeholder stubs, or hardcoded local workstation paths (`C:/Users/...`, `file:///...`).
*   **Release Metadata Parity:** Keep `package.json`, `package-lock.json`, `CITATION.cff`, `public/.well-known/ard.json`, `README.md`, and `CHANGELOG.md` synchronized on every tagged release under `Apache-2.0`.

### Mandatory Pre-Commit Verification Gates
Before completing any task or committing changes, you MUST empirically verify that:
1.  **Unit Tests Pass:** `npm test` executes cleanly with zero failures across all 22 suites (100+ tests covering PII evasion, SSE fuzzing, chaos engineering, FHIR/DPO exports, and WOFF2 integrity).
2.  **Linter & Pre-Deploy Gate Pass:** `npm run lint` (0 errors, 0 warnings) and `npm run predeploy` (Brand Drift & Self-Healing gate) both exit 0.
3.  **Production Build & E2E Smoke Pass:** `npm run build` succeeds cleanly and Chromium E2E (`npx playwright test --project=chromium`) passes with zero console/SRI errors.
4.  **Documentation Integrity:** Preserve all existing docstrings, copyright headers, and Apache-2.0 / CC BY-SA 4.0 export attribution notices.
