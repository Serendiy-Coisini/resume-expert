import assert from "node:assert/strict";
import { test, mock } from "node:test";
import { TEMPLATES, getPageMarginValues, renderTemplateHTML } from "@/lib/resume-templates";
import {
  A4_PAPER_WIDTH_PX,
  A4_PAPER_HEIGHT_PX,
  buildPreviewSrcDocHTML,
} from "@/components/shared/resume-template-view";
import { useResumeStore, getResumeSourceKey, isCompleteAnalysisResult } from "@/store/resume-store";
import { useLegoDesignerStore } from "@/store/lego-designer-store";
import { useAIConfigStore, getAIHeaders } from "@/store/ai-config-store";
import { buildLegoSchemaFromResume } from "@/lib/lego-adapter";
import {
  buildFollowUpQuestions,
  runMockResumeAnalysis,
  runMockResumeAnalysisStream,
} from "@/services/ai/resumeAgent.mock";
import { formatResumeAsText } from "@/lib/utils";
import { generateResumeDocx } from "@/lib/docx-exporter";
import {
  renderJDAnalysisHTML,
  renderDiagnosisAndMatchHTML,
  renderInterviewPrepHTML,
} from "@/lib/export-analysis-pdf";
import { sanitizePrintHTML } from "@/lib/safe-html";
import * as client from "@/lib/ai/client";
import * as safeFetch from "@/lib/ai/safe-fetch";
import { getAIConfig } from "@/lib/ai/config";
import type { AnalysisResult, UserInput } from "@/types/resume";

function createSampleCompleteResult(): AnalysisResult {
  return {
    jdAnalysis: {
      responsibilities: ["负责核心架构演进"],
      hardRequirements: ["3年以上研发经验"],
      implicitRequirements: ["跨团队推动能力"],
      keywords: ["TypeScript", "Next.js"],
      idealCandidate: "具备全栈视野的工程师",
      coreCompetencies: [{ name: "系统设计", importance: "high", description: "高可用架构设计" }],
    },
    diagnosis: {
      overallScore: 78,
      dimensionScores: [{ dimension: "岗位匹配度", score: 78, comment: "契合度较高" }],
      mainIssues: ["缺少延迟指标"],
      prioritySuggestions: ["补充 P99 指标"],
    },
    matchItems: [
      {
        jdRequirement: "TypeScript 实战",
        resumeEvidence: "主导 Next.js 应用重构",
        evidenceStrength: "strong",
        needsSupplement: false,
        optimizationSuggestion: "保持",
      },
    ],
    followUpQuestions: [
      {
        id: "fu-1",
        question: "请补充峰值 QPS？",
        purpose: "量化高并发成果",
        userAnswer: "",
        presetBullet: "主导网关优化，支撑 10万 QPS",
        generatedBullet: "",
      },
    ],
    optimizedItems: [
      {
        id: "opt-1",
        section: "职业摘要",
        before: "3年全栈工程师，熟悉 React 与 Node.js。",
        after: "3年全栈研发专家，主导高并发 Web 架构升级，核心链路耗时降低 40%。",
        reason: "强化主导力与量化产出",
        riskWarning: "请确认 40% 降幅口径属实",
      },
      {
        id: "opt-2",
        section: "工作经历",
        before: "负责订单服务性能优化",
        after: "重构订单服务缓存与索引策略，P99 响应延迟由 180ms 降至 65ms",
        reason: "补充 STAR 行动与指标",
        riskWarning: "确认延迟基线",
      },
    ],
    finalResume: {
      personalInfo: { name: "王磊", email: "wanglei@example.com", phone: "13800138001", location: "杭州" },
      jobIntent: "高级全栈工程师 | 互联网",
      summary: "3年全栈研发专家，主导高并发 Web 架构升级，核心链路耗时降低 40%。",
      coreSkills: ["TypeScript", "React", "Node.js"],
      workExperience: [
        {
          company: "云端科技",
          role: "全栈工程师",
          period: "2022.07 - 至今",
          bullets: [
            "重构订单服务缓存与索引策略，P99 响应延迟由 180ms 降至 65ms",
            "搭建前端监控平台，线上故障发现时间缩短 60%",
          ],
        },
      ],
      projectExperience: [
        {
          name: "智能报表引擎",
          role: "核心开发",
          period: "2023.03 - 2023.11",
          bullets: ["实现动态列渲染与流式导出"],
        },
      ],
      skillsAndTools: ["Git", "Docker", "PostgreSQL"],
      education: { school: "浙江大学", degree: "软件工程 · 本科", period: "2018.09 - 2022.06" },
    },
    interviewPrep: {
      likelyQuestions: [
        { question: "如何实现缓存一致性？", suggestedAnswer: "采用延迟双删与订阅日志补偿", evidenceNeeded: ["架构图"] },
      ],
      evidenceToPrepare: ["压测报告"],
      possibleExaggerations: ["耗时降低 40% 需说明场景"],
      dataToSupplement: ["峰值并发数"],
      selfIntroduction: "您好，我是王磊，专注全栈高可用研发。",
    },
  };
}

test("reset selects valid TemplateId, setAvatarUrl syncs all targets, and ready steps unlock directly", () => {
  const prev = useResumeStore.getState();
  try {
    useResumeStore.getState().reset();
    const afterReset = useResumeStore.getState();
    const validIds = new Set(TEMPLATES.map((t) => t.id));
    assert.ok(validIds.has(afterReset.selectedTemplate), `Reset template ${afterReset.selectedTemplate} must be valid`);

    const complete = createSampleCompleteResult();
    useResumeStore.setState({
      analysisResult: complete,
      englishResume: undefined,
      currentStep: "jd-analysis",
      maxReachedStepIndex: 1,
      inputRevision: 5,
    } as Partial<ReturnType<typeof useResumeStore.getState>>);

    // All steps with data ready must be directly navigable (not disabled)
    assert.notEqual(useResumeStore.getState().getStepStatus("optimize"), "disabled");
    assert.notEqual(useResumeStore.getState().getStepStatus("export"), "disabled");

    // setAvatarUrl updates userInput & finalResume without wiping analysisResult or bumping inputRevision
    const avatar = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    useResumeStore.getState().setAvatarUrl(avatar);
    const afterAvatar = useResumeStore.getState();
    assert.equal(afterAvatar.inputRevision, 5);
    assert.equal(afterAvatar.userInput.avatarUrl, avatar);
    assert.equal(afterAvatar.analysisResult?.finalResume.personalInfo.avatarUrl, avatar);
  } finally {
    useResumeStore.setState(prev);
  }
});

test("updateOptimizedItem inline edit & revert syncs finalResume and preserves schema validity", () => {
  const prev = useResumeStore.getState();
  try {
    const complete = createSampleCompleteResult();
    useResumeStore.setState({ analysisResult: complete, partialAnalysisResult: null });

    // 1. Revert opt-2 back to original 'before'
    useResumeStore.getState().updateOptimizedItem("opt-2", { reverted: true });
    let state = useResumeStore.getState();
    assert.equal(state.analysisResult?.optimizedItems[1].reverted, true);
    assert.equal(state.analysisResult?.finalResume.workExperience[0].bullets[0], "负责订单服务性能优化");
    assert.equal(isCompleteAnalysisResult(state.analysisResult), true);

    // 2. Re-accept opt-2
    useResumeStore.getState().updateOptimizedItem("opt-2", { reverted: false });
    state = useResumeStore.getState();
    assert.equal(
      state.analysisResult?.finalResume.workExperience[0].bullets[0],
      "重构订单服务缓存与索引策略，P99 响应延迟由 180ms 降至 65ms"
    );

    // 3. Inline edit opt-1 (summary) and opt-2 (bullet)
    useResumeStore.getState().updateOptimizedItem("opt-1", { after: "3年全栈工程师，主导核心系统升级，吞吐量提升 30%。" });
    useResumeStore.getState().updateOptimizedItem("opt-2", { after: "优化订单查询索引，P99 延迟稳定在 70ms 内" });
    state = useResumeStore.getState();
    assert.equal(state.analysisResult?.finalResume.summary, "3年全栈工程师，主导核心系统升级，吞吐量提升 30%。");
    assert.equal(state.analysisResult?.finalResume.workExperience[0].bullets[0], "优化订单查询索引，P99 延迟稳定在 70ms 内");

    // 4. Direct finalResume editing via updateFinalResume
    const editedResume = {
      ...state.analysisResult!.finalResume,
      personalInfo: { ...state.analysisResult!.finalResume.personalInfo, phone: "13999998888" },
    };
    useResumeStore.getState().updateFinalResume(editedResume, "zh");
    assert.equal(useResumeStore.getState().analysisResult?.finalResume.personalInfo.phone, "13999998888");
  } finally {
    useResumeStore.setState(prev);
  }
});

test("LegoDesigner acknowledgeCurrentSource resolves staleCanvas without discarding canvas widgets", () => {
  const prevResume = useResumeStore.getState();
  const prevLego = useLegoDesignerStore.getState();
  try {
    const complete = createSampleCompleteResult();
    useResumeStore.setState({ sessionId: "s-1", analysisResult: complete });
    const schema = buildLegoSchemaFromResume(useResumeStore.getState().userInput, complete);
    useLegoDesignerStore.getState().setSchema(schema, false);
    const widgetCountBefore = useLegoDesignerStore.getState().schema.componentsTree[0].children.length;
    assert.ok(widgetCountBefore > 0);

    // Simulate resume store update causing sourceKey mismatch
    useResumeStore.getState().updateFinalResume({
      ...complete.finalResume,
      summary: "更新后的摘要",
    });
    assert.notEqual(useLegoDesignerStore.getState().sourceKey, getResumeSourceKey());

    // User chooses to keep editing current canvas
    useLegoDesignerStore.getState().acknowledgeCurrentSource();
    assert.equal(useLegoDesignerStore.getState().sourceKey, getResumeSourceKey());
    assert.equal(useLegoDesignerStore.getState().schema.componentsTree[0].children.length, widgetCountBefore);
  } finally {
    useResumeStore.setState(prevResume);
    useLegoDesignerStore.setState(prevLego);
  }
});

test("Mock mode preserves user custom resume facts, normalizes follow-ups, and keeps englishResume in stream", async () => {
  const followUps = buildFollowUpQuestions();
  assert.ok(followUps.length >= 5);
  for (const q of followUps) {
    assert.equal(q.generatedBullet, "", "Mock followUpQuestion generatedBullet must be empty initially like LLM mode");
    assert.ok(Boolean(q.presetBullet?.trim()), "Mock followUpQuestion presetBullet must be populated");
  }

  const customInput: UserInput = {
    targetRole: "Go 后端工程师",
    industry: "云计算",
    companyType: "外企/跨国公司 (1000-9999人 · 外资/已上市)",
    jobStage: "社招-中级 (3-5年工作经验 · 核心骨干)",
    highlightSkills: "分布式系统、微服务",
    jobDescription: "负责云原生微服务架构设计与高并发网关研发",
    originalResume: `李华
手机：139-1234-5678 | 邮箱：lihua@cloud.dev | 城市：上海
求职意向：Go 后端工程师
个人优势：4年 Go 分布式微服务研发经验，精通 Kubernetes 与高并发系统调优。
星海云科技 · 高级后端工程师 (2022.07 - 至今)
• 负责 API 网关核心转发模块，单集群支撑 15万 QPS
教育背景：复旦大学 · 软件工程 · 硕士 · 2019.09 - 2022.06`,
    additionalInfo: "",
  };

  const streamedResult = await runMockResumeAnalysisStream(customInput, "data-driven");
  assert.equal(streamedResult.finalResume.personalInfo.name, "李华");
  assert.equal(streamedResult.finalResume.personalInfo.email, "lihua@cloud.dev");
  assert.equal(streamedResult.finalResume.education.school, "复旦大学");
  assert.doesNotMatch(JSON.stringify(streamedResult.finalResume), /张明|清华大学/);
  assert.ok(streamedResult.englishResume, "Foreign company stream mock must retain englishResume");
  assert.equal(streamedResult.englishResume?.personalInfo.email, "lihua@cloud.dev");

  // Built-in example resume style switching actually mutates finalResume bullets
  useResumeStore.getState().loadExampleData();
  const exampleInput = useResumeStore.getState().userInput;
  const conciseRes = await runMockResumeAnalysis(exampleInput, "concise");
  const dataRes = await runMockResumeAnalysis(exampleInput, "data-driven");
  assert.notEqual(conciseRes.finalResume.summary, dataRes.finalResume.summary);
  assert.notEqual(
    conciseRes.finalResume.workExperience[0].bullets[0],
    dataRes.finalResume.workExperience[0].bullets[0]
  );
  assert.equal(conciseRes.finalResume.education.school, "北京科技大学");
});

test("Bilingual plain-text & DOCX exports respect English mode and sanitize non-standard hex colors", async () => {
  const sample = createSampleCompleteResult().finalResume;
  const enText = formatResumeAsText(sample, "en");
  assert.match(enText, /PROFESSIONAL SUMMARY/);
  assert.match(enText, /WORK EXPERIENCE/);
  assert.doesNotMatch(enText, /求职意向|职业摘要|工作经历/);

  const blobShortHex = await generateResumeDocx(sample, { themeColor: "#369", lang: "en" });
  assert.ok(blobShortHex.size > 500, "DOCX with 3-char hex color in English mode must succeed");

  const blobFallbackHex = await generateResumeDocx(sample, { themeColor: "rgb(0,0,0)", lang: "zh" });
  assert.ok(blobFallbackHex.size > 500, "DOCX with non-hex color string must fallback safely");
});

test("Analysis PDF HTML builders escape technical angle-brackets without swallowing text or allowing XSS", () => {
  const complete = createSampleCompleteResult();
  complete.jdAnalysis.hardRequirements = ["熟悉 C++ template<typename T> 与 P99 <10ms 低延迟系统"];
  complete.matchItems[0].resumeEvidence = "使用 React <Suspense> 与 Map<String, Object> 优化渲染 >30%";
  complete.interviewPrep.likelyQuestions[0].suggestedAnswer = "确保延迟 <5ms，防范 <script>alert(1)</script> 注入";

  const rawHtml = [
    renderJDAnalysisHTML(complete.jdAnalysis),
    renderDiagnosisAndMatchHTML(complete.diagnosis, complete.matchItems, complete.optimizedItems),
    renderInterviewPrepHTML(complete.interviewPrep),
  ].join("\n");

  const clean = sanitizePrintHTML(`<html><body>${rawHtml}</body></html>`);
  assert.match(clean, /&lt;typename T&gt;/);
  assert.match(clean, /&lt;10ms/);
  assert.match(clean, /&lt;Suspense&gt;/);
  assert.match(clean, /&lt;String, Object&gt;/);
  assert.doesNotMatch(clean, /<script>/i);
});

test("client.ts omits response_format for reasoning models and auto-downgrades on HTTP 400", async () => {
  assert.equal(client.supportsJsonObjectResponseFormat("deepseek-reasoner"), false);
  assert.equal(client.supportsJsonObjectResponseFormat("deepseek-r1"), false);
  assert.equal(client.supportsJsonObjectResponseFormat("deepseek-chat"), true);

  const baseConfig = {
    ...getAIConfig(),
    mode: "llm" as const,
    apiKey: "test-key",
    baseUrl: "https://api.mock-ai.com/v1",
    model: "custom-open-model",
  };

  const payloads: Array<Record<string, unknown>> = [];
  const stub = mock.method(safeFetch, "safeAIFetch", async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || "{}"));
    payloads.push(body);
    if (body.response_format) {
      return new Response(
        JSON.stringify({ error: { message: "response_format json_object is unsupported by this model" } }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ ok: true }) } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  });

  try {
    const res = await client.chatCompletionJSON<{ ok: boolean }>(
      { system: "sys", user: "usr", maxTokens: 100 },
      baseConfig
    );
    assert.equal(res.ok, true);
    assert.equal(payloads.length, 2, "Must retry once without response_format after HTTP 400");
    assert.ok("response_format" in payloads[0]);
    assert.equal("response_format" in payloads[1], false);
  } finally {
    stub.mock.restore();
  }
});

test("AI config setForceMock toggles mock header non-destructively without erasing saved API key", () => {
  const prev = useAIConfigStore.getState();
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const disk = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => disk.get(k) ?? null,
    setItem: (k: string, v: string) => disk.set(k, v),
    removeItem: (k: string) => disk.delete(k),
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: mockStorage } });
  try {
    useAIConfigStore.getState().setRememberCredentials(false);
    useAIConfigStore.getState().setConfig({
      apiKey: "sk-keep-this-secret-key",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      providerId: "deepseek",
    });
    assert.ok("x-llm-config" in getAIHeaders());

    useAIConfigStore.getState().setForceMock(true);
    const mockHeaders = getAIHeaders();
    assert.equal(mockHeaders["x-ai-mode"], "mock");
    assert.equal("x-llm-config" in mockHeaders, false);
    assert.equal(useAIConfigStore.getState().config.apiKey, "sk-keep-this-secret-key");

    useAIConfigStore.getState().setForceMock(false);
    assert.ok("x-llm-config" in getAIHeaders());
  } finally {
    useAIConfigStore.setState(prev);
    if (prevWindow) Object.defineProperty(globalThis, "window", prevWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("Live preview and PDF export share exact A4 210mmx297mm geometry and physical mm margins", () => {
  assert.equal(A4_PAPER_WIDTH_PX, 794, "A4 width at 96 DPI must be 794px (210mm), not 900px");
  assert.equal(A4_PAPER_HEIGHT_PX, 1123, "A4 height at 96 DPI must be 1123px (297mm), not 1273px");

  for (const size of ["compact", "normal", "relaxed"] as const) {
    const vals = getPageMarginValues(size);
    assert.equal(vals.bodyPadding, vals.marginVal, `Screen bodyPadding must match @page marginVal for ${size}`);
  }

  const resume = createSampleCompleteResult().finalResume;
  for (const tpl of TEMPLATES) {
    const html = renderTemplateHTML(resume, tpl.id, undefined, { pageMargin: "normal", density: "normal" });
    assert.match(html, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*8mm;/);
    assert.match(html, /padding:\s*8mm;/);
    const previewDoc = buildPreviewSrcDocHTML(html, tpl.id, "8mm");
    assert.match(previewDoc, /data-preview-wysiwyg="true"/);
    assert.match(previewDoc, /min-height:\s*0\s*!important/);
  }
});
