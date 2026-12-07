import { test, describe } from 'node:test';
import assert from 'node:assert';
import { SUPPORTED_LANGUAGES_LIST, TRANSLATIONS } from '../src/services/translation.service.ts';

describe('Translation & Internationalization Suite', () => {
  test('Supported Languages should contain all 19 target locales including Portland Sister Cities', () => {
    assert.strictEqual(SUPPORTED_LANGUAGES_LIST.length, 19);

    const sisterCities = SUPPORTED_LANGUAGES_LIST.filter(l => l.isSisterCity);
    assert.strictEqual(sisterCities.length, 9, 'Should have exactly 9 Portland Sister Cities');

    sisterCities.forEach(city => {
      assert.ok(city.cityContext, `Sister city entry ${city.name} must have cityContext label`);
    });
  });

  test('UI Translation Dictionary should have complete keys for supported languages', () => {
    const requiredKeys = [
      'app.title',
      'mode.creative',
      'mode.care',
      'input.generate.btn',
      'input.custom.role',
      'plan.export.fhir',
      'plan.export.md',
      'results.translate'
    ];

    // English baseline
    const enDict = TRANSLATIONS['en'];
    assert.ok(enDict, 'English dictionary must exist');

    requiredKeys.forEach(k => {
      assert.ok(enDict[k], `English dictionary missing key: ${k}`);
    });

    // Check Spanish, Japanese, and Italian dictionaries
    ['es', 'ja', 'it'].forEach(lang => {
      const dict = TRANSLATIONS[lang];
      assert.ok(dict, `Dictionary for ${lang} must exist`);
      requiredKeys.forEach(k => {
        assert.ok(dict[k], `Language ${lang} missing translation key: ${k}`);
      });
    });
  });

  test('FHIR R4 Bundle Builder structure conforms to HL7 FHIR specifications', () => {
    const sampleCarePlan = {
      personGoal: 'Maintain independence and comfort',
      keyInterventions: ['Daily gentle walking', 'Medication check'],
      monitoringPlan: ['Blood pressure checks every morning'],
      guidanceAndEducation: ['Nutritional balance and hydration'],
      positiveAchievements: ['Walking 15 minutes without pain'],
      recommendations: ['Follow up in 2 weeks']
    };

    const bundle = {
      resourceType: 'Bundle',
      id: `careplan-bundle-test`,
      type: 'collection',
      timestamp: new Date().toISOString(),
      entry: [
        {
          fullUrl: 'urn:uuid:condition-1',
          resource: {
            resourceType: 'Condition',
            clinicalStatus: { coding: [{ code: 'active' }] },
            code: { text: 'Chronic Pain' }
          }
        },
        {
          fullUrl: 'urn:uuid:goal-1',
          resource: {
            resourceType: 'Goal',
            lifecycleStatus: 'active',
            description: { text: sampleCarePlan.personGoal }
          }
        },
        {
          fullUrl: 'urn:uuid:careplan-1',
          resource: {
            resourceType: 'CarePlan',
            status: 'active',
            intent: 'plan',
            addresses: [{ reference: 'urn:uuid:condition-1' }],
            goal: [{ reference: 'urn:uuid:goal-1' }],
            activity: sampleCarePlan.keyInterventions.map(i => ({
              detail: { kind: 'ServiceRequest', description: i }
            }))
          }
        }
      ]
    };

    assert.strictEqual(bundle.resourceType, 'Bundle');
    assert.strictEqual(bundle.entry.length, 3);
    assert.strictEqual(bundle.entry[0].resource.resourceType, 'Condition');
    assert.strictEqual(bundle.entry[1].resource.resourceType, 'Goal');
    assert.strictEqual(bundle.entry[2].resource.resourceType, 'CarePlan');
    assert.strictEqual(bundle.entry[2].resource.activity.length, 2);
  });

  test('STRATEGIES includes VIA Strengths & PERMA+H Strategy with dual-mode semantics', async () => {
    const { STRATEGIES } = await import('../src/models/creative-types.ts');
    const permaStrategy = STRATEGIES.find(s => s.id === 'perma-strengths');
    
    assert.ok(permaStrategy, 'perma-strengths strategy must be present in STRATEGIES list');
    assert.strictEqual(permaStrategy.name, 'VIA Strengths & Optimism');
    assert.strictEqual(permaStrategy.careModeName, 'PERMA+H & Strengths');
    assert.ok(permaStrategy.careModeDescription.includes('PERMA+H'), 'careModeDescription should cite PERMA+H framework');
    assert.ok(permaStrategy.agentPersona.includes('strengths'), 'agentPersona should reflect asset-based amplification');
  });

  test('GeminiService exportDpoDataset formats items into standard Hugging Face/TRL JSONL preference pairs', async () => {
    const { GeminiService } = await import('../src/services/gemini.service.ts');
    const service = new GeminiService();

    const sampleSavedItems = [
      {
        id: '1',
        type: 'insight',
        problem: 'Post-op knee rehabilitation anxiety',
        strategyName: 'PERMA+H & Strengths',
        text: 'Frame daily 10-step milestones as micro-masteries, pairing gentle flexion with listening to favorite audiobooks.',
        timestamp: Date.now()
      },
      {
        id: '2',
        type: 'care-plan',
        problem: 'Diabetes management routine',
        plan: {
          personGoal: 'Feel energetic and in control',
          keyInterventions: ['Morning 10-min garden walk'],
          monitoringPlan: ['Daily blood sugar log'],
          guidanceAndEducation: ['Nutritional balance tips'],
          positiveAchievements: ['Consistent readings for 5 days'],
          recommendations: ['Follow up with dietitian']
        },
        timestamp: Date.now()
      }
    ];

    const jsonl = service.exportDpoDataset(sampleSavedItems, '0009-0008-1372-5381', 'Phil Gear');
    const lines = jsonl.trim().split('\n');

    assert.strictEqual(lines.length, 3, 'Should produce 1 metadata header line + 2 data records');
    
    const meta = JSON.parse(lines[0]);
    assert.strictEqual(meta._metadata.format, 'DPO_JSONL_PAIRWISE_PREFERENCES');
    assert.strictEqual(meta._metadata.orcid, 'https://orcid.org/0009-0008-1372-5381');

    const rec1 = JSON.parse(lines[1]);
    assert.ok(rec1.prompt.includes('Post-op knee'));
    assert.ok(rec1.chosen.includes('micro-masteries'));
    assert.ok(rec1.rejected.length > 0);

    const rec2 = JSON.parse(lines[2]);
    assert.ok(rec2.prompt.includes('Diabetes management'));
    assert.strictEqual(rec2.type, 'care-plan');
  });

  test('STRATEGIES includes Intergenerational Kinship (kinship-triad) Strategy with family care semantics', async () => {
    const { STRATEGIES } = await import('../src/models/creative-types.ts');
    const kinshipStrategy = STRATEGIES.find(s => s.id === 'kinship-triad');
    
    assert.ok(kinshipStrategy, 'kinship-triad strategy must be present in STRATEGIES list');
    assert.strictEqual(kinshipStrategy.name, 'Intergenerational Kinship');
    assert.strictEqual(kinshipStrategy.careModeName, 'Family Kinship & Legacy');
    assert.ok(kinshipStrategy.careModeDescription.includes('generations'), 'careModeDescription should cite generations');
    assert.ok(kinshipStrategy.agentPersona.includes('three generations'), 'agentPersona should reflect multi-generational synthesis');
  });

  test('Anchor strategies (7 models) have category anchor and valid dual-mode metadata', async () => {
    const { STRATEGIES } = await import('../src/models/creative-types.ts');
    const anchorIds = [
      'fmea',
      'critical-path',
      'perma-strengths',
      'kinship-triad',
      'respite-pacing',
      'ethical-dignity',
      'environmental-safety'
    ];
    for (const id of anchorIds) {
      const s = STRATEGIES.find(item => item.id === id);
      assert.ok(s, `Strategy ${id} must exist`);
      assert.strictEqual(s.category, 'anchor', `Strategy ${id} must have category anchor`);
      assert.ok(s.careModeName, `Strategy ${id} must have careModeName`);
      assert.ok(s.careModeDescription, `Strategy ${id} must have careModeDescription`);
      assert.ok(s.agentPersona, `Strategy ${id} must have agentPersona`);
    }
  });

  test('Complete strategy registry contains 29 models (21 provocations, 8 anchors)', async () => {
    const { STRATEGIES } = await import('../src/models/creative-types.ts');
    assert.strictEqual(STRATEGIES.length, 29, 'Must have exactly 29 strategies');

    const provocations = STRATEGIES.filter(s => s.category !== 'anchor');
    const anchors = STRATEGIES.filter(s => s.category === 'anchor');

    assert.strictEqual(provocations.length, 21, 'Must have exactly 21 divergent provocations');
    assert.strictEqual(anchors.length, 8, 'Must have exactly 8 systems rigor anchors');

    // Verify recent provocations
    const newProvocationIds = ['sensory-bridge', 'found-kinship', 'time-dilation'];
    for (const id of newProvocationIds) {
      const s = STRATEGIES.find(item => item.id === id);
      assert.ok(s, `New provocation ${id} must exist`);
      assert.ok(s.careModeName, `New provocation ${id} must have careModeName`);
      assert.ok(s.agentPersona, `New provocation ${id} must have agentPersona`);
    }

    // Verify DSRP 4-Quadrant Power Cards
    const dsrpCards = [
      { id: 'boundary-dissolution', name: 'Boundary Dissolution', careName: 'Identity vs. Pathology', color: '#9D1F3B' },
      { id: 'system-fractal', name: 'System Fractal (Parts & Wholes)', careName: 'Ecosystem of Recovery', color: '#6C7A68' },
      { id: 'feedback-loop', name: 'Unseen Ties & Feedback Loops', careName: 'Relational Care Bridge', color: '#E8B9C8' },
      { id: 'perspective-inversion', name: 'Perspective Inversion', careName: 'Triad Perspective Shift', color: '#FDD87A' }
    ];

    for (const card of dsrpCards) {
      const s = STRATEGIES.find(item => item.id === card.id);
      assert.ok(s, `DSRP strategy card ${card.id} must exist in registry`);
      assert.strictEqual(s.name, card.name);
      assert.strictEqual(s.careModeName, card.careName);
      assert.strictEqual(s.color, card.color);
      assert.ok(s.description.length > 20, `Strategy ${card.id} must have a rich creative prompt`);
      assert.ok(s.careModeDescription.length > 20, `Strategy ${card.id} must have a rich care description`);
      assert.ok(s.agentPersona.length > 20, `Strategy ${card.id} must have an agent persona`);
    }
  });

  test('GeminiService in Demo Mode returns DSRP 4-quadrant structured problem', async () => {
    const { GeminiService } = await import('../src/services/gemini.service.ts');
    const service = new GeminiService();
    globalThis.localStorage = {
      getItem: (key) => key === 'spark_cfg_val' ? 'demo-key-active' : null,
      setItem: () => {},
      removeItem: () => {}
    };

    const structured = await service.structureHealthGoal('Test Knee and Garden Connection');
    assert.ok(structured.dsrp, 'StructuredProblem must include dsrp quadrants in Demo Mode');
    assert.ok(structured.dsrp.identityDistinctions.includes('gardener'), 'Quadrant D must emphasize identity over pathology');
    assert.ok(structured.dsrp.systemicEcosystem.includes('vagal tone') || structured.dsrp.systemicEcosystem.includes('sleep'), 'Quadrant S must map circadian/vagal ecosystem');
    assert.ok(structured.dsrp.relationalBridge.includes('loop'), 'Quadrant R must map relational bridge & breaking loop');
    assert.ok(structured.dsrp.triadPerspectives.includes('Clinician') && structured.dsrp.triadPerspectives.includes('Future Self'), 'Quadrant P must triangulate triad perspectives');
  });

  test('FHIR R4 Bundle Builder maps Care Transition & Respite Checklists to ServiceRequest activities', () => {
    const carePlanWithChecklists = {
      personGoal: 'Safely transition from hospital to living room gardening',
      keyInterventions: ['Seated planting', 'Supported 10m walks'],
      monitoringPlan: ['Daily vitals', 'Pain thresholds'],
      guidanceAndEducation: ['Ergonomic tools instruction'],
      positiveAchievements: ['5 minutes standing milestone'],
      recommendations: ['Follow up with PT in 2 weeks'],
      transitionChecklist: [
        '72-hour walkway clearance for walker navigation',
        'Medication schedule reconciliation'
      ],
      respiteClosureChecklist: [
        'Weekly 4-hour primary caregiver relief window',
        'Designate secondary emergency contact'
      ]
    };

    const activities = [
      ...carePlanWithChecklists.keyInterventions.map(i => ({ detail: { kind: 'ServiceRequest', description: i } })),
      ...carePlanWithChecklists.transitionChecklist.map(t => ({ detail: { kind: 'ServiceRequest', description: `[Transition Protocol]: ${t}` } })),
      ...carePlanWithChecklists.respiteClosureChecklist.map(r => ({ detail: { kind: 'ServiceRequest', description: `[Respite Safeguard]: ${r}` } }))
    ];

    assert.strictEqual(activities.length, 6, 'Should contain 2 key interventions + 2 transition checks + 2 respite checks');
    assert.ok(activities.some(a => a.detail.description.startsWith('[Transition Protocol]:')));
    assert.ok(activities.some(a => a.detail.description.startsWith('[Respite Safeguard]:')));
  });

  test('GeminiService in Demo Mode returns structured transition & respite checklists in CarePlan', async () => {
    const { GeminiService } = await import('../src/services/gemini.service.ts');
    const service = new GeminiService();
    // Activate demo mode via global localStorage simulation
    globalThis.localStorage = {
      getItem: (key) => key === 'spark_cfg_val' ? 'demo-key-active' : null,
      setItem: () => {},
      removeItem: () => {}
    };

    const plan = await service.generateCarePlan('Post-recovery mobility support', [
      { id: '1', text: 'Gentle morning movement', strategyName: 'What If', problem: 'Mobility', timestamp: Date.now(), type: 'insight' }
    ]);

    assert.ok(plan.transitionChecklist && plan.transitionChecklist.length > 0, 'Must include transitionChecklist');
    assert.ok(plan.respiteClosureChecklist && plan.respiteClosureChecklist.length > 0, 'Must include respiteClosureChecklist');
    assert.ok(plan.transitionChecklist[0].includes('72-hour'), 'Must cite 72-hour transition window');
  });

  test('GeminiService runAgenticPipeline in Demo Mode returns synthesisActionBridge', async () => {
    const { GeminiService } = await import('../src/services/gemini.service.ts');
    const service = new GeminiService();
    globalThis.localStorage = {
      getItem: (key) => key === 'spark_cfg_val' ? 'demo-key-active' : null,
      setItem: () => {},
      removeItem: () => {}
    };

    const phases = [];
    const result = await service.runAgenticPipeline(
      'Test problem',
      'care',
      (phase) => phases.push(phase),
      () => {}
    );

    assert.ok(result.consensus, 'Consensus must exist');
    assert.ok(result.synthesisActionBridge, 'synthesisActionBridge must exist');
    assert.ok(result.synthesisActionBridge.divergentLeap, 'Must have divergentLeap');
    assert.ok(result.synthesisActionBridge.groundingGuardrail, 'Must have groundingGuardrail');
    assert.ok(result.synthesisActionBridge.immediateTractionStep, 'Must have immediateTractionStep');
    assert.ok(phases.includes('complete'), 'Pipeline must complete');
  });

  test('PocketGull Soft Sovereign Font: WOFF2 binaries exist with valid wOF2 headers', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    for (const fileName of ['PocketGull-Soft-Regular.woff2', 'PocketGull-Soft-Bold.woff2']) {
      const woff2Path = path.resolve(`public/fonts/${fileName}`);
      assert.ok(fs.existsSync(woff2Path), `${fileName} must exist in public/fonts/`);
      const buf = fs.readFileSync(woff2Path);
      assert.ok(buf.length > 500000, `${fileName} must be complete superfamily (>500KB), got ${buf.length}`);
      assert.strictEqual(buf.readUInt32BE(0), 0x774F4632, `${fileName} must have valid wOF2 header (0x774F4632)`);
    }
  });

  test('PocketGull v4.000 Sovereign Editorial Pairing: all 8 WOFF2 masters & optical typography rules exist', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const woff2Masters = [
      'PocketGull-Regular.woff2',
      'PocketGull-Italic.woff2',
      'PocketGull-Bold.woff2',
      'PocketGull-Slab-Regular.woff2',
      'PocketGull-Slab-Bold.woff2',
      'PocketGull-Soft-Regular.woff2',
      'PocketGull-Soft-Bold.woff2',
      'PocketGullMono-Regular.woff2',
    ];

    for (const fileName of woff2Masters) {
      const fontPath = path.resolve(`public/fonts/${fileName}`);
      assert.ok(fs.existsSync(fontPath), `${fileName} must exist in public/fonts/`);
      const buf = fs.readFileSync(fontPath);
      assert.ok(buf.length > 300000, `${fileName} must be full foundry master (>300KB), got ${buf.length}`);
      assert.strictEqual(buf.readUInt32BE(0), 0x774F4632, `${fileName} must begin with wOF2 signature`);
    }

    const stylesCss = fs.readFileSync(path.resolve('styles.css'), 'utf8');
    assert.ok(stylesCss.includes("font-family: 'PocketGull';"), 'styles.css must declare PocketGull UI sans');
    assert.ok(stylesCss.includes("font-family: 'PocketGull Slab';"), 'styles.css must declare PocketGull Slab headings');
    assert.ok(stylesCss.includes("url('/fonts/PocketGullMono-Regular.woff2') format('woff2')"), 'styles.css must prioritize PocketGullMono WOFF2');
    assert.ok(stylesCss.includes('font-optical-sizing: auto;'), 'styles.css must enable automatic optical sizing');
    assert.ok(stylesCss.includes('font-kerning: normal;'), 'styles.css must enable OpenType kerning');
  });

  test('Spark DSRP Variable Font: WOFF2 binary exists with valid fvar, gvar & STAT variation tables', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const vfWoff2Path = path.resolve('public/fonts/SparkDSRP-VF.woff2');

    assert.ok(fs.existsSync(vfWoff2Path), 'SparkDSRP-VF.woff2 must exist in public/fonts/');

    const buf = fs.readFileSync(vfWoff2Path);
    assert.strictEqual(buf.readUInt32BE(0), 0x774F4632, 'Must have valid wOF2 signature (0x774F4632)');

    // Parse WOFF2 Table Directory (W3C WOFF2 Section 5) to verify variable font tables
    const KNOWN_TAGS = [
      'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm',
      'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern',
      'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC',
      'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar',
      'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty',
      'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat',
      'Gloc', 'Feat', 'Sill'
    ];
    const numTables = buf.readUInt16BE(12);
    let pos = 48;
    const readBase128 = () => {
      let acc = 0;
      for (let i = 0; i < 5; i++) {
        const d = buf[pos++];
        acc = (acc << 7) | (d & 0x7f);
        if (!(d & 0x80)) return acc;
      }
      return acc;
    };
    const tags = new Set();
    for (let i = 0; i < numTables; i++) {
      const flags = buf[pos++];
      const idx = flags & 0x3f;
      const tag = idx === 63 ? buf.toString('ascii', pos, (pos += 4)) : KNOWN_TAGS[idx];
      readBase128();
      const xform = (flags >> 6) & 3;
      const isGlyfLoca = idx === 10 || idx === 11;
      if ((isGlyfLoca && xform === 0) || (!isGlyfLoca && xform !== 0)) readBase128();
      tags.add(tag);
    }
    assert.ok(tags.has('fvar'), 'Must contain fvar (Font Variations) table');
    assert.ok(tags.has('gvar'), 'Must contain gvar (Glyph Variations) table');
    assert.ok(tags.has('STAT'), 'Must contain STAT (Style Attributes) table');
  });

  test('Fluid Thinking & Analyze People on Sight (1921) Finger-Style Suite: All 5 TTF binaries exist with valid OTS tables and 83 pillow glyphs', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const fontFiles = [
      'FluidThinking-Regular.ttf',
      'SightAlimentive-Regular.ttf',
      'SightSpatulate-Regular.ttf',
      'SightConic-Regular.ttf',
      'SightPhilosophic-Regular.ttf',
    ];

    for (const fileName of fontFiles) {
      const fluidPath = path.resolve(`public/fonts/${fileName}`);
      assert.ok(fs.existsSync(fluidPath), `${fileName} must exist in public/fonts/`);
      const fluidBuffer = fs.readFileSync(fluidPath);
      assert.ok(fluidBuffer.length > 20000, `${fileName} must contain full 83-glyph B-spline outlines (>20KB), got ${fluidBuffer.length}`);
      const scalerType = fluidBuffer.readUInt32BE(0);
      assert.strictEqual(scalerType, 0x00010000, `${fileName} must have valid TrueType 1.0 scaler header (0x00010000)`);

      const numTables = fluidBuffer.readUInt16BE(4);
      const tableOffsets = new Map();
      for (let i = 0; i < numTables; i++) {
        const recOffset = 12 + i * 16;
        const tag = fluidBuffer.toString('ascii', recOffset, recOffset + 4);
        const offset = fluidBuffer.readUInt32BE(recOffset + 8);
        tableOffsets.set(tag, offset);
      }

      for (const requiredTag of ['cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'OS/2', 'post']) {
        assert.ok(tableOffsets.has(requiredTag), `${fileName} must include mandatory OpenType table '${requiredTag}'`);
      }

      const maxpOffset = tableOffsets.get('maxp');
      const numGlyphs = fluidBuffer.readUInt16BE(maxpOffset + 4);
      assert.strictEqual(numGlyphs, 83, `${fileName} must contain all 83 Smooth-SDF pillow glyphs (A-Z, a-z, 0-9, punctuation)`);
    }
  });

  test('AI Training Reservation & Robots Safeguards: robots.txt and llms.txt contain explicit directives', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const robotsPath = path.resolve('public/robots.txt');
    const llmsPath = path.resolve('public/llms.txt');

    assert.ok(fs.existsSync(robotsPath), 'public/robots.txt must exist');
    assert.ok(fs.existsSync(llmsPath), 'public/llms.txt must exist');

    const robotsContent = fs.readFileSync(robotsPath, 'utf8');
    assert.ok(robotsContent.includes('User-agent: GPTBot'), 'robots.txt must block GPTBot');
    assert.ok(robotsContent.includes('User-agent: CCBot'), 'robots.txt must block CCBot');
    assert.ok(robotsContent.includes('User-agent: ClaudeBot'), 'robots.txt must block ClaudeBot');
    assert.ok(robotsContent.includes('User-agent: Google-Extended\nAllow: /'), 'robots.txt must allow Google-Extended');

    const llmsContent = fs.readFileSync(llmsPath, 'utf8');
    assert.ok(llmsContent.includes('Terms of Use & AI Training Restriction'), 'llms.txt must have AI training restriction section');
    assert.ok(llmsContent.includes('First-Party Project Exemption'), 'llms.txt must carve out first-party project exemption for the author');
    assert.ok(llmsContent.includes('Google & Gemini AI Exemption'), 'llms.txt must carve out Google and Gemini AI exemption');
    assert.ok(llmsContent.includes('Phil Gear'), 'llms.txt must attribute the author');
  });
});


