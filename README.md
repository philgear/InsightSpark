<div align="center">
  <img width="1200" height="475" alt="Pivot & Pulse Banner" src="docs/pivot-pulse-banner.png" />

# Pivot & Pulse (InsightSpark)

[![CI](https://github.com/philgear/InsightSpark/actions/workflows/ci.yml/badge.svg)](https://github.com/philgear/InsightSpark/actions/workflows/ci.yml)
[![CodeQL](https://github.com/philgear/InsightSpark/actions/workflows/codeql.yml/badge.svg)](https://github.com/philgear/InsightSpark/actions/workflows/codeql.yml)
[![Observatory: Grade A+](https://img.shields.io/badge/Observatory-Grade_A%2B-brightgreen)](https://observatory.mozilla.org/)
[![Lighthouse: 100/100](https://img.shields.io/badge/Lighthouse-100%2F100_(5%2F5)-brightgreen?logo=lighthouse&logoColor=white)](https://spark.philgear.dev/)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![ORCID](https://img.shields.io/badge/ORCID-0009--0008--1372--5381-A6CE39?logo=orcid&logoColor=white)](https://orcid.org/0009-0008-1372-5381)

An interactive lateral thinking workbench, positive psychology companion, and intergenerational care planner. **Pivot & Pulse** synthesizes [Edward de Bono's](https://en.wikipedia.org/wiki/Edward_de_Bono) lateral thinking provocations, [Dr. Martin Seligman's](https://en.wikipedia.org/wiki/Martin_Seligman) PERMA+H framework ([UPenn Positive Psychology Specialization on Coursera](https://www.coursera.org/specializations/positivepsychology)), [Drs. Derek & Laura Cabrera's](https://www.cabreraresearch.org/) DSRP systems thinking, multi-generational kinship care, on-device AI (Gemini Nano, WebGPU, LiteRT-LM, Ollama), and stateless HIPAA/COPPA-conscious clinical workflows.

[Launch Live App (`spark.philgear.dev`)](https://spark.philgear.dev/) &bull; [Cost & Compute Transparency Ledger](docs/cost_transparency_ledger.md) &bull; [Agent Discovery (`llms.txt`)](public/llms.txt) &bull; [View in Google AI Studio](https://ai.studio/apps/3eeb2b40-7093-4e40-b5a5-e1d2fbb75de7)

</div>

> [!NOTE]
> **Verified Posture:** **100/100 Lighthouse** across all 5 categories, **5/5 Agentic Browsing** (`/.well-known/ard.json` + `/llms.txt`), **Mozilla HTTP Observatory Grade A+**, **100 passing automated tests** across 22 suites, and **29 dual-mode thinking strategies** (`Angular 22.3` + `Express 5.3` + `@google/genai 3.6+`).

---

## Key Capabilities

### 1. Dual-Mode Thinking Workspaces
*   **Creative Mode:** Break through writer's block, deconstruct systemic bottlenecks, or prototype municipal and product architectures with lateral provocations and strategic counterbalances.
*   **Care Mode:** Design asset-based, person-centered health strategies anchored in positive psychology (PERMA+H), DSRP 4-quadrant systems mapping, VIA character strengths, and non-negotiable caregiver respite.

### 2. Sovereign Multi-Engine Intelligence Ladder
*   **Chrome Built-in AI (`window.ai`) & WebGPU ONNX:** Runs 100% locally inside the visitor's browser via Chrome Prompt API (Gemini Nano) or **Transformers.js WebGPU** (`HuggingFaceTB/SmolLM3-3B-ONNX`, `onnx-community/gemma-4-E2B-it-ONNX`) using self-hosted `/assets/ort/` WASM binaries at **$0 cloud cost** and zero prompt egress.
*   **Google LiteRT-LM (`localhost:9379`) & Local Ollama (`localhost:11434`):** Native local GPU/VRAM execution (`pivotpulse` / `gemma4:e4b`) for fully offline clinical privacy.
*   **Google Gemini 4 & Hosted Open-Weight Gemma 4:** Frontier reasoning via Gemini 4 (`gemini-4-hydrogen`, `gemini-4-argon`, `gemini-3.5-flash-lite`) alongside **$0 hosted open-weight** `gemma-4-31b-it` and `gemma-4-26b-a4b-it` (3.8B active MoE) via the Gemini Interactions API.
*   **Offline Demo Mode:** Immediate zero-network preview with simulated streaming insights and chaos/resilience toggles.

### 3. Combinatorial Synergy Studio & D3 Collision Bridges
*   **Curated Cross-Pollination Presets:** Instant activation of proven strategy collisions — *Biomimetic Play*, *The Irreducible Lever*, *Stress-Tested Inversion*, and *Kinship Harmony Mesh*.
*   **Smart Synergy Roller:** Algorithmically pairs a high-friction divergent provocation with an anchoring grounding counterbalance.
*   **Interactive Force-Directed Synergy Graph:** D3.js v7.9 dynamically renders a central synthesis hub and harmonic bridge links (`.synergy-bridge`) connecting active thought hubs, tagged with live semantic distance & PERMA+H telemetry badges.

### 4. Multi-Agent Dialectic Debate & Synthesis Closure
*   5-phase dialectic debate engine running between opposing strategy agents.
*   Enforces structured `synthesisActionBridge` outputs: **Divergent Leap**, **Grounding Guardrail**, and **Immediate Traction Step** (24-hour action).

### 5. Intergenerational Kinship, Care Transitions & Printable Refrigerator Plans
*   **7 Kinship Personas:** *Daughter, Mother, Grandmother, Son, Father, Grandfather,* and *Kinship Coordinator*.
*   **HL7 FHIR R4 & Critical Period Checklists:** Maps 72-hour acute discharge handoffs and weekly 3–4 hour caregiver respite safeguards into valid HL7 FHIR R4 `CarePlan` / `ServiceRequest` bundles.
*   **Living Room Voice & Refrigerator Dashboard:** Web Speech API dictation, gentle TTS read-aloud, and single-page printable plans with pen-and-paper checkboxes (`[ ]`).

### 6. Direct Preference Optimization (DPO) Dataset Pipeline (JSONL & Parquet)
*   Exports saved insights and care plans into Hugging Face TRL `.jsonl` preference pairs ($\mathbf{y_w}$ asset-based agency vs. $\mathbf{y_l}$ deficit/paternalistic framing) and compressed Apache Parquet (`GET /api/export/parquet` and [datasets/](datasets/)).
*   Embeds ORCID researcher provenance ([Phil Gear `0009-0008-1372-5381`](https://orcid.org/0009-0008-1372-5381)) and Apache-2.0 metadata.

### 7. Multilingual & Portland Sister Cities Intelligence
*   Real-time UI and speech support across **19 target locales**, including all **9 Portland Sister Cities** (Sapporo, Guadalajara, Kaohsiung, Suzhou, Ulsan, Bologna, Ashkelon, Kota Kinabalu, Mutare, Arkhangelsk) with tuned Web Speech dictation and TTS playback.

---

## Two-Tier Strategy Registry (29 Models)

To prevent ungrounded or frictionless brainstorming, **29 dual-mode strategies** are split across two shelves in [src/models/creative-types.ts](src/models/creative-types.ts): **21 Divergent Provocations** and **8 Grounding Counterbalances**.

<details>
<summary><strong>Browse all 29 strategies (Creative Mode vs. Care Mode)</strong></summary>

#### Divergent Provocations (21 Models)
| Strategy ID | Creative Mode | Care Mode |
| :--- | :--- | :--- |
| `what-if` | What If? | Outcome Visualization |
| `constraints` | Redefine Constraints | Adaptive Support |
| `butterfly` | The Butterfly Effect | Key Actions |
| `combinatorial` | Combinatorial Evolution | Integrative Methods |
| `opposite` | Opposite Day | Reverse Brainstorming |
| `future` | Future Vision | Goal-Oriented Vision |
| `child` | Child's Play | Core Message |
| `alien` | Alien Perspective | Fresh Perspective |
| `nature` | Nature's Wisdom | Holistic Cycles |
| `superpower` | Superpower | Ideal Scenario |
| `simplify` | Eliminate & Simplify | Focal Point |
| `random` | Random Object | Relatable Analogy |
| `first-principles` | First Principles | Core Needs |
| `root-cause` | Root Cause (5 Whys) | Triggers & Causes |
| `sensory-bridge` | Sensory Bridge & Somatics | Sensory Bridging & De-escalation |
| `found-kinship` | Unlikely Alliances & Outsiders | Chosen Family & Community Circles |
| `time-dilation` | Time Dilation & Century Lens | Circadian Micro-Pacing |
| `boundary-dissolution` | Boundary Dissolution (D) | Identity vs. Pathology |
| `system-fractal` | System Fractal — Parts & Wholes (S) | Ecosystem of Recovery |
| `feedback-loop` | Unseen Ties & Feedback Loops (R) | Relational Care Bridge |
| `perspective-inversion` | Perspective Inversion (P) | Triad Perspective Shift |

#### Grounding Counterbalances & Kinship Anchors (8 Models)
| Strategy ID | Creative Mode | Care Mode |
| :--- | :--- | :--- |
| `fmea` | FMEA (Risk Analysis) | Safety Net |
| `critical-path` | Critical Path Method | Milestone Map |
| `perma-strengths` | VIA Strengths & Optimism | PERMA+H & Strengths |
| `kinship-triad` | Intergenerational Kinship | Family Kinship & Legacy |
| `respite-pacing` | Sustainable Sprint & Burnout Shield | Respite Safeguards & Caregiver Pacing |
| `ethical-dignity` | Integrity & Non-Negotiable Boundaries | Dignity, Autonomy & Values Alignment |
| `environmental-safety` | Physical Grounding & Ergonomics | Living Room Safety & Hazard Pre-Mortem |
| `porters-five-forces` | Porter's Five Forces & Competitive Moat | Systemic Support Moat & Continuity |

</details>

---

## Architecture Overview

```mermaid
graph TD
    Client["Angular 22 SPA Client<br>(Signals, D3 Graph, Web Speech, Sovereign WOFF2)"]

    subgraph "Execution Pathways"
        Nano["Chrome Built-in AI<br>(Gemini Nano via window.ai)"]
        WebGPU["WebGPU ONNX (Transformers.js)<br>(SmolLM3-3B / Gemma 4 E2B)"]
        LiteRT["Google LiteRT-LM<br>(localhost:9379)"]
        Ollama["Local Gemma 4<br>(Ollama on localhost:11434)"]
        Proxy["Express 5 Stateless Proxy<br>(Helmet, Rate Limit, SSE, PII Sanitizer)"]
        Cloud["Gemini 4 & Gemma 4 Cloud<br>(Hydrogen / Flash-Lite / Gemma 4 31B & 26B-A4B)"]
    end

    Client -->|"Zero-Network On-Device"| Nano
    Client -->|"In-Browser WebGPU RAM"| WebGPU
    Client -->|"Localhost API"| LiteRT
    Client -->|"Localhost API"| Ollama
    Client -->|"Stateless SSE Stream"| Proxy
    Proxy -->|"Ephemeral RAM Only"| Cloud
```

*   **Frontend ([src/](src/)):** Angular 22 standalone components with reactive Signals, D3.js v7.9 force-directed graphs, native Web Speech API, pure static CSS, and sovereign WOFF2 typography (`PocketGull v4.000` & `Spark DSRP` variable font).
*   **Backend ([server.js](server.js)):** Lightweight stateless Express 5 proxy enforcing Helmet CSP headers, rate limiting, PII/clinical triage guards, local LiteRT-LM/Ollama bridges, and SSE streaming with zero disk retention.

---

## Quick Start

### Prerequisites
*   [Node.js](https://nodejs.org/) **v22+** (`>=22.0.0`, matching CI and Cloud Run Docker images)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/philgear/InsightSpark.git
cd InsightSpark
npm install --legacy-peer-deps
```

### 2. Configure Environment (Optional for Cloud)
Copy the template and add your key only if using cloud Gemini models:
```bash
cp .env.example .env.local
```
*(Chrome Built-in AI, WebGPU ONNX, Local Ollama, LiteRT-LM, and Demo Mode all run without a cloud API key.)*

### 3. Run Locally
```bash
# Terminal 1 — Express 5 stateless API proxy (http://localhost:8080)
npm start

# Terminal 2 — Angular 22 dev server (http://localhost:3000)
npm run dev
```

### 4. Verify Quality Gates
```bash
npm test            # 100 automated tests across 22 unit, safety, chaos, FHIR R4, and DPO suites
npm run lint        # ESLint verification (0 errors, 0 warnings)
npm run build       # Production Angular build with Subresource Integrity (SRI)
npm run predeploy   # Brand drift & self-healing pre-deployment verification gate
npm run test:e2e    # Playwright cross-browser E2E suite (Chromium, Firefox, WebKit)
```

---

## For Researchers & Clinicians

### 1. IRB, HIPAA & COPPA Compliance Posture
*   **Zero-Data Retention Backend:** [server.js](server.js) is 100% stateless — no databases, prompt logs, or health queries are written to disk.
*   **Client-Side Safe Harbor Shield:** Deterministic PII/PHI scanning and one-click auto-tidying run strictly inside the browser before any network dispatch.
*   **Clinical Triage Circuit-Breaker:** Separates acute emergencies (surfacing calm 911 / 988 actions) from ongoing recovery reflections without punitive lockouts.
*   **Local Sovereignty:** Saved insights and care plans reside exclusively in the participant's browser `localStorage`.

### 2. Provenance & ORCID Integration
Connecting your ORCID public OAuth 2.0 record signs exported care plans, action plans, and DPO datasets with your verified ORCID iD ([Phil Gear `0009-0008-1372-5381`](https://orcid.org/0009-0008-1372-5381)).

### 3. How to Cite
A machine-readable [CITATION.cff](CITATION.cff) is included for GitHub's **"Cite this repository"** button.

**APA 7th Edition:**
> Gear, P. (2026). *Pivot & Pulse (InsightSpark): A Lateral Thinking Workbench, Intergenerational Care Planner, and Healthcare AI Alignment Dataset* (Version 2.2.0) [Computer software]. Apache-2.0. https://github.com/philgear/InsightSpark

**BibTeX:**
```bibtex
@software{gear2026pivotpulse,
  author       = {Gear, Phil},
  title        = {{Pivot \& Pulse (InsightSpark): A Lateral Thinking Workbench, Intergenerational Care Planner, and Healthcare AI Alignment Dataset}},
  year         = {2026},
  month        = {12},
  version      = {2.2.0},
  license      = {Apache-2.0},
  url          = {https://github.com/philgear/InsightSpark},
  orcid        = {https://orcid.org/0009-0008-1372-5381}
}
```

---

## License, Attribution & Safety Notice

*   **License:** Licensed under the [Apache License 2.0](LICENSE). See [SECURITY.md](SECURITY.md), [PRIVACY.md](PRIVACY.md), [TERMS.md](TERMS.md), and [CONTRIBUTING.md](CONTRIBUTING.md).
*   **Core System & Typography:** Designed by **Phil Gear**.
*   **AI Engines:** Powered by **Google Gemini** & **Google Gemma** (cloud, LiteRT-LM, Ollama, and ONNX WebGPU).
*   **Methodological Inspiration:**
    *   Lateral Thinking inspired by **[Edward de Bono](https://en.wikipedia.org/wiki/Edward_de_Bono)** ([debono.com](https://www.debono.com)).
    *   Positive Psychology & PERMA+H inspired by **[Dr. Martin E.P. Seligman](https://en.wikipedia.org/wiki/Martin_Seligman)** and the UPenn Positive Psychology Center — see the **[Foundations of Positive Psychology Specialization on Coursera](https://www.coursera.org/specializations/positivepsychology)** (and Course 1: *[Positive Psychology: Martin E. P. Seligman's Visionary Science](https://www.coursera.org/learn/positive-psychology-visionary-science)*).
    *   Universal Systems Thinking (DSRP) inspired by **[Drs. Derek & Laura Cabrera](https://www.cabreraresearch.org/)** (Cornell University / Cabrera Research Lab).
*   **Academic Non-Affiliation Notice:** Pivot & Pulse is an independent, open-source educational and cognitive research workbench. It is not affiliated with, sponsored by, or endorsed by Cabrera Research Lab, Systems Thinking Standards Institute (STSI), Cornell University, or De Bono Thinking Systems. Citations to scholarly literature are provided for educational attribution under Fair Use.
*   **Registered Trademarks:** HL7®, HEALTH LEVEL SEVEN®, and FHIR® are registered trademarks of Health Level Seven International and use does not constitute endorsement by HL7. Google, Gemini, and Gemma are trademarks of Google LLC. Llama is a trademark of Meta Platforms, Inc.
*   **Clinical Decision Support & Life-Safety Notice:** Pivot & Pulse is not a medical device (SaMD) and does not provide medical diagnosis, clinical treatment, or prescription therapy. Always consult qualified healthcare providers. In an acute emergency, call **911** immediately or call/text the **988 Suicide & Crisis Lifeline**.

---

<div align="center">

*"I often go into thrift stores to read their books.*
*I discovered this one on the shelf, bought it, and flipped through it.*
*Still have it.. still haven't read it fully."*

— **Phil Gear**, on finding Edward de Bono's book and the spark that became this project.

</div>
