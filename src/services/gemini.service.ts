import { Injectable, signal, computed } from '@angular/core';
import { CreativeStrategy, InsightItem, InsightResult, SavedInsight, CarePlan, StructuredProblem, CreativePlan, SavedItem, STRATEGIES } from '../models/creative-types';
import { STARTER_SCENARIOS, StarterScenario } from '../models/starter-scenarios';
import { StrategySelection, DebateEntry, RefinedInsight, AgenticResult, AgenticPhase } from '../models/agent-types';
import { BrandDriftCalibratorService } from './brand-drift-calibrator.service';
import {
  TokenUsageReceipt,
  SessionCostSummary,
  summarizeSessionUsage,
  estimateTokensFromText,
  estimateUsageCostUsd,
  resolveModelPricing,
} from '../utils/cost-model';
import {
  BrowserWebGpuEngine,
  WebGpuLoadProgress,
  WebGpuModelKey,
  WEBGPU_MODEL_CATALOG,
} from '../utils/webgpu-engine';
import { parse } from 'partial-json';

function getStoredApiKey(): string {
  let value = localStorage.getItem('spark_cfg_val');
  if (!value) {
    const oldKey = localStorage.getItem('user_gemini_api_key');
    if (oldKey) {
      value = oldKey === 'demo-key-active' ? oldKey : btoa(oldKey);
      localStorage.setItem('spark_cfg_val', value);
      localStorage.removeItem('user_gemini_api_key');
    }
  }
  if (!value) return '';
  try {
    if (['demo-key-active', 'chrome-on-device-builtin', 'local-ollama-active', 'webgpu-active', 'server-hosted-pass'].includes(value)) {
      return value;
    }
    return atob(value);
  } catch {
    return value;
  }
}

export class ApiRetryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiRetryError';
  }
}

@Injectable({
  providedIn: 'root'
})
export class GeminiService {
  // Caching Maps to store promises, preventing duplicate API calls for the same request.
  private insightCache = new Map<string, Promise<InsightResult[]>>();
  private structureCache = new Map<string, Promise<StructuredProblem>>();
  private carePlanCache = new Map<string, Promise<CarePlan>>();
  private creativePlanCache = new Map<string, Promise<CreativePlan>>();
  private readonly brandCalibrator = new BrandDriftCalibratorService();

  private getAuthHeaders(headers: Record<string, string> = {}): Record<string, string> {
    const userApiKey = getStoredApiKey();
    const authHeaders = { ...headers };
    if (userApiKey && !['demo-key-active', 'chrome-on-device-builtin', 'local-ollama-active', 'webgpu-active', 'server-hosted-pass'].includes(userApiKey)) {
      authHeaders['x-gemini-api-key'] = userApiKey;
    }
    const userModel = localStorage.getItem('spark_model_val') || localStorage.getItem('user_gemini_model');
    if (userModel) {
      authHeaders['x-gemini-model'] = userModel;
    }
    const customOllamaHost = localStorage.getItem('spark_ollama_host');
    if (customOllamaHost) {
      authHeaders['x-ollama-host'] = customOllamaHost;
    }
    const userLang = localStorage.getItem('spark_lang_val') || localStorage.getItem('user_target_language');
    if (userLang) {
      authHeaders['x-target-language'] = userLang;
    }
    const userTemp = localStorage.getItem('spark_temp_val');
    if (userTemp !== null && userTemp !== undefined && userTemp !== '') {
      authHeaders['x-gemini-temperature'] = userTemp;
    }
    const userThinkingLevel = localStorage.getItem('spark_thinking_level');
    if (userThinkingLevel) {
      authHeaders['x-gemini-thinking-level'] = userThinkingLevel;
    }
    const userThinking = localStorage.getItem('spark_thinking_budget');
    if (userThinking !== null && userThinking !== undefined && userThinking !== '') {
      authHeaders['x-gemini-thinking-budget'] = userThinking;
    }
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('spark_triage_acknowledged') === 'true') {
      authHeaders['x-triage-acknowledged'] = 'true';
    }
    const brandSteering = localStorage.getItem('spark_brand_steering');
    if (brandSteering) {
      authHeaders['x-brand-steering'] = brandSteering;
    }
    const synergyBridge = localStorage.getItem('spark_synergy_bridge');
    if (synergyBridge) {
      authHeaders['x-synergy-bridge'] = synergyBridge;
    }
    for (const [key, val] of Object.entries(authHeaders)) {
      if (typeof val === 'string') {
        authHeaders[key] = val
          .replace(/[·•]/g, '*')
          .replace(/[—–]/g, '-')
          .replace(/[→]/g, '->')
          .replace(/[↔]/g, '<->')
          .replace(/[“”]/g, '"')
          .replace(/[‘’]/g, "'")
          .replace(/[^\x20-\x7E]/g, '');
      }
    }
    return authHeaders;
  }

  // Chaos Simulation Configuration
  public simulatedFailureType: '429' | '500' | 'drop' | null = null;
  public simulatedFailureBehavior: 'transient' | 'permanent' = 'transient';
  public readonly fallbackNotice = signal<string | null>(null);

  // Stateless In-Memory Session Token & Cost Telemetry (zero disk/cloud retention)
  public readonly sessionUsageEntries = signal<TokenUsageReceipt[]>([]);
  public readonly sessionCostSummary = computed<SessionCostSummary>(() =>
    summarizeSessionUsage(this.sessionUsageEntries())
  );

  // Lazy In-Browser WebGPU Engine (Transformers.js ONNX runtime; zero initial bundle weight)
  private readonly webGpuEngine = new BrowserWebGpuEngine();
  public readonly webGpuProgress = signal<WebGpuLoadProgress | null>(null);
  public readonly webGpuReadyModel = signal<WebGpuModelKey | null>(null);

  public getSelectedWebGpuModelKey(): WebGpuModelKey {
    try {
      if (typeof localStorage === 'undefined') return 'smollm3-3b';
      const explicit = localStorage.getItem('spark_webgpu_model');
      if (explicit && explicit in WEBGPU_MODEL_CATALOG) {
        return explicit as WebGpuModelKey;
      }
      const selectedModel = localStorage.getItem('spark_model_val') || '';
      if (selectedModel.startsWith('webgpu:')) {
        const key = selectedModel.slice('webgpu:'.length);
        if (key in WEBGPU_MODEL_CATALOG) {
          return key as WebGpuModelKey;
        }
      }
    } catch {
      // Ignore storage access restrictions
    }
    return 'smollm3-3b';
  }

  public setSelectedWebGpuModelKey(key: WebGpuModelKey): void {
    if (!(key in WEBGPU_MODEL_CATALOG)) return;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('spark_webgpu_model', key);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }

  public async preloadWebGpuModel(key?: WebGpuModelKey): Promise<boolean> {
    const targetKey = key ?? this.getSelectedWebGpuModelKey();
    this.setSelectedWebGpuModelKey(targetKey);
    try {
      await this.webGpuEngine.loadModel(targetKey, (progress) => {
        this.webGpuProgress.set(progress);
      });
      this.webGpuReadyModel.set(targetKey);
      return true;
    } catch {
      return false;
    }
  }

  public recordUsageReceipt(entry: TokenUsageReceipt): void {
    if (!entry || typeof entry !== 'object') return;
    this.sessionUsageEntries.update((prev) => {
      const next = [...prev, entry];
      return next.length > 100 ? next.slice(-100) : next;
    });
  }

  public clearSessionUsage(): void {
    this.sessionUsageEntries.set([]);
  }

  private recordUsageFromHeaders(response: Response, fallbackEndpoint: string): void {
    try {
      const raw = response?.headers?.get?.('x-token-usage');
      if (!raw) return;
      const parsed = JSON.parse(raw) as TokenUsageReceipt;
      if (parsed && typeof parsed === 'object') {
        this.recordUsageReceipt({
          ...parsed,
          endpoint: parsed.endpoint || fallbackEndpoint,
        });
      }
    } catch {
      // Ignore malformed usage header
    }
  }

  private recordLocalUsage(
    endpoint: string,
    model: string,
    billingSource: 'on-device' | 'demo',
    inputText: string,
    outputText: string,
    callCount = 1
  ): void {
    const inputTokens = estimateTokensFromText(inputText);
    const outputTokens = estimateTokensFromText(outputText);
    const pricing = resolveModelPricing(model);
    this.recordUsageReceipt({
      endpoint,
      model,
      billingSource,
      billingTier: pricing.billingTier,
      inputTokens,
      outputTokens,
      thoughtTokens: 0,
      cachedTokens: 0,
      totalTokens: inputTokens + outputTokens,
      estimatedCostUsd: estimateUsageCostUsd(model, { inputTokens, outputTokens }),
      estimated: true,
      callCount,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Clears all caches. Called when starting a new session.
   */
  public clearCache(): void {
    this.insightCache.clear();
    this.structureCache.clear();
    this.carePlanCache.clear();
    this.creativePlanCache.clear();
    this.fallbackNotice.set(null);
  }

  private setEdgeFallbackNotice(customMessage?: string, error?: unknown): void {
    if (customMessage) {
      this.fallbackNotice.set(customMessage);
      return;
    }
    if (this.isStaticEdgeError(error)) {
      this.fallbackNotice.set(
        'On-Device Static Mode active — running 100% locally in your browser with zero cloud calls. Switch to Chrome Gemini Nano, WebGPU ONNX, or Local Ollama for live models.'
      );
      return;
    }
    this.fallbackNotice.set(
      'Cloud API is currently unavailable (503) — displaying domain-aware offline synthesis. Switch to Chrome Gemini Nano, Google LiteRT-LM, or Local Ollama.'
    );
  }

  private matchesScenario(problem: string, sc: StarterScenario): boolean {
    if (sc.prompt === problem) return true;
    const pLower = problem.toLowerCase();
    if (pLower.includes(sc.title.toLowerCase())) return true;
    const escapedCat = sc.category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escapedCat}\\b`, 'i').test(problem);
  }

  /**
   * Wraps an async API call with retry logic using exponential backoff.
   */
  private async _withRetries<T>(apiCall: () => Promise<T>, maxRetries = 2, initialDelay = 1000): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        if (this.simulatedFailureType) {
          const isTransient = this.simulatedFailureBehavior === 'transient';
          const shouldFail = !isTransient || (isTransient && attempt < 2);

          if (shouldFail) {
            if (this.simulatedFailureType === '429') {
              throw new Error('Server returned 429 Too Many Requests (Simulated Chaos)');
            } else if (this.simulatedFailureType === '500') {
              throw new Error('Server returned 500 Internal Server Error (Simulated Chaos)');
            } else if (this.simulatedFailureType === 'drop') {
              throw new Error('TypeError: Failed to fetch (Simulated Chaos Connection Drop)');
            }
          }
        }
        return await apiCall();
      } catch (error) {
        const errMessage = (error as Error).message || '';
        
        // Fail fast on specific API key, billing cap, validation, or static-edge 502/503/504 issues
        if (
          errMessage.includes('monthly spending cap') ||
          errMessage.includes('API key') ||
          errMessage.includes('not valid') ||
          errMessage.includes('Billing') ||
          errMessage.includes('Server returned 503') ||
          errMessage.includes('Server returned 502') ||
          errMessage.includes('Server returned 504') ||
          errMessage.includes('Server returned 404') ||
          errMessage.includes('Server returned 405') ||
          errMessage.includes('not found') ||
          errMessage.includes('Privacy Note') ||
          errMessage.includes('Safety Note') ||
          errMessage.includes('Civic Neutrality') ||
          errMessage.includes('Local Ollama error')
        ) {
          throw new ApiRetryError(errMessage);
        }

        attempt++;
        if (attempt > maxRetries) {
          console.error(`API call failed after ${maxRetries + 1} attempts.`, error);
          throw new ApiRetryError(errMessage ? `failed after multiple attempts: ${errMessage}` : `The request failed after multiple attempts due to a network or server issue. Please check your connection and try again.`);
        }
        
        const delay = initialDelay * Math.pow(2, attempt - 1);
        console.warn(`API call failed on attempt ${attempt}. Retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  private isStaticEdgeError(error: unknown): boolean {
    if (this.simulatedFailureType !== null) return false;
    const msg = (error as Error)?.message || '';
    return (
      msg.includes('Server returned 404') ||
      msg.includes('Server returned 405') ||
      msg.includes('404 Not Found') ||
      msg.includes('405 Method Not Allowed')
    );
  }

  private isEdgeUnavailableError(error: unknown): boolean {
    if (this.simulatedFailureType !== null) return false;
    if (this.isStaticEdgeError(error)) return true;
    const msg = (error as Error)?.message || '';
    return (
      msg.includes('Server returned 503') ||
      msg.includes('Server returned 502') ||
      msg.includes('Server returned 504') ||
      msg.includes('503 Service Unavailable') ||
      msg.includes('502 Bad Gateway') ||
      msg.includes('504 Gateway Timeout')
    );
  }

  private extractTopicFocus(problem: string): string {
    const cleaned = problem
      .trim()
      .replace(/^(?:how\s+(?:can|do|might|to)\s+(?:we|i|you|a\s+family|a\s+community)?\s*)/i, '')
      .replace(/^(?:help\s+(?:me|us|my)\s+)/i, '')
      .replace(/[?.!]+$/, '')
      .trim();
    if (!cleaned) return 'daily community and household vitality';
    return cleaned.length > 72 ? `${cleaned.slice(0, 69).trim()}...` : cleaned;
  }

  private extractConciseTitle(problem: string): string {
    const stop = new Set([
      'how', 'can', 'we', 'the', 'and', 'for', 'with', 'that', 'this', 'from',
      'into', 'while', 'during', 'without', 'our', 'their', 'your', 'help', 'make',
      'more', 'less', 'when', 'where', 'what', 'who', 'why', 'are', 'was', 'were'
    ]);
    const words = problem
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stop.has(w.toLowerCase()));
    if (words.length === 0) return 'Adaptive Resilience & Flow';
    return words
      .slice(0, 4)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');
  }

  private getDemoStructuredProblem(problem: string): StructuredProblem {
    const matched = STARTER_SCENARIOS.find(s => this.matchesScenario(problem, s));
    if (matched && matched.domainContext) {
      return {
        title: matched.title,
        condition: `Active Vitality & ${matched.categoryLabel}`,
        goal: matched.gist,
        barriers: [
          "Fear of fatigue or overexertion during active sessions",
          "Need for ergonomic adaptations and safe seated stations",
          "Protecting caregiver stamina and scheduled weekly respite"
        ],
        dsrp: {
          identityDistinctions: matched.domainContext.identityAssets,
          systemicEcosystem: matched.domainContext.ecosystem,
          relationalBridge: matched.domainContext.relational,
          triadPerspectives: matched.domainContext.perspectives
        }
      };
    }
    const isHipOrGardenDefault =
      !problem.trim() ||
      /\b(?:hip|fracture|knee|garden(?:ing|er)?|grandma|grandmother)\b/i.test(problem);
    if (isHipOrGardenDefault) {
      return {
        title: "Hip Recovery & Gardening Connection",
        condition: "Post-hip fracture recovery",
        goal: "Safely rebuild mobility and maintain emotional well-being through modified gardening activities.",
        barriers: [
          "Fear of falling or re-injury",
          "Inability to bend down or lift heavy watering cans",
          "Fatigue and limited standing tolerance"
        ],
        dsrp: {
          identityDistinctions: "Lifelong master gardener and community mentor — 100% unaffected passion for botany, propagation, and seed catalog curation to fuel rehabilitation.",
          systemicEcosystem: "Circadian pacing: morning hip stiffness mitigated by 10-minute warm compress + chamomile tea, balancing parasympathetic vagal tone and protecting restorative deep sleep architecture.",
          relationalBridge: "Granddaughter assists with elevated potting bench soil transfers; spouse handles heavy watering cans, breaking the isolation-pain-immobility feedback loop.",
          triadPerspectives: "Clinician (biomechanical hip precautions & gradual weight bearing) + Patient (morning apprehension and fear of falling) + Future Self (walking kneeling-free in the summer sunflower garden in 6 months)."
        }
      };
    }

    const focus = this.extractTopicFocus(problem);
    const title = this.extractConciseTitle(problem);
    return {
      title,
      condition: `Whole-person adaptation for ${focus}`,
      goal: `Build a low-friction, dignity-first daily rhythm around ${focus} that protects physical energy, personal agency, and family respite.`,
      barriers: [
        `Cognitive or physical fatigue spikes during peak transitions in ${focus}`,
        "Environmental friction when tools, seating, or handoffs require extra setup steps",
        "Single-person coordination overload without a scheduled 3-hour weekly respite handoff"
      ],
      dsrp: {
        identityDistinctions: `The person is not the bottleneck: preserve core identity as a skilled mentor, creative problem-solver, and master gardener of their own daily craft while adapting ${focus}.`,
        systemicEcosystem: `Circadian and autonomic pacing around ${focus}: pair active 15-minute windows with calm diaphragmatic breathing to steady parasympathetic vagal tone and safeguard restorative deep sleep architecture.`,
        relationalBridge: `Distribute micro-tasks across family and trusted neighbors so shared 10-minute rituals break the isolation-fatigue-avoidance feedback loop and protect primary caregiver respite.`,
        triadPerspectives: `Clinician (ergonomic safety boundaries & sustainable pacing) + Participant (reducing daily friction & preserving autonomy in ${focus}) + Future Self (thriving confidently 6 months out with effortless daily flow).`
      }
    };
  }

  async structureHealthGoal(problem: string, image?: { mimeType: string; data: string }): Promise<StructuredProblem> {
    if (this.isDemoMode()) {
      const demoStructured = this.getDemoStructuredProblem(problem);
      this.recordLocalUsage('/api/structure', 'demo', 'demo', problem, JSON.stringify(demoStructured));
      return demoStructured;
    }
    this.fallbackNotice.set(null);
    const cacheKey = problem.trim() + (image ? `|img:${image.data.substring(0, 32)}` : '');
    if (this.structureCache.has(cacheKey)) {
        return this.structureCache.get(cacheKey)!;
    }

    const promise = this._structureHealthGoal(problem, image);
    this.structureCache.set(cacheKey, promise);
    return promise;
  }

  private async _structureHealthGoal(problem: string, image?: { mimeType: string; data: string }): Promise<StructuredProblem> {
    try {
      return await this._withRetries(async () => {
        const response = await fetch('/api/structure', {
          method: 'POST',
          headers: this.getAuthHeaders({
            'Content-Type': 'application/json'
          }),
          body: JSON.stringify({ problem, image })
        });

        if (!response.ok) {
          let errorMsg = `Server returned ${response.status} ${response.statusText}`;
          try {
            const errData = await response.json();
            if (errData && errData.error) errorMsg = errData.error;
          } catch {
            // Ignore error parsing, fall back to default msg
          }
          throw new Error(errorMsg);
        }

        this.recordUsageFromHeaders(response, '/api/structure');
        return response.json();
      });
    } catch (error) {
      if (this.isEdgeUnavailableError(error)) {
        console.warn('Static/edge fallback active; using local client-side structured synthesis.');
        this.setEdgeFallbackNotice(undefined, error);
        return this.getDemoStructuredProblem(problem);
      }
      throw error;
    }
  }

  private generateInsightCacheKey(problem: string, strategies: CreativeStrategy[], mode: 'creative' | 'care', gist?: string, healthSnapshot?: string, image?: { mimeType: string; data: string }): string {
    const strategyIds = strategies.map(s => s.id).sort().join(',');
    return `${problem.trim()}|${strategyIds}|${mode}|${gist?.trim() || ''}|${healthSnapshot?.trim() || ''}|${image ? image.data.substring(0, 32) : ''}`;
  }

  async generateInsights(
    problem: string, 
    strategies: CreativeStrategy[], 
    mode: 'creative' | 'care', 
    gist?: string, 
    healthSnapshot?: string,
    onUpdate?: (partial: InsightResult[]) => void,
    image?: { mimeType: string; data: string }
  ): Promise<InsightResult[]> {
    if (!problem.trim()) return [];
    if (this.isDemoMode()) {
      this.fallbackNotice.set(null);
      const mockData = this.getMockInsights(problem, strategies, mode);
      this.recordLocalUsage('/api/insights', 'demo', 'demo', problem, JSON.stringify(mockData));
      if (onUpdate) {
        setTimeout(() => onUpdate(mockData), 600);
      }
      return mockData;
    }
    this.fallbackNotice.set(null);
    
    const cacheKey = this.generateInsightCacheKey(problem, strategies, mode, gist, healthSnapshot, image);
    if (this.insightCache.has(cacheKey)) {
        return this.insightCache.get(cacheKey)!;
    }

    const promise = this._generateInsights(problem, strategies, mode, gist, healthSnapshot, onUpdate, image);
    this.insightCache.set(cacheKey, promise);
    return promise;
  }
  
  private async _generateInsights(
    problem: string, 
    strategies: CreativeStrategy[], 
    mode: 'creative' | 'care', 
    gist?: string, 
    healthSnapshot?: string,
    onUpdate?: (partial: InsightResult[]) => void,
    image?: { mimeType: string; data: string }
  ): Promise<InsightResult[]> {
    try {
      const results = await this._withRetries(async () => {
        const selectedModel = localStorage.getItem('spark_model_val') || localStorage.getItem('user_gemini_model');
        const storedCfg = getStoredApiKey();
        const isWebGpuSelected = Boolean(
          selectedModel?.startsWith('webgpu:') ||
          ((selectedModel === 'on-device-nano' || selectedModel === 'window.ai') && storedCfg === 'webgpu-active')
        );
        const isLocalBrowserModel =
          isWebGpuSelected || selectedModel === 'on-device-nano' || selectedModel === 'window.ai';

        const buildLocalPromptText = () => {
          const strategyList = strategies
            .map(s => {
              const sName = mode === 'care' ? (s.careModeName || s.name) : s.name;
              const sDesc = mode === 'care' ? (s.careModeDescription || s.description) : s.description;
              return `- Strategy: "${sName}" — ${sDesc}`;
            })
            .join('\n');
          const gistContext = gist ? `Guiding Perspective: "${gist}"\n\n` : '';
          const snapshotContext = healthSnapshot ? `Health Snapshot: ${healthSnapshot}\n\n` : '';
          return `${gistContext}${snapshotContext}Problem: "${problem}"\n\nStrategies:\n${strategyList}\n\nProvide 2 specific, practical, real-world insights per strategy that someone can realistically do this week. Output valid JSON array only.`;
        };
        const localSystemPrompt =
          mode === 'care'
            ? 'You are a compassionate, HIPAA-compliant care support partner grounded in PERMA+H positive psychology. Provide specific, practical, everyday insights (not generic clichés and not unrealistic gimmicks) in valid JSON array format matching schema: [{"strategyName": string, "insights": [{"text": string, "influence": string}]}].'
            : 'You are a practical lateral thinking partner. Provide specific, realistic, doable insights (avoiding vague clichés and avoiding sci-fi gimmicks) in valid JSON array format matching schema: [{"strategyName": string, "insights": [{"text": string}]}].';

        // On-device execution branch 1: Chrome Built-in AI (Gemini Nano via globalThis.LanguageModel or legacy window.ai)
        if (
          !isWebGpuSelected &&
          isLocalBrowserModel &&
          this.hasChromeBuiltInAiSurface()
        ) {
          try {
            const promptText = buildLocalPromptText();
            const session = await this.createChromeBuiltInAiSession(localSystemPrompt);
            if (session) {
              const fullResponse = await session.prompt(promptText);
              session.destroy?.();

              const cleaned = this.cleanJsonBuffer(fullResponse);
              const parsed = parse(cleaned);
              const extracted = this.extractInsightResults(parsed, strategies, mode);
              if (extracted.length > 0) {
                this.recordLocalUsage('/api/insights', 'on-device-nano', 'on-device', promptText, fullResponse);
                if (onUpdate) onUpdate(extracted);
                return extracted;
              }
            }
          } catch (nanoErr) {
            console.warn('Chrome Built-in AI execution error, falling back:', nanoErr);
          }
        }

        // On-device execution branch 2: Lazy Transformers.js WebGPU Runtime (SmolLM3 / Gemma 4 E2B / MedGemma)
        if (isLocalBrowserModel) {
          try {
            const gpuCheck = await this.webGpuEngine.checkWebGpuSupport();
            if (gpuCheck.supported) {
              const webGpuKey = this.getSelectedWebGpuModelKey();
              const spec = WEBGPU_MODEL_CATALOG[webGpuKey];
              const promptText = buildLocalPromptText();
              const fullResponse = await this.webGpuEngine.generateText(localSystemPrompt, promptText, {
                modelKey: webGpuKey,
                onProgress: (progress) => this.webGpuProgress.set(progress),
              });
              const cleaned = this.cleanJsonBuffer(fullResponse);
              const parsed = parse(cleaned);
              const extracted = this.extractInsightResults(parsed, strategies, mode);
              if (extracted.length > 0) {
                this.webGpuReadyModel.set(webGpuKey);
                this.recordLocalUsage('/api/insights', `webgpu:${spec.hfModelId}`, 'on-device', promptText, fullResponse);
                if (onUpdate) onUpdate(extracted);
                return extracted;
              }
            }
          } catch (webGpuErr) {
            console.warn('Transformers.js WebGPU execution error, falling back to server pipeline:', webGpuErr);
          }
        }

        const response = await fetch('/api/insights', {
          method: 'POST',
          headers: this.getAuthHeaders({
            'Content-Type': 'application/json'
          }),
          body: JSON.stringify({
            problem,
            strategies,
            mode,
            gist,
            healthSnapshot,
            image
          })
        });

        if (!response.ok) {
          let errorMsg = `Server returned ${response.status} ${response.statusText}`;
          try {
            const errData = await response.json();
            if (errData && errData.error) errorMsg = errData.error;
          } catch {
            // Ignore error parsing, fall back to default msg
          }
          throw new Error(errorMsg);
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error("Response body is not readable");

        const decoder = new TextDecoder();
        let sseBuffer = '';
        let buffer = '';
        let finalResults: InsightResult[] = [];

        const processSseLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) return;
          const dataStr = line.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') return;

          let data: { text?: string; error?: string; usage?: TokenUsageReceipt };
          try {
            data = JSON.parse(dataStr);
          } catch {
            return;
          }

          if (data?.error) {
            throw new Error(data.error);
          }

          if (data?.usage) {
            this.recordUsageReceipt(data.usage);
          }

          if (data?.text) {
            buffer += data.text;
            if (onUpdate) {
              try {
                const cleaned = this.cleanJsonBuffer(buffer);
                const partial = parse(cleaned);
                const normalizedResults = this.extractInsightResults(partial, strategies, mode);
                if (normalizedResults.length > 0) {
                  finalResults = normalizedResults;
                  onUpdate(normalizedResults);
                }
              } catch {
                // Ignore partial parse errors, wait for next chunk
              }
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          sseBuffer += decoder.decode(value, { stream: true });
          const lines = sseBuffer.split(/\r?\n/);
          sseBuffer = lines.pop() ?? '';

          for (const line of lines) {
            processSseLine(line);
          }
        }
        sseBuffer += decoder.decode();
        if (sseBuffer.trim()) {
          processSseLine(sseBuffer);
        }

        // Final parsing attempt to ensure we get everything if onUpdate wasn't called on the last chunk
        try {
           const cleaned = this.cleanJsonBuffer(buffer);
           const finalParsed = parse(cleaned);
           const normalizedResults = this.extractInsightResults(finalParsed, strategies, mode);
           if (normalizedResults.length > 0) {
             finalResults = normalizedResults;
           }
        } catch(e) {
           console.error("Final parse failed", e);
        }

        if (finalResults.length === 0 && buffer.trim().length > 0) {
          const trimmedBuf = buffer.trim();
          const looksLikeJson = /^([{[]|```)/.test(trimmedBuf);
          if (!looksLikeJson) {
            const lines = trimmedBuf
              .split('\n')
              .map(l => l.trim().replace(/^[-*•\d.]+\s*/, ''))
              .filter(l => l.length > 10 && !/^[[\]{},]+$/.test(l) && !/^"[^"]+"\s*:/.test(l));
            if (lines.length > 0) {
              const fallbackStrategyName = strategies[0]
                ? (mode === 'care' ? strategies[0].careModeName || strategies[0].name : strategies[0].name)
                : 'Synthesized Insight';
              finalResults = [{
                strategyName: fallbackStrategyName,
                insights: lines.slice(0, 3).map(text => ({ text }))
              }];
              if (onUpdate) onUpdate(finalResults);
            }
          }
        }

        if (finalResults.length === 0) {
          throw new Error('The AI returned an empty or unreadable response. Please retry or switch AI engine.');
        }

        return finalResults;
      });
      return results;
    } catch (error) {
      if (this.isEdgeUnavailableError(error)) {
        // Cascade 1: Try live on-device Chrome Gemini Nano (LanguageModel or legacy window.ai) before static templates
        if (this.hasChromeBuiltInAiSurface()) {
          try {
            const stratNames = strategies.map(s => s.name).join(', ');
            const sysPrompt = mode === 'care'
              ? 'You are a compassionate, HIPAA-compliant care support partner grounded in PERMA+H positive psychology. Return valid JSON array: [{"strategyName": string, "insights": [{"text": string, "influence": string}]}].'
              : 'You are a lateral thinking partner. For each lens, produce concrete structural artifacts (physical mechanism, governance rule, or failure-mode mitigation) without echoing the prompt verbatim. Return valid JSON array: [{"strategyName": string, "insights": [{"text": string}]}].';
            const session = await this.createChromeBuiltInAiSession(sysPrompt);
            if (session) {
              const rawNano = await session.prompt(`Challenge: ${problem}\nLenses: ${stratNames}\nGenerate 2 concise, concrete insights per lens as a JSON array.`);
              session.destroy?.();
              const parsedNano = this.extractInsightResults(parse(this.cleanJsonBuffer(rawNano)), strategies, mode);
              if (parsedNano.length > 0) {
                this.setEdgeFallbackNotice(
                  this.isStaticEdgeError(error)
                    ? 'On-Device Static Mode — synthesized live on-device via Chrome Gemini Nano.'
                    : 'Cloud API unavailable (503) — synthesized live on-device via Chrome Gemini Nano.'
                );
                if (onUpdate) onUpdate(parsedNano);
                return parsedNano;
              }
            }
          } catch (nanoErr) {
            console.warn('Chrome Gemini Nano fallback unavailable; continuing to domain-aware offline synthesis:', nanoErr);
          }
        }

        console.warn('Static/edge fallback active; using domain-aware client-side insight synthesis.');
        this.setEdgeFallbackNotice(undefined, error);
        const fallbackData = this.getMockInsights(problem, strategies, mode);
        if (onUpdate) {
          onUpdate(fallbackData);
        }
        return fallbackData;
      }
      console.error(`Failed to generate insights for problem: '${problem}'`, error);
      const errMsg = (error as Error).message || "Failed to generate any insights. Please check your connection or try again.";
      throw new Error(errMsg, { cause: error });
    }
  }

  private cleanJsonBuffer(buf: string): string {
    let cleaned = buf.trim();
    if (cleaned.startsWith('```json')) {
      cleaned = cleaned.replace(/^```json\s*/i, '');
    } else if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```\s*/, '');
    }
    if (cleaned.endsWith('```')) {
      cleaned = cleaned.replace(/\s*```$/, '');
    }
    const firstBrace = cleaned.search(/[{[]/);
    if (firstBrace > 0) {
      cleaned = cleaned.slice(firstBrace);
    }
    return cleaned;
  }

  private extractInsightResults(parsed: unknown, strategies: CreativeStrategy[], mode: 'creative' | 'care'): InsightResult[] {
    if (!parsed) return [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let rawList: any[] = [];
    if (Array.isArray(parsed)) {
      rawList = parsed;
    } else if (typeof parsed === 'object' && parsed !== null) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const obj = parsed as Record<string, any>;
      if (obj['strategyName'] && Array.isArray(obj['insights'])) {
        rawList = [obj];
      } else if (Array.isArray(obj['insights'])) {
        const looksLikeStrategyGroups = obj['insights'].some(
          (item: unknown) => item && typeof item === 'object' && ('strategyName' in item || 'insights' in item)
        );
        if (looksLikeStrategyGroups) {
          rawList = obj['insights'];
        } else {
          const defaultStrategyName = strategies[0]
            ? (mode === 'care' ? strategies[0].careModeName || strategies[0].name : strategies[0].name)
            : 'Insight';
          rawList = [{ strategyName: defaultStrategyName, insights: obj['insights'] }];
        }
      } else if (Array.isArray(obj['strategies'])) {
        rawList = obj['strategies'];
      } else if (Array.isArray(obj['results'])) {
        rawList = obj['results'];
      } else if (Array.isArray(obj['data'])) {
        rawList = obj['data'];
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const extractedFromEntries: any[] = [];
        for (const [key, val] of Object.entries(obj)) {
          if (Array.isArray(val)) {
            const hasStrategyGroups = val.some(
              (item) => item && typeof item === 'object' && ('strategyName' in item || 'insights' in item)
            );
            if (hasStrategyGroups) {
              for (const item of val) {
                if (item && typeof item === 'object') {
                  if (!item.strategyName) item.strategyName = key;
                  extractedFromEntries.push(item);
                }
              }
            } else if (val.length > 0) {
              extractedFromEntries.push({ strategyName: key, insights: val });
            }
          } else if (val && typeof val === 'object') {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const item = val as Record<string, any>;
            if (!item['strategyName']) item['strategyName'] = key;
            extractedFromEntries.push(item);
          }
        }
        if (extractedFromEntries.length > 0) {
          rawList = extractedFromEntries;
        }
      }
    }

    if (!Array.isArray(rawList)) return [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const normalizeInsightItem = (ins: any): InsightItem | null => {
      if (typeof ins === 'string') {
        const trimmed = ins.trim();
        return trimmed ? { text: trimmed } : null;
      }
      if (ins && typeof ins === 'object') {
        const rawText = ins.text ?? ins.insight ?? ins.idea ?? ins.description;
        if (typeof rawText === 'string' && rawText.trim().length > 0) {
          return {
            text: rawText.trim(),
            ...(typeof ins.influence === 'string' && ins.influence.trim()
              ? { influence: ins.influence.trim() }
              : {}),
          };
        }
      }
      return null;
    };

    return rawList
      .filter(item => item && typeof item === 'object')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((result: any) => {
        const originalStrategy = strategies.find(s => {
          const sName = mode === 'care' ? s.careModeName || s.name : s.name;
          return sName.toLowerCase() === (result.strategyName || '').toLowerCase();
        });
        const finalStrategyName = originalStrategy
          ? (mode === 'care' ? (originalStrategy.careModeName || originalStrategy.name) : originalStrategy.name)
          : (result.strategyName || (strategies[0] ? (mode === 'care' ? strategies[0].careModeName || strategies[0].name : strategies[0].name) : 'Insight'));

        let normalizedInsights: InsightItem[] = [];
        if (Array.isArray(result.insights)) {
          normalizedInsights = result.insights
            .map(normalizeInsightItem)
            .filter((item: InsightItem | null): item is InsightItem => item !== null);
        } else if (typeof result.insights === 'string') {
          const item = normalizeInsightItem(result.insights);
          if (item) normalizedInsights = [item];
        } else {
          const directItem = normalizeInsightItem(result);
          if (directItem) normalizedInsights = [directItem];
        }

        return {
          strategyName: finalStrategyName,
          insights: normalizedInsights
        } as InsightResult;
      })
      .filter(group => group.insights.length > 0);
  }

  private generateCarePlanCacheKey(problem: string, insights: SavedInsight[]): string {
    const insightTexts = insights.map(i => i.text).sort().join('|');
    return `${problem.trim()}||${insightTexts}`;
  }

  private getDemoCarePlan(problem: string, insights: SavedInsight[] = []): CarePlan {
    const matched = STARTER_SCENARIOS.find(s => this.matchesScenario(problem, s));
    if (matched && matched.domainContext) {
      const savedInterventions = insights.slice(0, 3).map(i => i.text).filter(Boolean);
      return {
        personGoal: matched.gist,
        keyInterventions: savedInterventions.length >= 2 ? savedInterventions : matched.domainContext.sampleInterventions,
        monitoringPlan: [
          `Track daily engagement and flow scores during ${matched.categoryLabel} sessions.`,
          `Observe posture comfort and fatigue cues with 15-minute natural pacing intervals.`,
          `Verify caregiver weekly respite hours to guarantee protected rest.`
        ],
        guidanceAndEducation: [
          `Introduce ergonomic adaptations and seated stations to eliminate prolonged physical strain.`,
          `Prioritize connection, storytelling, and micro-mastery over speed or perfection.`,
          `Empower the person with autonomous choice over timing, partners, and activity selection.`
        ],
        positiveAchievements: [
          `Celebrate completion of the first weekly ${matched.categoryLabel} session with family.`,
          `Acknowledge successful micro-mastery without pain or exhaustion.`,
          `Recognize the multi-generational bond and joy shared across family circles.`
        ],
        recommendations: [
          `Schedule recurring sessions at the same comfortable time of day.`,
          `Maintain a dedicated, clutter-free space with accessible tools and adaptive seating.`,
          `Keep a lighthearted reflection journal capturing memorable stories, insights, or laughs.`
        ],
        transitionChecklist: [
          `Verify 72-hour safety clearance: confirm path, lighting, and seating stability.`,
          `Reconcile activity timing with medication schedules to prevent peak fatigue windows.`,
          `Establish direct contact protocol between family coordinator and clinical team.`
        ],
        respiteClosureChecklist: [
          `Schedule dedicated 3-hour weekly respite window for primary caregiver.`,
          `Confirm secondary family partner or neighbor volunteer handoff.`,
          `Check in on caregiver fatigue metrics weekly to adjust support pacing.`
        ]
      };
    }

    const isHipOrGardenDefault =
      !problem.trim() ||
      /\b(?:hip|fracture|knee|garden(?:ing|er)?|grandma|grandmother)\b/i.test(problem);
    if (isHipOrGardenDefault && insights.length === 0) {
      return {
        personGoal: "Re-engage in modified gardening activities to safely build mobility and lift mood post-hip recovery.",
        keyInterventions: [
          "Install waist-high raised garden beds to eliminate bending requirements.",
          "Perform seated planting exercises using lightweight, ergonomic hand tools.",
          "Schedule daily 10-minute supported walking segments in the garden paths with a physical therapist or helper."
        ],
        monitoringPlan: [
          "Observe pain levels and balance stability during movement.",
          "Monitor daily mood score and verbal engagement levels.",
          "Track total active standing/walking minutes in the garden."
        ],
        guidanceAndEducation: [
          "Teach the 'nose over toes' safe standing technique when rising from garden chairs.",
          "Demonstrate proper posture to prevent back strain when reaching for plants.",
          "Educate on signs of fatigue to prevent over-exertion."
        ],
        positiveAchievements: [
          "Celebrate standing for 5 continuous minutes at the raised bed.",
          "Celebrate planting the first set of indoor seedlings.",
          "Acknowledge walk to the end of the garden path and back without pain."
        ],
        recommendations: [
          "Consult physical therapy to clear specific movements before starting outdoor gardening.",
          "Purchase a lightweight watering wand to make hydration of plants easy."
        ],
        transitionChecklist: [
          "Verify 72-hour post-recovery pathway clearance: confirm walker/cane fits beside garden planter.",
          "Reconcile morning medication schedule prior to any outdoor gardening sessions.",
          "Establish direct emergency contact protocol between family coordinator and physical therapist."
        ],
        respiteClosureChecklist: [
          "Schedule dedicated 3-hour Saturday respite window for primary caregiver.",
          "Confirm secondary family member or neighbor handoff for Sunday afternoon supervision.",
          "Check in on caregiver fatigue metrics weekly to adjust support pacing."
        ]
      };
    }

    const focus = this.extractTopicFocus(problem);
    const savedInterventions = insights.slice(0, 4).map(i => i.text).filter(Boolean);
    return {
      personGoal: `Cultivate daily comfort, personal autonomy, and joyful family connection around ${focus} while safeguarding energy and caregiver respite.`,
      keyInterventions: savedInterventions.length > 0 ? savedInterventions : [
        `Set up a zero-bending, waist-high or seated station for ${focus} so every essential item is within effortless arm's reach.`,
        `Pair active 15-minute sessions with a calming acoustic or warm-lighting cue and a 5-minute seated hydration pause.`,
        `Rotate light companion tasks across two family members or trusted neighbors so the primary supporter never carries the routine alone.`
      ],
      monitoringPlan: [
        `Track comfort, energy steadiness, and morning-to-evening fatigue thresholds during ${focus}.`,
        `Observe ease of physical transitions and note which micro-adaptations spark genuine enjoyment or flow.`,
        `Verify that the primary caregiver completes at least 3.5 hours of uninterrupted weekly respite.`
      ],
      guidanceAndEducation: [
        `Use 5 minutes of slow 4-7-8 diaphragmatic breathing before active transitions to calm sympathetic guarding and steady vagal tone.`,
        `Anchor daily routines in signature strengths and personal choice—honoring the principle "Nothing About Me Without Me."`,
        `Pause 10 minutes before fatigue sets in so every session ends on a confident, energizing note.`
      ],
      positiveAchievements: [
        `Celebrate the first week of friction-free daily engagement in ${focus} without post-activity exhaustion.`,
        `Acknowledge a shared intergenerational or neighborly moment that turned a routine chore into genuine connection.`,
        `Recognize a full month of protected weekly caregiver respite handoffs completed on schedule.`
      ],
      recommendations: [
        `Keep a simple 1-page visible routine card on the refrigerator or table so any visiting helper can step in smoothly.`,
        `Review room lighting, footwear traction, and seated support heights every 30 days as confidence grows.`
      ],
      transitionChecklist: [
        `Verify 72-hour safety & ergonomic clearance: confirm clear 36-inch pathways, non-slip surfaces, and warm task lighting for ${focus}.`,
        `Medication & Circadian Alignment: schedule active moments during peak daytime alertness, avoiding post-medication drowsiness windows.`,
        `Closed-Loop Clinical & Family Handoff: post primary coordinator, backup helper, and clinician contact numbers at the main station.`
      ],
      respiteClosureChecklist: [
        `Lock in a non-negotiable 3.5-hour Saturday or Sunday respite block for the primary family caregiver.`,
        `Confirm a named secondary family partner or neighbor ally for mid-week check-in relief.`,
        `Run a 2-minute Sunday evening caregiver energy check to rebalance tasks before burnout can accumulate.`
      ]
    };
  }

  async generateCarePlan(problem: string, insights: SavedInsight[]): Promise<CarePlan> {
    if (insights.length === 0) {
      throw new Error("No insights provided to generate a care plan.");
    }
    if (this.isDemoMode()) {
      const demoCarePlan = this.getDemoCarePlan(problem, insights);
      this.recordLocalUsage('/api/care-plan', 'demo', 'demo', problem, JSON.stringify(demoCarePlan));
      return demoCarePlan;
    }
    this.fallbackNotice.set(null);
    
    const cacheKey = this.generateCarePlanCacheKey(problem, insights);
    if (this.carePlanCache.has(cacheKey)) {
        return this.carePlanCache.get(cacheKey)!;
    }

    const promise = this._generateCarePlan(problem, insights);
    this.carePlanCache.set(cacheKey, promise);
    return promise;
  }

  private async _generateCarePlan(problem: string, insights: SavedInsight[]): Promise<CarePlan> {
    try {
      return await this._withRetries(async () => {
        const response = await fetch('/api/care-plan', {
          method: 'POST',
          headers: this.getAuthHeaders({
            'Content-Type': 'application/json'
          }),
          body: JSON.stringify({
            problem,
            insights
          })
        });

        if (!response.ok) {
          let errorMsg = `Server returned ${response.status} ${response.statusText}`;
          try {
            const errData = await response.json();
            if (errData && errData.error) errorMsg = errData.error;
          } catch {
            // Ignore error parsing, fall back to default msg
          }
          throw new Error(errorMsg);
        }

        this.recordUsageFromHeaders(response, '/api/care-plan');
        return response.json();
      });
    } catch (error) {
      if (this.isEdgeUnavailableError(error)) {
        console.warn('Static/edge fallback active; using local client-side care plan synthesis.');
        this.setEdgeFallbackNotice(undefined, error);
        return this.getDemoCarePlan(problem, insights);
      }
      throw error;
    }
  }

  private generateCreativePlanCacheKey(problem: string, insights: SavedInsight[]): string {
    const insightTexts = insights.map(i => i.text).sort().join('|');
    return `${problem.trim()}||${insightTexts}`;
  }

  private getDemoCreativePlan(problem: string, insights: SavedInsight[]): CreativePlan {
    const matched = STARTER_SCENARIOS.find(s =>
      s.mode === 'creative' && this.matchesScenario(problem, s)
    );
    if (matched && matched.id !== 'creative-civic') {
      const insightSteps = insights.slice(0, 4).map((ins, idx) => `${idx + 1}. ${ins.text}`);
      return {
        conceptualGoal: `${matched.title}: ${matched.gist}`,
        criticalPath: insightSteps.length >= 2 ? insightSteps : [
          `1. Establish baseline prototype parameters for ${matched.title}.`,
          `2. Integrate saved lateral insights (${insights[0]?.strategyName || 'Core'}) into a physical bench test.`,
          `3. Stress-test failure modes under real-world community operating conditions.`,
          `4. Document open-source blueprints for neighborhood replication.`
        ],
        riskAssessment: [
          `1. Mechanical or environmental wear under peak seasonal load — mitigate via modular, tool-free replacement joints.`,
          `2. Community adoption friction — mitigate by co-designing the interface alongside local elders and youth.`
        ],
        requiredResources: [
          `Modular fabrication materials for ${matched.categoryLabel}`,
          `Neighborhood co-design host space`,
          `Low-voltage telemetry & acoustic/optical measurement kit`,
          `Open-source documentation templates`
        ],
        milestones: [
          `Month 1: Bench-scale functional prototype validated with initial user circle.`,
          `Month 3: Full installation operational with zero-grid or low-friction autonomy.`,
          `Month 6: Community stewardship handoff and open-source blueprint release.`
        ],
        nextSteps: [
          `Assemble a 48-hour rapid physical mock-up of: "${insights[0]?.text.slice(0, 80)}..."`,
          `Host a 60-minute hands-on review session with local domain stakeholders.`
        ]
      };
    }

    const isDefaultFloodPark =
      /\b(?:municipal|flood(?:ing|water|s)?|rain\s*garden|wetland)\b/i.test(problem) ||
      (/\bpark\b/i.test(problem) && /\b(?:flood|rain|garden|edible|water|storm)\b/i.test(problem));
    if (isDefaultFloodPark && insights.length === 0) {
      return {
        conceptualGoal: "To establish a dual-purpose urban green space combining flood defense with local food production.",
        criticalPath: [
          "1. Map historical flood contours to identify low-lying agricultural zones.",
          "2. Anchor vertical hydroponic farming walls along the primary concrete flood barriers.",
          "3. Configure kinetic pathways to capture pedestrian traffic energy for irrigation pumps.",
          "4. Launch community compost programs to nourish the vertical farm beds."
        ],
        riskAssessment: [
          "1. Over-saturation: Extreme storms could flood the agricultural beds if drainage thresholds are exceeded.",
          "2. Energy mismatch: Low pedestrian traffic during winter may require battery backup for lighting."
        ],
        requiredResources: [
          "Kinetic paving materials",
          "Hydroponic wall structures",
          "Community compost digesters",
          "Volunteer coordination platform"
        ],
        milestones: [
          "Month 3: Flood defense wall structural reinforcement complete.",
          "Month 6: First seasonal hydroponic harvest distributed to local community.",
          "Month 12: Kinetic energy grid fully self-sustaining."
        ],
        nextSteps: [
          "Consult local environmental engineers for contour analysis.",
          "Host a community meeting to recruit initial farming volunteers."
        ]
      };
    }

    const focus = this.extractTopicFocus(problem);
    const insightSteps = insights.slice(0, 4).map((ins, idx) => `${idx + 1}. [${ins.strategyName}] ${ins.text}`);
    return {
      conceptualGoal: `Design and validate a low-friction, high-impact implementation for ${focus} that pairs lateral ingenuity with immediate $0-budget traction.`,
      criticalPath: insightSteps.length > 0 ? insightSteps : [
        `1. Isolate the primary physical or workflow bottleneck in ${focus} and strip away non-essential setup steps.`,
        `2. Build a 48-hour tabletop or single-room prototype using materials and spaces already available.`,
        `3. Run a live 7-day pilot with 3–5 real participants, measuring friction, drop-off points, and delight.`,
        `4. Standardize the winning workflow into a repeatable 1-page open playbook for broader adoption.`
      ],
      riskAssessment: [
        `1. Early adoption drop-off if setup takes more than 2 minutes — mitigate by making the default path zero-configuration and visual.`,
        `2. Single-coordinator fatigue during week 2 — mitigate by embedding shared ownership and passive self-service cues from Day 1.`
      ],
      requiredResources: [
        `Existing site or household materials for rapid 48-hour prototyping`,
        `1-page visual checklist and physical signage at the point of use`,
        `3–5 pilot participants across different experience levels`,
        `Simple weekly feedback log tracking friction and completion time`
      ],
      milestones: [
        `Week 1: 48-hour minimum viable pilot deployed with zero capital outlay.`,
        `Month 1: Core bottleneck in ${focus} reduced measurably across daily real-world sessions.`,
        `Month 3: Self-sustaining operation handed off with documented open-source templates.`
      ],
      nextSteps: [
        insights[0]
          ? `Run a 48-hour physical trial of the top lateral insight: "${insights[0].text.slice(0, 90)}${insights[0].text.length > 90 ? '...' : ''}"`
          : `Set up a 15-minute physical walkthrough today to test the simplest zero-cost adjustment for ${focus}.`,
        `Invite 2 stakeholders to test the setup tomorrow and cut any step that requires explanation.`
      ]
    };
  }

  async generateCreativePlan(problem: string, insights: SavedInsight[]): Promise<CreativePlan> {
    if (insights.length === 0) {
      throw new Error("No insights provided to generate a creative plan.");
    }
    if (this.isDemoMode()) {
      const demoCreativePlan = this.getDemoCreativePlan(problem, insights);
      this.recordLocalUsage('/api/creative-plan', 'demo', 'demo', problem, JSON.stringify(demoCreativePlan));
      return demoCreativePlan;
    }
    this.fallbackNotice.set(null);
    
    const cacheKey = this.generateCreativePlanCacheKey(problem, insights);
    if (this.creativePlanCache.has(cacheKey)) {
        return this.creativePlanCache.get(cacheKey)!;
    }

    const promise = this._generateCreativePlan(problem, insights);
    this.creativePlanCache.set(cacheKey, promise);
    return promise;
  }

  private async _generateCreativePlan(problem: string, insights: SavedInsight[]): Promise<CreativePlan> {
    try {
      return await this._withRetries(async () => {
        const response = await fetch('/api/creative-plan', {
          method: 'POST',
          headers: this.getAuthHeaders({
            'Content-Type': 'application/json'
          }),
          body: JSON.stringify({
            problem,
            insights
          })
        });

        if (!response.ok) {
          let errorMsg = `Server returned ${response.status} ${response.statusText}`;
          try {
            const errData = await response.json();
            if (errData && errData.error) errorMsg = errData.error;
          } catch {
            // Ignore error parsing, fall back to default msg
          }
          throw new Error(errorMsg);
        }

        this.recordUsageFromHeaders(response, '/api/creative-plan');
        return response.json();
      });
    } catch (error) {
      if (this.isEdgeUnavailableError(error)) {
        console.warn('Static/edge fallback active; using local client-side creative plan synthesis.');
        this.setEdgeFallbackNotice(undefined, error);
        return this.getDemoCreativePlan(problem, insights);
      }
      throw error;
    }
  }

  // ─── Agentic Pipeline Methods ─────────────────────────────────────────

  async selectStrategies(problem: string, mode: string): Promise<StrategySelection> {
    return this._withRetries(async () => {
      const response = await fetch('/api/agent/select', {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ problem, mode }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => null);
        throw new Error(errData?.error || `Server returned ${response.status}`);
      }
      this.recordUsageFromHeaders(response, '/api/agent/select');
      return response.json();
    });
  }

  async runDebate(problem: string, insights: InsightResult[], strategies: CreativeStrategy[]): Promise<DebateEntry[]> {
    return this._withRetries(async () => {
      const response = await fetch('/api/agent/debate', {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ problem, insights, strategies }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => null);
        throw new Error(errData?.error || `Server returned ${response.status}`);
      }
      this.recordUsageFromHeaders(response, '/api/agent/debate');
      return response.json();
    });
  }

  async refineInsights(
    problem: string,
    insights: InsightResult[],
    debates: DebateEntry[]
  ): Promise<{ refinedInsights: RefinedInsight[]; consensus: string }> {
    return this._withRetries(async () => {
      const response = await fetch('/api/agent/refine', {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ problem, insights, debates }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => null);
        throw new Error(errData?.error || `Server returned ${response.status}`);
      }
      this.recordUsageFromHeaders(response, '/api/agent/refine');
      return response.json();
    });
  }

  private getDemoAgenticResult(
    problem: string,
    mode: 'creative' | 'care',
    onPhaseChange: (phase: AgenticPhase) => void,
    onUpdate: (partial: Partial<AgenticResult>) => void,
    gist?: string
  ): AgenticResult {
    onPhaseChange('selecting');
    const routing = this.brandCalibrator.autonomouslyDecideCalibration(problem, mode);
    const [sparkId, bridgeId, anchorId] = routing.recommendedStrategyIds;
    const triadIds = [
      sparkId,
      bridgeId,
      anchorId,
      anchorId === 'fmea' ? 'critical-path' : 'fmea',
    ];
    const uniqueSelectedIds = [...new Set(triadIds)];
    const selection = {
      selectedIds: uniqueSelectedIds,
      reasoning: `${routing.rationale} ${routing.falsificationCriterion}`,
      problemCategory: mode === 'care' ? 'clinical & family care' : routing.selectedAxisName,
    };
    onUpdate({ selection });

    onPhaseChange('generating');
    const selectedStrategies: CreativeStrategy[] = uniqueSelectedIds
      .map((id) => STRATEGIES.find((s) => s.id === id))
      .filter((s): s is CreativeStrategy => Boolean(s));
    const initialInsights = this.getMockInsights(problem, selectedStrategies, mode);
    onUpdate({ selection, initialInsights });

    onPhaseChange('debating');
    const focus = this.extractTopicFocus(problem);
    const sparkGroup = initialInsights[0];
    const bridgeGroup = initialInsights[1] || initialInsights[0];
    const sparkInsight = sparkGroup?.insights[0]?.text || 'Initial insight';
    const bridgeInsight = bridgeGroup?.insights[0]?.text || sparkInsight;

    const debate: DebateEntry[] = mode === 'care'
      ? [
          {
            agentId: 'fmea',
            agentName: 'FMEA (Risk Analysis)',
            targetInsight: sparkInsight,
            critique: `Pre-mortem check on "${focus}": this provocation must guard against initial 72-hour fatigue spikes and single-caregiver overload.`,
            strengthens: false,
            suggestedRefinement: `${sparkInsight} Pair with a 15-minute seated pacing checkpoint and a non-negotiable 3.5-hour weekly caregiver respite handoff.`
          },
          {
            agentId: 'critical-path',
            agentName: 'Critical Path Method',
            targetInsight: bridgeInsight,
            critique: `Strong relational concept, but physical pathway and ergonomic station clearance on Day 1 is a prerequisite before starting group sessions.`,
            strengthens: true,
            suggestedRefinement: `Day 1: verify waist-high reach and clear 36-inch pathways; Day 2: initiate ${bridgeInsight.charAt(0).toLowerCase() + bridgeInsight.slice(1)}`
          },
          {
            agentId: bridgeId,
            agentName: bridgeGroup?.strategyName || 'Intergenerational Kinship',
            targetInsight: sparkInsight,
            critique: `Anchoring the activity in shared multi-generational roles turns passive supervision into joyful mentorship while preserving dignity.`,
            strengthens: true,
            suggestedRefinement: `Frame the person as the mentor guiding family partners through the station setup.`
          }
        ]
      : [
          {
            agentId: 'fmea',
            agentName: 'FMEA (Risk Analysis)',
            targetInsight: sparkInsight,
            critique: `Pre-mortem stress test for "${focus}": high-complexity setups fail when peak load or operator turnover hits in Week 2.`,
            strengthens: false,
            suggestedRefinement: `${sparkInsight} Add a passive mechanical fallback and a 1-page visual setup card requiring zero onboarding.`
          },
          {
            agentId: 'critical-path',
            agentName: 'Critical Path Method',
            targetInsight: bridgeInsight,
            critique: `High-leverage mechanism, provided the core bottleneck is isolated in a 48-hour $0 tabletop trial before scaling.`,
            strengthens: true,
            suggestedRefinement: `Sequence a 48-hour single-station prototype on Day 1 before rolling out across the broader site.`
          },
          {
            agentId: bridgeId,
            agentName: bridgeGroup?.strategyName || 'First Principles',
            targetInsight: sparkInsight,
            critique: `Stripping away secondary coordination steps reveals a self-reinforcing feedback loop that sustains adoption passively.`,
            strengthens: true,
            suggestedRefinement: `Let the physical layout itself guide users automatically without manual supervision.`
          }
        ];
    onUpdate({ selection, initialInsights, debate });

    onPhaseChange('refining');
    const gistNote = gist ? ` Guided by "${gist.trim()}", the` : ' The';
    const refinedInsights: RefinedInsight[] = [
      {
        original: sparkInsight,
        refined: debate[0].suggestedRefinement || sparkInsight,
        debateInfluences: ['FMEA (Risk Analysis)', bridgeGroup?.strategyName || 'Bridge Agent'],
        confidence: 0.95
      },
      ...(bridgeInsight !== sparkInsight
        ? [
            {
              original: bridgeInsight,
              refined: debate[1].suggestedRefinement || bridgeInsight,
              debateInfluences: ['Critical Path Method', sparkGroup?.strategyName || 'Spark Agent'],
              confidence: 0.92
            }
          ]
        : [])
    ];
    const consensus = mode === 'care'
      ? `${gistNote.trim()} panel converged on an asset-based, PERMA+H-aligned plan for ${focus} that pairs adaptive environmental design with strict Day-1 safety clearance and protected 3.5-hour weekly caregiver respite.`
      : `${gistNote.trim()} panel converged on a high-leverage lateral architecture for ${focus}, pairing a bold mechanism inversion with passive failure-mode guardrails and an immediate 48-hour $0 prototype.`;
    const synthesisActionBridge = mode === 'care'
      ? {
          divergentLeap: sparkInsight,
          groundingGuardrail: `Mandatory 72-hour transition safety & medication alignment check plus a locked-in 3.5-hour weekly primary caregiver respite block.`,
          immediateTractionStep: `Set up a waist-high or seated zero-strain station for ${focus} today and confirm this weekend's family respite handoff partner.`
        }
      : {
          divergentLeap: sparkInsight,
          groundingGuardrail: `Enforce a passive mechanical fallback and zero-configuration visual cues so the workflow survives peak load without manual gatekeeping.`,
          immediateTractionStep: `Launch a 48-hour $0 pilot of the core station for ${focus} using materials already on hand and measure friction with 3 real users.`
        };
    onUpdate({ selection, initialInsights, debate, refinedInsights, consensus, synthesisActionBridge });

    onPhaseChange('complete');
    return {
      selection,
      initialInsights,
      debate,
      refinedInsights,
      consensus,
      synthesisActionBridge
    };
  }

  async runAgenticPipeline(
    problem: string,
    mode: 'creative' | 'care',
    onPhaseChange: (phase: AgenticPhase) => void,
    onUpdate: (partial: Partial<AgenticResult>) => void,
    gist?: string
  ): Promise<AgenticResult> {
    if (this.isDemoMode()) {
      this.fallbackNotice.set(null);
      const demoAgentic = this.getDemoAgenticResult(problem, mode, onPhaseChange, onUpdate, gist);
      this.recordLocalUsage('/api/agent/pipeline', 'demo', 'demo', problem, JSON.stringify(demoAgentic), 4);
      return demoAgentic;
    }
    this.fallbackNotice.set(null);

    try {
      return await this._withRetries(async () => {
        const response = await fetch('/api/agent/pipeline', {
          method: 'POST',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ problem, mode, gist }),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => null);
          throw new Error(errData?.error || `Server returned ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error('Response body is not readable');

        const decoder = new TextDecoder();
        let sseBuffer = '';
        let result: Partial<AgenticResult> = {};
        let usageRecorded = false;

        const processAgenticLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) return;
          const dataStr = line.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') return;

          let data: Record<string, unknown>;
          try {
            data = JSON.parse(dataStr);
          } catch {
            return;
          }

          if (data?.['error']) {
            throw new Error(String(data['error']));
          }

          if (data?.['usage'] && !usageRecorded) {
            usageRecorded = true;
            this.recordUsageReceipt(data['usage'] as TokenUsageReceipt);
          }

          if (data?.['phase']) {
            onPhaseChange(data['phase'] as AgenticPhase);

            if (data['result']) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const phaseResult = data['result'] as any;
              switch (data['phase']) {
                case 'selecting':
                  result.selection = phaseResult;
                  break;
                case 'generating':
                  result.initialInsights = phaseResult;
                  break;
                case 'debating':
                  result.debate = phaseResult;
                  break;
                case 'refining':
                  result.refinedInsights = phaseResult.refinedInsights;
                  result.consensus = phaseResult.consensus;
                  result.synthesisActionBridge = phaseResult.synthesisActionBridge;
                  break;
                case 'complete':
                  result = phaseResult;
                  break;
              }
              onUpdate({ ...result });
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          sseBuffer += decoder.decode(value, { stream: true });
          const lines = sseBuffer.split(/\r?\n/);
          sseBuffer = lines.pop() ?? '';

          for (const line of lines) {
            processAgenticLine(line);
          }
        }
        sseBuffer += decoder.decode();
        if (sseBuffer.trim()) {
          processAgenticLine(sseBuffer);
        }

        if (!result.initialInsights?.length && !result.refinedInsights?.length) {
          throw new Error('The multi-agent pipeline returned an empty response. Please retry or switch AI engine.');
        }

        return result as AgenticResult;
      }, 1); // Only 1 retry for the pipeline (it's expensive)
    } catch (error) {
      if (this.isEdgeUnavailableError(error)) {
        console.warn('Static/edge fallback active; using local client-side agentic synthesis.');
        this.setEdgeFallbackNotice(undefined, error);
        return this.getDemoAgenticResult(problem, mode, onPhaseChange, onUpdate, gist);
      }
      throw error;
    }
  }

  private isDemoMode(): boolean {
    return getStoredApiKey() === 'demo-key-active';
  }

  private getMockInsights(problem: string, strategies: CreativeStrategy[], mode: 'creative' | 'care'): InsightResult[] {
    const isDefaultCreativeQuery =
      /\b(?:municipal|flood(?:ing|water|s)?|rain\s*garden|wetland)\b/i.test(problem) ||
      (/\bpark\b/i.test(problem) && /\b(?:flood|rain|garden|edible|water|storm)\b/i.test(problem));
    const isDefaultCareQuery =
      /\b(?:hip|fracture)\b/i.test(problem) ||
      (/\bgrandmother\b/i.test(problem) && /\bgarden(?:ing)?\b/i.test(problem));
    const matchedCareScenario =
      mode === 'care' && !isDefaultCareQuery
        ? STARTER_SCENARIOS.find(sc => sc.mode === 'care' && this.matchesScenario(problem, sc))
        : undefined;
    const matchedCreativeScenario =
      mode === 'creative' && !isDefaultCreativeQuery
        ? STARTER_SCENARIOS.find(sc => sc.mode === 'creative' && this.matchesScenario(problem, sc))
        : undefined;

    return strategies.map(s => {
      const sId = s.id;
      const strategyName = mode === 'care' ? (s.careModeName || s.name) : s.name;
      let insights: { text: string; influence?: string }[] = [];

      if (mode === 'creative' && isDefaultCreativeQuery) {
        if (sId === 'butterfly') {
          insights = [
            { text: "Plant water-loving willow and river birch trees along the lowest contours so their roots hold the soil and soak up standing rainwater naturally." },
            { text: "Line main walking paths with solar-charged LED bollard lights and permeable gravel edges that drain puddles while keeping evening strolls safe." }
          ];
        } else if (sId === 'combinatorial') {
          insights = [
            { text: "Plant climbing beans, peas, and espaliers along the sunny side of terraced retaining walls so flood-control structures double as vertical garden space." },
            { text: "Pair neighborhood yard-waste drop-off bins with a three-bay wooden compost station right next to the raised beds so volunteers always have rich soil on hand." }
          ];
        } else if (sId === 'first-principles') {
          insights = [
            { text: "Focus on passive gravity drainage first: contour the main lawn into a gentle grass bowl that holds heavy storm runoff for 24 hours and stays dry for picnics the rest of the week." },
            { text: "Use the park's existing pavilion roofs to feed 250-gallon rain barrels at the top of the slope so volunteers can water lower garden beds with simple gravity hoses." }
          ];
        } else if (sId === 'perma-strengths') {
          insights = [
            { text: "Harness community signature strengths: invite local carpenters and artists to co-create sensory botanical pavilions, cultivating deep engagement, shared meaning, and pride." },
            { text: "Apply Seligman's Learned Optimism: treat urban heat islands not as permanent climate defeats, but as temporary, local challenges solvable through micro-canopy interventions." }
          ];
        } else if (sId === 'kinship-triad') {
          insights = [
            { text: "Cross-generational co-design: pair elementary school children with retired master gardeners to design self-guided sensory walking trails, weaving youth wonder with elder horticultural knowledge." },
            { text: "Create an oral history listening bench under shaded trellises, where visitors scan QR codes to hear stories recorded by neighborhood elders about the park's botanical heritage." }
          ];
        } else if (sId === 'opposite') {
          insights = [
            { text: "Instead of trying to pipe all rainwater out of the park immediately, shape the lowest corner into a planted rain garden with stone stepping paths that safely holds storm runoff." },
            { text: "Rather than expecting every neighbor to walk to the park to harvest produce, set up a weekly Saturday farm-stand cart by the main sidewalk and bus stop." }
          ];
        } else if (sId === 'superpower') {
          insights = [
            { text: "Remove heavy lifting from park upkeep: connect raised beds to simple float-valve drip lines fed by rainwater tanks so beds water themselves during dry spells." },
            { text: "Boost soil sponge capacity naturally: mix deep compost and clover cover crops into compacted turf areas so the ground absorbs twice as much rain before puddling." }
          ];
        } else if (sId === 'fmea') {
          insights = [
            { text: "Pre-mortem critical risk: Silt clogging subterranean drainage pipes during high-turbidity floods. Guardrail: Install modular, surface-accessible gravel filtration beds that can be backwashed and serviced without heavy excavators." },
            { text: "Pre-mortem secondary risk: Electrical failure to floodgate telemetry during severe storms. Guardrail: Implement counterweight gravitational release valves that trip automatically when water reaches a 3-foot threshold." }
          ];
        } else if (sId === 'boundary-dissolution') {
          insights = [
            { text: "Erase the boundary between park visitors and botanical stewards: transform bench backs into modular seed-starter racks where everyday visitors nurture native wetland plants in situ." },
            { text: "Dissolve the park perimeter: replace fences with permeable bio-swales that bleed effortlessly into surrounding sidewalks, absorbing street runoff into an unbordered urban sponge." }
          ];
        } else if (sId === 'system-fractal') {
          insights = [
            { text: "Zoom to the parent river basin: rather than engineering local retaining ponds, coordinate upstream agricultural runoff wetlands to absorb flash surges before they reach urban park boundaries." },
            { text: "Fractal modularity: design miniature bioswales in street curbs that replicate the large central wetland at 1:100 scale, multiplying flood retention exponentially across the city grid." }
          ];
        } else if (sId === 'feedback-loop') {
          insights = [
            { text: "Close the seasonal nutrient loop: chop fallen autumn leaves from the park's shade trees right into the garden mulch beds so winter rain breaks them down into spring soil." },
            { text: "Self-reinforcing adoption loop: every completed community plot yields free compost and native seeds for adjacent plots, accelerating neighborhood ownership and stewardship." }
          ];
        } else if (sId === 'perspective-inversion') {
          insights = [
            { text: "From the perspective of local wildlife: plant layered native berry shrubs and shade trees along the perimeter to provide natural pest control and cool down the walking paths." },
            { text: "From the perspective of a 50-year city groundskeeper: choose hardy, drought-tolerant perennial herbs and durable stone seating that require minimal weekly upkeep." }
          ];
        } else if (sId === 'nature') {
          insights = [
            { text: "Natural Terracing: Use simple wood-and-stone check dams along sloped paths to slow down heavy rainwater so it soaks into the garden beds instead of washing away topsoil." },
            { text: "Woodchip Mulch Sponges: Line walking paths with deep arborist woodchips that absorb storm runoff like a sponge while keeping fruit tree roots moist during dry weeks." }
          ];
        } else if (sId === 'what-if') {
          insights = [
            { text: "What if the lowest, wettest corner of the park became an asset? Plant water-loving native species and raised cedar beds there so heavy rain waters the crops automatically." },
            { text: "What if the park required almost no municipal watering? Group hardy perennial fruit bushes and herbs together in mulched rain basins that capture runoff from nearby paved paths." }
          ];
        } else if (sId === 'constraints') {
          insights = [
            { text: "Low-Budget Materials: Instead of expensive poured concrete walls, use rock-filled wire baskets (gabions) and native shrubs to stabilize slopes and slow down runoff." },
            { text: "No-Hose Irrigation: Angle walkways slightly toward adjacent planting beds so rain naturally drains into the soil where trees and vegetables grow." }
          ];
        } else if (sId === 'child') {
          insights = [
            { text: "Make water flow visible and educational: add simple, safe rain chains and open stone channels from pavilion roofs so families can watch rainwater travel into the garden beds." },
            { text: "Organize edible beds by height—strawberries at the front border, blueberries in the middle, and dwarf apple trees in the back—making picking intuitive and accessible for kids and seniors." }
          ];
        } else if (sId === 'future') {
          insights = [
            { text: "Plant for the 10-Year Canopy: Space fast-growing shade trees alongside slow-maturing nut and fruit trees now so the park gets cooler and more productive each summer." },
            { text: "Simple Seasonal Signage: Post clear weatherproof signs at the park entrance showing what is ripe to pick this month and how the rain basins protect the neighborhood." }
          ];
        } else if (sId === 'simplify') {
          insights = [
            { text: "Start with one repeatable layout: a standard 8x4ft raised bed paired with a rain barrel and bench that volunteers can easily build and maintain across the park." },
            { text: "Keep community rules simple: post a clear 'Take a little, tend a little' guide at each bed so neighbors know what is ready to harvest and how to help weed." }
          ];
        } else if (sId === 'critical-path') {
          insights = [
            { text: "Step 1: Shape the drainage swales and gravel paths first so heavy rain has a safe place to go before any garden soil is added." },
            { text: "Step 2: Plant hardy cover crops and deep-rooted native grasses in Season 1 to hold the soil in place before planting fruit trees in Season 2." }
          ];
        }
      } else if (matchedCareScenario) {
        const matched = matchedCareScenario;
        const ctx = matched.domainContext;
        if (sId === 'what-if') {
          insights = [
            { text: `What if success is measured by joyful participation and laughter in ${matched.categoryLabel}, rather than physical performance speed?`, influence: "P (Positive Emotion): Re-centers the human spirit and intrinsic joy." },
            { text: `What if we adapt the home environment so ${matched.gist.charAt(0).toLowerCase() + matched.gist.slice(1)}`, influence: "Accomplishment (A): Micro-mastery without strain." }
          ];
        } else if (sId === 'butterfly') {
          insights = [
            { text: ctx ? ctx.sampleInterventions[0] : `Introduce a gentle 10-minute micro-habit around ${matched.categoryLabel}.`, influence: "Agency (A): Smallest friction-free adjustment with highest cascading confidence." },
            { text: ctx && ctx.sampleInterventions[1] ? ctx.sampleInterventions[1] : "Schedule active moments during peak vitality hours with a warm tea handoff.", influence: "Vitality (+H): Sustainable physical stamina." }
          ];
        } else if (sId === 'kinship-triad') {
          insights = [
            { text: ctx ? ctx.relational : `Involve multiple generations in ${matched.categoryLabel} rituals so the elder is mentor, not passive recipient.`, influence: "Relationships (R): Distributes family care joyfully while protecting caregiver respite." },
            { text: `Create a dedicated weekly family circle celebrating shared memories and creative milestones in ${matched.categoryLabel}.`, influence: "Meaning (M): Dignity and intergenerational heritage." }
          ];
        } else if (sId === 'respite-pacing') {
          insights = [
            { text: "Establish a non-negotiable weekly 3-hour respite window for the primary family caregiver while a secondary partner or volunteer accompanies the session.", influence: "Vitality (+H): Protects caregiver sustainability and prevents emotional exhaustion." },
            { text: ctx ? ctx.relational : "Share care duties across the family circle with explicit handoff times.", influence: "Relationships (R): Respite invariant." }
          ];
        } else if (sId === 'sensory-bridge') {
          insights = [
            { text: ctx ? ctx.ecosystem : `Design a sensory sanctuary for ${matched.categoryLabel} with ergonomic seating and warm lighting.`, influence: "Engagement (E): Creates tactile, auditory, and environmental safety." },
            { text: "Incorporate calming acoustic elements and warm natural lighting to ease nervous system guarding.", influence: "Vitality (+H): Parasympathetic restoration." }
          ];
        } else if (sId === 'perma-strengths') {
          insights = [
            { text: ctx ? ctx.identityAssets : `Anchor self-worth in mastery of ${matched.categoryLabel} and lived wisdom.`, influence: "Meaning (M): Amplifies enduring signature strengths separate from physical limitations." },
            { text: `Celebrate daily micro-mastery milestones in ${matched.categoryLabel}.`, influence: "Accomplishment (A): Flourishing." }
          ];
        } else if (sId === 'fmea') {
          insights = [
            { text: `Pre-mortem fatigue hazard: Overexertion during ${matched.categoryLabel}. Guardrail: Enforce 15-minute gentle seated checkpoints with hydration.`, influence: "Safety: Prevents post-exertional crash." },
            { text: "Pre-mortem isolation: Caregiver or elder carrying the emotional load alone. Guardrail: Weekly shared check-in with family circle.", influence: "Relational support: Respite protection." }
          ];
        } else {
          insights = [
            { text: ctx && ctx.sampleInterventions[2] ? ctx.sampleInterventions[2] : `Integrate ${matched.categoryLabel} with ergonomic adaptations and gentle pacing.`, influence: "Well-being: Grounded practical step." },
            { text: ctx ? ctx.perspectives : "Harmonizes safety guidelines, lived experience, and flourishing.", influence: "Perspectives (P): Triad alignment." }
          ];
        }
      } else if (matchedCreativeScenario && (sId === 'nature' || sId === 'kinship-triad' || sId === 'sensory-bridge')) {
        const matched = matchedCreativeScenario;
        if (matched.id === 'creative-eco' && sId === 'nature') {
          insights = [
            { text: `Use scalloped leading-edge blades (modeled on whale fins) so small rooftop wind rotors spin smoothly in gusty city breezes without loud whistling.` },
            { text: `Place compact vertical rotors near existing rooftop exhaust vents and parapet corners where wind naturally speeds up, using rubber mounts so vibration never reaches apartments below.` }
          ];
        } else if (matched.id === 'creative-craft' && sId === 'kinship-triad') {
          insights = [
            { text: `Pair retired machinists and woodworkers with local high school students to build simple, sturdy everyday helpers—like custom jar openers, lever door handles, and magnetic tool holders.` },
            { text: `Host a monthly Saturday 'Fix-It & Coffee' table at the community center where neighbors bring wobbly chairs, lamps, or walkers for shared repairs and practical conversation.` }
          ];
        } else if (matched.id === 'creative-astronomy' && sId === 'sensory-bridge') {
          insights = [
            { text: `Use simple angled roof reflectors and light-colored interior walls to bounce natural winter daylight into shaded reading corners without glare.` },
            { text: `Pair warm, dimmable reading lamps in the late afternoon with comfortable acoustic seating and indoor greenery to create a calm, welcoming winter gathering spot.` }
          ];
        }
      } else if (mode === 'care' && isDefaultCareQuery) {
        if (sId === 'what-if') {
          insights = [
            { text: "Create a 'garden-on-wheels' rolling planter cart. This allows indoor seed preparation during bad weather, keeping them active regardless of external constraints.", influence: "Builds upper-body mobility and maintains consistent activity levels on rest days." },
            { text: "Place a high-contrast guide marker along the garden pathway to visualize clear, short-distance milestones, building confidence with every physical step.", influence: "Minimizes gait anxiety and gives clear, low-risk progress visual markers." }
          ];
        } else if (sId === 'butterfly') {
          insights = [
            { text: "Install lightweight, automatic drip-irrigation timers. This removes the physical burden of carrying heavy watering cans, which is the primary driver of falls in gardens.", influence: "Eliminates unsafe weight-bearing lifting and reduces fatigue by 40%." },
            { text: "Place a comfortable garden chair at 10-foot intervals along the path. Knowing a safe resting spot is nearby significantly reduces walking anxiety.", influence: "Provides immediate orthostatic recovery options and builds distance stamina." }
          ];
        } else if (sId === 'opposite') {
          insights = [
            { text: "Invert the activity schedule: rather than scheduling physical therapy in the morning fatigue window, schedule gentle garden potting in the early evening golden hour when muscles are naturally warm and family members are present to assist.", influence: "Reduces morning stiffness resistance and leverages natural family circulation." },
            { text: "Flip the tool direction: instead of reaching outward into deep raised beds, mount swivel planter trays on the patio railing that swing directly inward to her seated position.", influence: "Preserves hip precautions while allowing full upper-body engagement." }
          ];
        } else if (sId === 'superpower') {
          insights = [
            { text: "Make daily gardening effortless on the joints: use cushioned, long-handled hand tools and a waist-high coiled garden hose so she never has to bend down or lift heavy cans.", influence: "Removes joint load while restoring independent autonomy and pride." },
            { text: "Place fragrant lavender and jasmine in window boxes right outside her bedroom and patio to create a calm, relaxing evening atmosphere that supports restful sleep.", influence: "PERMA Health & Vitality: elevates restorative sleep quality without pharmaceutical sedation." }
          ];
        } else if (sId === 'fmea') {
          insights = [
            { text: "Pre-mortem fall risk: Wet flagstones or garden hose tangles causing a secondary hip trauma. Guardrail: Lay non-slip rubberized cedar pathway runners and wall-mounted auto-retracting hose reels at waist height.", influence: "Eliminates the #1 environmental hazard for secondary orthopedic injury." },
            { text: "Pre-mortem caregiver burnout: Primary family caregiver feeling solely responsible for supervision. Guardrail: Coordinate a weekly 3-hour shared garden club with neighbors to ensure protected caregiver respite.", influence: "Respite Invariant: shields the primary caregiver from fatigue while expanding the elder's social mesh." }
          ];
        } else if (sId === 'first-principles') {
          insights = [
            { text: "Focus on the core sensory need: touch and smell. Prioritize planting highly fragrant herbs like lavender and rosemary at waist height, maximizing emotional comfort with minimal strain.", influence: "Engages cognitive memory triggers and provides visual delight without requiring forward flexion." },
            { text: "Redefine the physical stance. Allow all seed sorting and transplanting to take place at a standard table height with footrests, ensuring knee and hip angles remain safe.", influence: "Maintains optimal joint protection guidelines while preserving gardening participation." }
          ];
        } else if (sId === 'perma-strengths') {
          insights = [
            { text: "Activate the VIA Strength of 'Love of Learning': introduce heritage seed-saving journals so each day in the garden is experienced as intellectual curiosity and micro-mastery.", influence: "PERMA Accomplishment & Engagement: transforms rehabilitation into a meaningful cognitive pursuit." },
            { text: "Foster PERMA Relationships: invite a grandchild or neighbor to plant companion flowers, creating positive emotional resonance and shared accomplishment.", influence: "PERMA Positive Emotion & Relationships: elevates mood and strengthens the social support ecosystem." }
          ];
        } else if (sId === 'kinship-triad') {
          insights = [
            { text: "Establish a 3-Generation Garden Circle: Granddaughter draws color markers and plays music, Grandmother shares heirloom planting wisdom at table height, and Mother receives 45 minutes of peaceful respite.", influence: "Distributes care joyfully across generations, preventing caregiver burnout while honoring elder dignity." },
            { text: "Create a Heritage Seed Album: Grandson photographs and labels daily sprouting progress on a tablet while Grandfather demonstrates traditional wooden seed trays.", influence: "Connects generational curiosity and craftsmanship into a shared micro-mastery milestone." }
          ];
        } else if (sId === 'boundary-dissolution') {
          insights = [
            { text: "The Patient is Not the Pathology: Separate the hip trauma from her lifelong identity as an expert horticulturist. Re-engage her editorial eye by having her curate the neighborhood autumn seed catalog from a comfortable armchair.", influence: "Distinctions (D): Anchors self-worth and motivation in unaffected cognitive passions." },
            { text: "Dissolve the boundary between physical rehabilitation and joyful hobby: treat soil mixing, bulb sorting, and seedling propagation as natural fine-motor dexterity and core stabilization micro-actions.", influence: "Distinctions (D): Erases the sterile clinical border, transforming therapy into genuine joy." }
          ];
        } else if (sId === 'system-fractal') {
          insights = [
            { text: "Ecosystem of Recovery: Balance autonomic vagal tone before physical movement. Practice 4-7-8 diaphragmatic breathwork beside a lavender diffuser for 5 minutes prior to standing up, downregulating cortisol and easing muscle guarding.", influence: "Systems (S): Restores parasympathetic balance, reducing autonomic pain hypersensitivity before movement." },
            { text: "Circadian Sleep Architecture: Optimize the 24-hour cycle. Schedule 15 minutes of morning sun on the porch to reinforce melatonin onset, safeguarding restorative deep sleep architecture for orthopedic tissue remodeling.", influence: "Systems (S): Leverages circadian rhythms to accelerate cellular tissue repair." }
          ];
        } else if (sId === 'feedback-loop') {
          insights = [
            { text: "The Relational Care Bridge: Break the pain-fear-immobility feedback loop. When hesitation strikes, have a family partner join in a seated rhythmic clapping or foot-tapping song to bypass gait freezing at the lowest friction point.", influence: "Relationships (R): Dismantles the vicious pain-fear cycle through shared human warmth." },
            { text: "Intergenerational Micro-Task Bridge: Pair the 10-year-old grandchild with watering tasks while grandmother provides gentle direction, turning clinical care into playful family bonding and protecting caregiver respite.", influence: "Relationships (R): PERMA Relationships: transforms recovery into multi-generational joy." }
          ];
        } else if (sId === 'perspective-inversion') {
          insights = [
            { text: "The Triad Perspective Shift: Align the 3 vital lenses. Balance the Orthopedist's 90-degree flexion rule with the Patient's fear of re-injury through the Future Self's lens: envisioning walking effortlessly at her granddaughter's spring graduation.", influence: "Perspectives (P): Harmonizes biomechanical safety with emotional reality and future-oriented hope." },
            { text: "The Plant's Perspective: Reframe recovery through perennial roots. Remind her that dormant winter roots establish the strongest spring blooms—patience and micro-steps are active growth, not stagnation.", influence: "Perspectives (P): Shifts mindset from frustration to organic, compassionate patience." }
          ];
        } else if (sId === 'respite-pacing') {
          insights = [
            { text: "Protected Saturday Respite: Schedule a non-negotiable 3.5-hour Saturday morning respite window for the primary family caregiver while a neighbor garden buddy shares herbal tea and seed-sorting on the porch.", influence: "Vitality (+H): Protects caregiver stamina and prevents emotional burnout." },
            { text: "20-Minute Micro-Pacing Timer: Pair active standing at the raised bed with a gentle wind-chime timer every 20 minutes to prompt seated hydration before orthostatic fatigue begins.", influence: "Health (+H): Prevents post-exertional pain flare-ups." }
          ];
        } else if (sId === 'constraints') {
          insights = [
            { text: "Zero-Bending Constraint: Elevate all seedling flats, herbdrying racks, and botanical pressings onto a 32-inch waist-high redwood potting bench with a cushioned barstool.", influence: "Accomplishment (A): Preserves 100% of hip precaution boundaries without sacrificing botanical mastery." },
            { text: "One-Handed Leverage: Use long-handled ergonomic ratcheting pruners and self-watering capillary mats so daily plant care requires zero heavy lifting.", influence: "Agency (A): Restores independent daily garden stewardship." }
          ];
        } else if (sId === 'critical-path') {
          insights = [
            { text: "Phase 1 (Days 1–3): Clear level 36-inch walker pathways from the patio door to the raised planter and verify non-slip cedar mat placement.", influence: "Safety: Establishes physical clearance before any outdoor mobility." },
            { text: "Phase 2 (Days 4–14): Transition from 10-minute seated indoor seed cataloging to 15-minute supported standing sessions at the waist-high herb bed.", influence: "Accomplishment (A): Structured, confidence-building progression." }
          ];
        } else if (sId === 'sensory-bridge') {
          insights = [
            { text: "Aromatic Tactile Sanctuary: Plant silver sage, lemon verbena, and French lavender at hand height along the porch railing so brushing past releases calming essential oils.", influence: "Positive Emotion (P): Downregulates sympathetic guarding through olfactory and tactile grounding." },
            { text: "Acoustic Rhythm Pacing: Play warm acoustic folk or classical guitar tracks at 60 BPM during morning mobility routines to entrain relaxed breathing and steady gait cadence.", influence: "Engagement (E): Turns physical therapy into a soothing sensory ritual." }
          ];
        } else if (sId === 'found-kinship') {
          insights = [
            { text: "Neighborhood Seed-Swap Circle: Invite two fellow retired gardeners from the street for a Thursday afternoon porch cutting exchange, expanding social support beyond immediate family.", influence: "Relationships (R): Builds chosen community mesh and relieves primary caregiver load." },
            { text: "Local Botanical Society Pen-Pal: Pair her heirloom seed-saving logs with a local elementary school garden club that visits monthly to receive her labeled seed packets.", influence: "Meaning (M): Honors her status as a community botanical mentor." }
          ];
        }
      }

      // Context-aware dynamic fallback for custom prompts or other strategies in Demo / Offline Mode
      if (insights.length === 0) {
        const trimmed = problem.trim();
        let focus: string;
        if (trimmed.length <= 45) {
          focus = `"${trimmed}"`;
        } else {
          const cleanedLead = trimmed
            .replace(/^(creating|building|build|designing|design|developing|develop|launching|launch|reimagining|how (can|do|to)( we)?)\s+(an?\s+|the\s+)?(everyday\s+)?/i, '')
            .split(/[,.;:!?]|\s+(?:where|that|which|so that|while|for)\s+/i)[0]
            .trim();
          const coreWords = cleanedLead.split(/\s+/).filter(Boolean).slice(0, 6).join(' ');
          focus = coreWords ? `the ${coreWords.replace(/^the\s+/i, '').toLowerCase()}` : 'this initiative';
        }
        const isCreativeMode = mode !== 'care';

        const creativeMechanisms: Record<string, { leap: string; landing: string }> = {
          'combinatorial': {
            leap: `Physical Mechanism: Combine ${focus} with a Japanese Kigumi shadow-board workbench and an airline sterile-cockpit tray—color-coded tool silhouettes make setup and return self-auditing.`,
            landing: `Artifact: Mount a 4-slot magnetic tag check-out board at the entrance so anyone sees what is in use, who holds it, and when it returns at a glance.`
          },
          'child': {
            leap: `Physical Mechanism: Apply Montessori visual affordances to ${focus}—if a 7-year-old cannot tell what to touch first and where it returns, strip away hidden steps.`,
            landing: `Artifact: Replace written rules with 3 open, color-coded bins (Ready, In Progress, Needs Repair) so newcomers contribute within 60 seconds.`
          },
          'found-kinship': {
            leap: `Governance Rule: Treat ${focus} as a cross-generational guild rather than a solo project—pair retired craftspeople, local students, and neighbors on rotating 90-minute shifts.`,
            landing: `Artifact: Launch a simple mycelial credit ledger (1 hour teaching or repairing earns 1 hour of shared tool/bench access) with zero subscription fees.`
          },
          'boundary-dissolution': {
            leap: `Governance Rule: Erase the wall between "operators" and "users" in ${focus}—every visitor who borrows or tests an item co-owns one 2-minute maintenance micro-task.`,
            landing: `Artifact: Attach a physical QR-free paper maintenance tag to every shared asset so fixes, upgrades, and notes travel directly with the object.`
          },
          'first-principles': {
            leap: `Physical Mechanism: Strip ${focus} down to its irreducible physics—clear sightlines, zero-tool handoffs, and durable off-the-shelf hardware before adding any software layer.`,
            landing: `Artifact: Draw a 1-page flow diagram of the single highest-friction handoff and eliminate every step that requires an admin to approve.`
          },
          'fmea': {
            leap: `Failure-Mode Mitigation: Assume the #1 failure mode for ${focus} is founder burnout or missing parts by week 4—install a passive self-healing rule before launch.`,
            landing: `Artifact: Cap active catalog items to the top 12 high-use essentials and require a 2-key rotating steward pair so the system never depends on one person.`
          },
          'system-fractal': {
            leap: `System Architecture: Design ${focus} as a repeatable modular pod—a single workbench or kit that works for 4 neighbors today and clones cleanly to 40 blocks tomorrow.`,
            landing: `Artifact: Package the starter kit, 1-page charter, and parts list into an open-source blueprint box any neighboring block can replicate in one weekend.`
          },
          'feedback-loop': {
            leap: `Governance Rule: Close the feedback loop inside ${focus} by turning every broken part or stuck moment into a visible "Fix Bounty" card on the shared wall.`,
            landing: `Artifact: End each open session with a 5-minute show-and-tell logbook entry so small wins compound into institutional memory.`
          }
        };

        const mechanismByStrategy: Record<string, { leap: string; landing: string; influence?: string }> = {
          'what-if': {
            leap: `Challenge the core assumption in ${focus}: what if success is measured by zero-setup ease rather than duration—turning the highest-friction 15 minutes into an optional, drop-in micro-ritual?`,
            landing: `Pilot a 10-minute "no-prep" station for 3 days using a pre-staged tray or cart so anyone can start or pause in under 30 seconds.`,
            influence: `Positive Emotion (P): Removes performance pressure and sparks curiosity-driven engagement.`
          },
          'constraints': {
            leap: `Apply a strict Zero-Bending, Zero-Budget constraint to ${focus}: forbid buying new hardware or lifting anything heavier than 3 pounds, forcing the layout itself to do the heavy work.`,
            landing: `Elevate all daily materials for ${focus} onto a 32-inch waist-high table or shelf today so every action happens within a comfortable seated or standing reach envelope.`,
            influence: `Accomplishment (A): Preserves physical energy boundaries while restoring independent mastery.`
          },
          'butterfly': {
            leap: `Locate the smallest high-leverage cascade in ${focus}: changing the first 90 seconds of environmental entry eliminates 80% of downstream hesitation and fatigue.`,
            landing: `Place a warm task lamp, non-slip mat, and pre-sorted starter tray right at the entry threshold so the very first step feels effortless.`,
            influence: `Agency (A): Smallest friction-free adjustment that triggers compounding daily confidence.`
          },
          'combinatorial': {
            leap: `Cross-pollinate ${focus} with a Japanese Kigumi joinery workbench and an airline sterile-cockpit tray: combine color-coded shadow outlines with a shared acoustic ritual.`,
            landing: `Outline the 4 essential tools on a simple wooden tray or placemat so setup, inventory check, and clean-up happen at a glance with zero missing parts.`,
            influence: `Engagement (E): Merges tactile order with effortless cognitive flow.`
          },
          'opposite': {
            leap: `Invert the direction of effort in ${focus}: instead of bringing people to a fixed schedule or central room, bring a mobile micro-station directly to where energy and comfort peak.`,
            landing: `Stage a lightweight rolling caddy or porch tote for 48 hours so ${focus} travels directly to the sunniest armchair or neighborhood sidewalk.`,
            influence: `Positive Emotion (P): Turns a rigid obligation into an inviting, low-effort ritual.`
          },
          'future': {
            leap: `Backcast ${focus} from 6 months in the future when the routine runs autonomously without reminders: the winning design relies on visible physical cues rather than willpower.`,
            landing: `Install one permanent visual anchor today—a dedicated tabletop station and a 3-item seasonal milestone card—that makes next week's progress self-evident.`,
            influence: `Meaning (M): Connects today's micro-step to a vivid, flourishing future self.`
          },
          'child': {
            leap: `Apply Montessori tactile clarity to ${focus}: if a 7-year-old cannot see what to touch first and where it returns, the workflow has too much hidden friction.`,
            landing: `Replace written instructions with 3 open, height-graduated baskets (Ready, In Play, Done) so anyone can join or hand off the task intuitively.`,
            influence: `Engagement (E): Replaces cognitive clutter with playful, self-explanatory clarity.`
          },
          'alien': {
            leap: `Audit ${focus} as an outsider visiting Earth for the first time: why do participants spend more energy preparing and coordinating than actually enjoying the core activity?`,
            landing: `Eliminate the top 2 administrative or setup rituals this week and keep all daily tools permanently assembled at the point of use.`,
            influence: `Vitality (+H): Reclaims wasted preparatory energy for genuine human connection.`
          },
          'nature': {
            leap: `Borrow biomimetic self-regulation from forest nurse logs and tidal marshes for ${focus}: buffer peak surges passively through layered reservoirs rather than constant active pumping.`,
            landing: `Pair each 20-minute active window in ${focus} with a 10-minute passive decompression buffer, warm natural light, and seated hydration.`,
            influence: `Systems (S): Harmonizes daily pacing with natural circadian and autonomic rhythms.`
          },
          'superpower': {
            leap: `Grant participants in ${focus} "telekinetic reach and zero-gravity joints" first, then reverse-engineer the mechanics using counterweights, swivels, and capillary feed lines.`,
            landing: `Add a lazy-Susan turntable, ratcheting hand tool, or gravity-fed dispenser so the hardest physical motion requires only two fingers of force.`,
            influence: `Agency (A): Eliminates physical strain while restoring independent pride.`
          },
          'simplify': {
            leap: `Strip away 50% of the coordination overhead in ${focus} by replacing multi-step checklists and scattered supplies with a single 4-slot self-service station.`,
            landing: `Run a 48-hour trial this week using existing furniture, a 1-page large-print visual card, and one designated handoff basket.`,
            influence: `Accomplishment (A): Removes decision fatigue and restores immediate daily autonomy.`
          },
          'random': {
            leap: `Collide ${focus} with a Brass Metronome and a Relay Baton: use a gentle rhythmic pulse to pace active intervals and a tangible physical token to signal clean duty handoffs.`,
            landing: `Use a physical wooden token or tea mug to mark who holds active stewardship during a 2-hour block, guaranteeing the off-duty partner 100% uninterrupted rest.`,
            influence: `Relationships (R): Makes shared responsibility tangible and guilt-free.`
          },
          'first-principles': {
            leap: `Deconstruct ${focus} down to its irreducible physical truth—passive gravity, clear sightlines, stable posture, and direct human warmth—before adding any secondary gear.`,
            landing: `Rearrange the existing room or site layout in 15 minutes today so the natural path of least resistance automatically supports ${focus}.`,
            influence: `Agency (A): Aligns the physical environment with effortless daily habits.`
          },
          'root-cause': {
            leap: `Trace the 5 Whys behind stalls in ${focus}: drop-offs rarely come from lack of motivation—they trace back to micro-frictions during the transition into the activity.`,
            landing: `Pre-stage tomorrow's first 5 minutes tonight (tools laid out, chair angled, lighting set) so starting tomorrow requires zero executive decision-making.`,
            influence: `Engagement (E): Dissolves initiation friction at the root cause.`
          },
          'sensory-bridge': {
            leap: `Shift ${focus} from verbal instructions to somatic and sensory grounding—using 60 BPM acoustic rhythm, warm 2700K illumination, and familiar tactile textures to downregulate guarding.`,
            landing: `Begin each session with 3 minutes of slow breathing beside a tactile anchor (natural wood, warm tea, or aromatic herbs) before any active task begins.`,
            influence: `Positive Emotion (P): Calms sympathetic nervous system guarding through multi-sensory safety.`
          },
          'found-kinship': {
            leap: `Expand the support mesh around ${focus} beyond the immediate household by weaving neighbors, retired club peers, and local students into a low-friction chosen-kinship circle.`,
            landing: `Invite one neighbor ally or community partner for a fixed 90-minute Thursday session, creating social novelty while freeing the primary family coordinator.`,
            influence: `Relationships (R): Builds a resilient community safety net and protects family respite.`
          },
          'time-dilation': {
            leap: `Apply dual time-dilation to ${focus}: slow the immediate physical transition down to a calm 5-breath cadence while designing the station to endure as a 10-year heirloom habit.`,
            landing: `Replace rushed clock deadlines in ${focus} with an unhurried "golden-hour" window anchored to a daily household rhythm like morning tea or late-afternoon sun.`,
            influence: `Meaning (M): Replaces urgency anxiety with unhurried dignity and presence.`
          },
          'fmea': {
            leap: `Run a pre-mortem failure analysis on ${focus}: assume the #1 failure mode is mid-week exhaustion or a missed handoff, and install a passive mechanical guardrail before launch.`,
            landing: `Lock in a non-negotiable 3.5-hour weekly respite handoff with a named backup partner and post a red/green fatigue check card at the main station.`,
            influence: `Vitality (+H): Protects caregiver respite and prevents systemic burnout before it starts.`
          },
          'critical-path': {
            leap: `Sequence ${focus} strictly by hard physical dependencies—securing pathway clearance, lighting, and ergonomic seating on Day 1 before layering on any social or technical steps.`,
            landing: `Complete the single highest-leverage 10-minute physical clearance step before noon tomorrow and verify comfort in a live 5-minute walk-through.`,
            influence: `Safety & Flow (E): Eliminates early bottlenecks and builds compounding momentum.`
          },
          'perma-strengths': {
            leap: `Reframe ${focus} around VIA Signature Strengths (Curiosity, Craftsmanship, Mentorship) rather than deficit correction, turning every session into visible micro-mastery.`,
            landing: `End each session by recording one tangible win or story in a shared tabletop logbook so progress is celebrated as creative flourishing.`,
            influence: `PERMA Accomplishment & Meaning: Anchors daily effort in enduring personal strengths.`
          },
          'kinship-triad': {
            leap: `Choreograph ${focus} as a 3-Generation Kinship Triad: youth bring digital curiosity and energy, elders lead as domain mentors, and working-age caregivers receive protected respite.`,
            landing: `Schedule a 45-minute weekend triad session where the elder directs a hands-on micro-project with a younger partner while the primary caregiver steps away completely.`,
            influence: `Relationships (R): Distributes roles joyfully across generations while honoring elder dignity.`
          },
          'respite-pacing': {
            leap: `Enforce the Sustainable Sprint & Burnout Shield on ${focus}: treat caregiver stamina and participant energy as finite batteries that must recharge at 70% capacity, never 0%.`,
            landing: `Pair a 20-minute gentle chime pacing timer during active sessions with a locked-in 3.5-hour Saturday morning respite block for the primary supporter.`,
            influence: `Vitality (+H): Guarantees renewable emotional and physical stamina across the whole family.`
          },
          'ethical-dignity': {
            leap: `Enforce "Nothing About Me Without Me" across ${focus}: replace custodial supervision or rigid prescriptions with opt-in choice menus where the participant governs timing and pace.`,
            landing: `Offer a 2-choice visual menu at the start of each session (active hands-on role vs. relaxed advisory/curatorial role) so autonomy is honored every day.`,
            influence: `Meaning (M): Preserves unconditional human dignity, voice, and voluntary agency.`
          },
          'environmental-safety': {
            leap: `Audit the physical living-room floor of ${focus}: remove hidden trip hazards, glare, and awkward reaches so the physical environment guarantees safety passively.`,
            landing: `Verify 36-inch clear pathways, high-contrast edge markers, non-slip matting, and waist-high tool holsters before the next session begins.`,
            influence: `Health (+H): Grounds high aspirations in tangible physical ergonomics and fall prevention.`
          },
          'boundary-dissolution': {
            leap: `Dissolve the artificial border between "rehabilitation/work" and "creative craft" in ${focus}: separate human identity from temporary physical or logistical constraints.`,
            landing: `Frame the daily routine around curating, mentoring, or crafting a real household artifact so the functional goal happens naturally as a byproduct of joy.`,
            influence: `Distinctions (D): Anchors motivation in unaffected passions rather than clinical pathology.`
          },
          'system-fractal': {
            leap: `Zoom between the micro-action and the 24-hour whole-person ecosystem in ${focus}: align local task mechanics with circadian daylight, vagal tone, and restorative sleep.`,
            landing: `Schedule the primary 15-minute active block during morning natural daylight and precede it with 5 minutes of 4-7-8 breathwork to steady autonomic balance.`,
            influence: `Systems (S): Connects micro-habits to whole-body circadian and autonomic vitality.`
          },
          'feedback-loop': {
            leap: `Break the friction-fatigue-avoidance loop in ${focus} at its lowest-energy link by inserting a rewarding 2-minute social or sensory micro-win right at the start.`,
            landing: `Pair the first 2 minutes of ${focus} with a favorite song, warm beverage handoff, or partner check-in so every cycle reinforces positive momentum.`,
            influence: `Relationships (R): Replaces avoidance cycles with a self-reinforcing loop of shared warmth.`
          },
          'perspective-inversion': {
            leap: `Triangulate ${focus} through 3 distinct lenses simultaneously: the Specialist's safety mechanics, the Participant's lived daily energy, and the Future Self's pride 6 months from now.`,
            landing: `Write down the 1 non-negotiable safety boundary, the 1 biggest daily annoyance to drop, and the 1 joyful milestone to celebrate this month on a single index card.`,
            influence: `Perspectives (P): Harmonizes safety precision with lived empathy and future hope.`
          },
          'porters-five-forces': {
            leap: `Eliminate single-point bottlenecks and vendor lock-in around ${focus}: build a sovereign, zero-subscription workflow using modular household and community-owned resources.`,
            landing: `Document the setup on a 1-page open card using standard off-the-shelf bins and local peer swap networks so any partner can maintain it at $0 recurring cost.`,
            influence: `Accomplishment (A): Establishes long-term structural resilience and local sovereignty.`
          }
        };
        const customMech = (isCreativeMode && creativeMechanisms[sId]) ? creativeMechanisms[sId] : mechanismByStrategy[sId];
        if (customMech) {
          const careInfluence: string | undefined = 'influence' in customMech && typeof customMech.influence === 'string'
            ? customMech.influence
            : undefined;
          insights = [
            {
              text: customMech.leap,
              ...(mode === 'care' && careInfluence ? { influence: careInfluence } : {})
            },
            {
              text: customMech.landing,
              ...(mode === 'care' && { influence: `Respite & Sustainability: $0 immediate action step that protects energy and weekly respite.` })
            }
          ];
        } else {
          insights = [
            {
              text: `Apply ${strategyName} to ${focus}: convert the primary point of daily friction into a passive, self-guided station that works with natural household habits.`,
              ...(mode === 'care' && { influence: `PERMA+H Asset Framing: Builds everyday confidence and comfort without adding extra burden.` })
            },
            {
              text: `Run a 48-hour, $0 trial of this setup with one family member or neighbor ally, keeping only the steps that feel effortless and protect weekly respite.`,
              ...(mode === 'care' && { influence: `Respite Invariant: Protects caregiver rest and keeps the routine low-stress.` })
            }
          ];
        }
      }

      return {
        strategyName,
        insights
      };
    });
  }

  /**
   * Translates text or a structured object into the specified target language using Gemini.
   */
  async translateContent(
    content: string | Record<string, unknown>,
    targetLanguage: string,
    contentType = 'general'
  ): Promise<{ translatedText?: string; translated?: Record<string, unknown> }> {
    return this._withRetries(async () => {
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: this.getAuthHeaders({
          'Content-Type': 'application/json'
        }),
        body: JSON.stringify({
          content,
          targetLanguage,
          contentType
        })
      });

      if (!response.ok) {
        let errorMsg = `Server returned ${response.status} ${response.statusText}`;
        try {
          const errData = await response.json();
          if (errData && errData.error) errorMsg = errData.error;
        } catch {
          // Ignore parsing error
        }
        throw new Error(errorMsg);
      }

      this.recordUsageFromHeaders(response, '/api/translate');
      return response.json();
    });
  }

  /**
   * Exports saved items into a standardized DPO (Direct Preference Optimization) JSONL dataset format.
   */
  exportDpoDataset(savedItems: SavedItem[], orcidId?: string, orcidName?: string): string {
    const lines: string[] = [];

    // Header metadata record
    const meta = {
      _metadata: {
        format: 'DPO_JSONL_PAIRWISE_PREFERENCES',
        version: '1.0.0',
        license: 'Apache-2.0',
        creator: orcidName || 'Pivot & Pulse Researcher',
        orcid: orcidId ? `https://orcid.org/${orcidId}` : 'https://orcid.org/0009-0008-1372-5381',
        exportedAt: new Date().toISOString(),
        alignmentFramework: 'UPenn PERMA+H & VIA Character Strengths'
      }
    };
    lines.push(JSON.stringify(meta));

    savedItems.forEach((item) => {
      if (item.type === 'insight') {
        const prompt = `[Goal/Problem]: ${item.problem}\n[Strategy]: ${item.strategyName}`;
        const chosen = item.text;
        const rejected = `Generic advice: Try harder and adhere to standard protocols without adapting your environment or activating signature strengths.`;

        lines.push(JSON.stringify({
          prompt,
          chosen,
          rejected,
          strategy: item.strategyName,
          type: 'insight'
        }));
      } else if (item.type === 'care-plan') {
        const prompt = `[Clinical Support Challenge]: ${item.problem}\n[Task]: Synthesize a personalized, PERMA+H aligned Care Plan.`;
        const chosen = JSON.stringify(item.plan, null, 2);
        const rejected = JSON.stringify({
          personGoal: "Patient must follow protocol",
          keyInterventions: ["Take meds as ordered", "Do not miss appointments"],
          monitoringPlan: ["Track vitals"],
          guidanceAndEducation: ["Read standard brochure"],
          positiveAchievements: ["None reported"],
          recommendations: ["Return in 3 months"]
        }, null, 2);

        lines.push(JSON.stringify({
          prompt,
          chosen,
          rejected,
          type: 'care-plan'
        }));
      } else if (item.type === 'creative-plan') {
        const prompt = `[Creative Challenge]: ${item.problem}\n[Task]: Synthesize an actionable Creative Plan.`;
        const chosen = JSON.stringify(item.plan, null, 2);
        const rejected = JSON.stringify({
          conceptualGoal: "Solve problem",
          criticalPath: ["Step 1", "Step 2"],
          riskAssessment: ["High risk"],
          requiredResources: ["Budget"],
          milestones: ["Finish"],
          nextSteps: ["Start working"]
        }, null, 2);

        lines.push(JSON.stringify({
          prompt,
          chosen,
          rejected,
          type: 'creative-plan'
        }));
      }
    });

    return lines.join('\n');
  }

  /**
   * Checks on-device local AI availability (Chrome Prompt API, Local Ollama, Google LiteRT-LM, WebGPU)
   */
  async checkOnDeviceCapabilities(options?: { probeLoopback?: boolean }): Promise<{
    chromeAiAvailable: boolean;
    ollamaAvailable: boolean;
    ollamaModels: string[];
    litertAvailable: boolean;
    litertModels: string[];
    webGpuAvailable: boolean;
  }> {
    let chromeAiAvailable = false;
    try {
      const g = globalThis as unknown as {
        LanguageModel?: { availability?: () => Promise<string> };
        ai?: { languageModel?: { capabilities?: () => Promise<{ available?: string }> } };
      };
      if (typeof g.LanguageModel?.availability === 'function') {
        const avail = await g.LanguageModel.availability();
        chromeAiAvailable = Boolean(avail && avail !== 'unavailable' && avail !== 'no');
      } else if (typeof g.ai?.languageModel?.capabilities === 'function') {
        const cap = await g.ai.languageModel.capabilities();
        chromeAiAvailable = Boolean(cap && cap.available !== 'no' && cap.available !== 'unavailable');
      }
    } catch {
      chromeAiAvailable = false;
    }

    let webGpuAvailable = false;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (typeof navigator !== 'undefined' && 'gpu' in navigator && (navigator as any).gpu) {
        webGpuAvailable = true;
      }
    } catch {
      webGpuAvailable = false;
    }

    let ollamaAvailable = false;
    let ollamaModels: string[] = [];
    let litertAvailable = false;
    let litertModels: string[] = [];

    const isLocalhost = typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (isLocalhost || options?.probeLoopback) {
      try {
        const res = await fetch('/api/local-llm/status');
        if (res.ok) {
          const data = await res.json();
          ollamaAvailable = !!data.available;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ollamaModels = (data.models || []).map((m: any) => m.name || m);
          litertAvailable = !!data.litertAvailable;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          litertModels = (data.litertModels || []).map((m: any) => m.id || m.name || m);
        }
      } catch {
        ollamaAvailable = false;
      }
    }

    // Direct loopback probe for Google LiteRT-LM only when explicitly requested,
    // avoiding unsolicited browser console 504/connection-refused noise on initial load.
    if (options?.probeLoopback && !litertAvailable && typeof window !== 'undefined') {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 800);
        const res = await fetch('http://127.0.0.1:9379/v1/models', { signal: controller.signal });
        clearTimeout(timeout);
        if (res.ok) {
          const data = await res.json();
          litertAvailable = true;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          litertModels = (data.data || []).map((m: any) => m.id || m.name || m);
        }
      } catch {
        litertAvailable = false;
      }
    }

    return { chromeAiAvailable, ollamaAvailable, ollamaModels, litertAvailable, litertModels, webGpuAvailable };
  }

  /**
   * Pre-warms the local model in workstation GPU VRAM (keep_alive: permanent)
   */
  async prewarmLocalVram(model = 'pivotpulse'): Promise<boolean> {
    try {
      const res = await fetch('/api/local-llm/prewarm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model })
      });
      if (res.ok) {
        const data = await res.json();
        return !!data.success;
      }
    } catch {
      // ignore
    }
    return false;
  }

  private hasChromeBuiltInAiSurface(): boolean {
    const g = globalThis as unknown as {
      LanguageModel?: { create?: unknown };
      ai?: { languageModel?: { create?: unknown } };
    };
    return typeof g.LanguageModel?.create === 'function' || typeof g.ai?.languageModel?.create === 'function';
  }

  private async createChromeBuiltInAiSession(
    systemPrompt: string
  ): Promise<{ prompt: (p: string) => Promise<string>; destroy?: () => void } | null> {
    const g = globalThis as unknown as {
      LanguageModel?: {
        create?: (opts: { initialPrompts?: { role: string; content: string }[] }) => Promise<{
          prompt: (p: string) => Promise<string>;
          destroy?: () => void;
        }>;
      };
      ai?: {
        languageModel?: {
          create?: (opts: { systemPrompt: string }) => Promise<{
            prompt: (p: string) => Promise<string>;
            destroy?: () => void;
          }>;
        };
      };
    };
    if (typeof g.LanguageModel?.create === 'function') {
      return g.LanguageModel.create({
        initialPrompts: [{ role: 'system', content: systemPrompt }],
      });
    }
    if (typeof g.ai?.languageModel?.create === 'function') {
      return g.ai.languageModel.create({ systemPrompt });
    }
    return null;
  }
}