"use client";

import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Check, ChevronLeft, ChevronRight, Loader2, Pencil, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, SectionTitle } from "@/components/shared/ui-helpers";
import { useResumeStore } from "@/store/resume-store";
import { regenerateOptimizedItems, STYLE_LABELS } from "@/services/ai/resumeAgent";

import type { OptimizeStyle, OptimizedItem } from "@/types/resume";
import { cn } from "@/lib/utils";

const STYLE_OPTIONS: { value: OptimizeStyle; label: string; desc: string }[] = [
  { value: "concise", label: "标准精炼", desc: "STAR 法则，结构表达精炼" },
  { value: "data-driven", label: "突出数据量化", desc: "强化指标、转化率与成果数据" },
  { value: "leadership", label: "强化主导力", desc: "突显主导、架构与核心贡献" },
  { value: "reduce-exaggeration", label: "务实保真", desc: "去除夸大表达，防面试追问失误" },
  { value: "jd-matched", label: "深度贴合 JD", desc: "高度嵌入目标岗位核心关键词" },
];

export function OptimizeStep() {
  const {
    analysisResult,
    partialAnalysisResult,
    userInput,
    optimizeStyle,
    setOptimizeStyle,
    patchAnalysisResult,
    updateOptimizedItem,
    setCurrentStep,
    sessionId,
  } = useResumeStore(
    useShallow((state) => ({
      analysisResult: state.analysisResult,
      partialAnalysisResult: state.partialAnalysisResult,
      userInput: state.userInput,
      optimizeStyle: state.optimizeStyle,
      setOptimizeStyle: state.setOptimizeStyle,
      patchAnalysisResult: state.patchAnalysisResult,
      updateOptimizedItem: state.updateOptimizedItem,
      setCurrentStep: state.setCurrentStep,
      sessionId: state.sessionId,
    }))
  );
  const taskRef = useRef<AbortController | null>(null);
  useEffect(() => () => taskRef.current?.abort(), []);
  const [regenerating, setRegenerating] = useState(false);
  const [optimizeError, setOptimizeError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftAfter, setDraftAfter] = useState<string>("");

  const effectiveResult = analysisResult || partialAnalysisResult;

  if (!effectiveResult || !effectiveResult.optimizedItems) {
    return (
      <EmptyState
        message="请先完成输入材料并开始分析"
        actionLabel="返回输入材料"
        onAction={() => setCurrentStep("input")}
      />
    );
  }

  const handleStyleChange = async (style: OptimizeStyle) => {
    const revision = useResumeStore.getState().resultRevision;
    taskRef.current?.abort();
    const task = new AbortController();
    taskRef.current = task;
    const startedSessionId = sessionId;
    setRegenerating(true);
    setOptimizeError(null);
    setEditingId(null);
    try {
      const currentQuestions = (analysisResult || partialAnalysisResult)?.followUpQuestions || [];
      const additionalInfo = [
        userInput.additionalInfo,
        ...currentQuestions
          .filter((q) => q.userAnswer.trim())
          .map((q) => `${q.purpose}：${q.userAnswer}`),
      ].join("\n");
      if (additionalInfo.length > 10_000) {
        throw new Error("补充信息合计超过 10000 字，请精简后再切换风格，以免遗漏已确认的事实。");
      }
      const { optimizedItems: items, finalResume: newFinalResume } = await regenerateOptimizedItems(
        { ...userInput, additionalInfo },
        style,
        task.signal
      );
      const currentResult = useResumeStore.getState().analysisResult || useResumeStore.getState().partialAnalysisResult;
      if (useResumeStore.getState().sessionId !== startedSessionId || !currentResult) return;
      const avatarUrl = currentResult.finalResume?.personalInfo?.avatarUrl || userInput.avatarUrl;
      const committed = patchAnalysisResult(
        {
          optimizedItems: items,
          finalResume: { ...newFinalResume, personalInfo: { ...newFinalResume.personalInfo, avatarUrl } },
          englishResume: undefined,
        },
        startedSessionId,
        revision
      );
      if (committed) setOptimizeStyle(style);
      else setOptimizeError("简历已发生变化，请重新选择风格。");
    } catch (error) {
      if (task.signal.aborted) return;
      setOptimizeError(error instanceof Error ? error.message : "优化生成失败");
    } finally {
      setRegenerating(false);
    }
  };

  const startEdit = (item: OptimizedItem) => {
    setEditingId(item.id);
    setDraftAfter(item.after);
  };

  const saveEdit = (id: string) => {
    const cleaned = draftAfter.trim();
    if (!cleaned) return;
    updateOptimizedItem(id, { after: cleaned, reverted: false });
    setEditingId(null);
  };

  const canRevert = (item: OptimizedItem) =>
    Boolean(item.before.trim()) && item.before.trim() !== "（原简历无相关描述）";

  const normalizedSelectedStyle: OptimizeStyle =
    optimizeStyle === "ai-product"
      ? "concise"
      : optimizeStyle === "tob-saas"
        ? "jd-matched"
        : optimizeStyle;

  const { optimizedItems } = effectiveResult;

  return (
    <div>
      <SectionTitle
        title="简历优化"
        description="对照展示修改前/后的表达，支持按条微调文案或回退保留原句，改动自动同步至最终简历"
      />

      <div className="mb-6 rounded-xl border border-neutral-200/80 bg-neutral-50/60 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-neutral-800 flex items-center gap-1.5">
            <span>选择定制改写风格</span>
            <span className="text-[11px] font-normal text-neutral-500">（点击实时重构 Bullet Points）</span>
          </span>
          {regenerating && (
            <span className="flex items-center gap-1 text-xs text-blue-600 font-medium animate-pulse">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              正在按新风格改写简历中...
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2">
          {STYLE_OPTIONS.map((opt) => {
            const isSelected = normalizedSelectedStyle === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={regenerating}
                onClick={() => handleStyleChange(opt.value)}
                className={cn(
                  "flex flex-col items-start justify-center rounded-lg p-2.5 text-left transition-all cursor-pointer border",
                  isSelected
                    ? "bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-500/20"
                    : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-300 hover:bg-neutral-100/60",
                  regenerating && "opacity-60 cursor-not-allowed"
                )}
              >
                <span className="text-xs font-semibold">{opt.label}</span>
                <span
                  className={cn(
                    "text-[10px] mt-0.5 line-clamp-1",
                    isSelected ? "text-blue-100" : "text-neutral-400"
                  )}
                >
                  {opt.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {optimizeError && (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {optimizeError}
        </div>
      )}

      {/* Mobile Card List View (hidden on sm+) */}
      <div className="block sm:hidden space-y-3 mb-6">
        {optimizedItems.map((item) => {
          const isEditing = editingId === item.id;
          const isReverted = Boolean(item.reverted);
          return (
            <Card key={item.id} className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between border-b border-neutral-100 pb-2 gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded border border-blue-200/60">
                    {item.section}
                  </span>
                  <Badge variant={isReverted ? "secondary" : "success"} className="text-[10px]">
                    {isReverted ? "已保留原句" : "已采纳改写"}
                  </Badge>
                </div>
                <span className="text-[10px] font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200/60">
                  {item.riskWarning || "防追问提示"}
                </span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="p-2 rounded bg-neutral-50 border border-neutral-200/60">
                  <span className="text-[10px] font-bold text-neutral-400 block mb-0.5">修改前：</span>
                  <span className={cn("text-neutral-600", !isReverted && "line-through decoration-neutral-400/70")}>
                    {item.before}
                  </span>
                </div>
                <div className={cn("p-2 rounded border", isReverted ? "bg-neutral-50 border-neutral-200 opacity-70" : "bg-emerald-50/70 border-emerald-200/70")}>
                  <span className="text-[10px] font-bold text-emerald-700 block mb-0.5">修改后：</span>
                  {isEditing ? (
                    <div className="space-y-2 mt-1">
                      <Textarea
                        className="min-h-[80px] text-xs bg-white"
                        value={draftAfter}
                        onChange={(e) => setDraftAfter(e.target.value)}
                      />
                      <div className="flex items-center gap-1.5">
                        <Button size="sm" className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => saveEdit(item.id)}>
                          <Check className="h-3 w-3" /> 保存
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditingId(null)}>
                          <X className="h-3 w-3" /> 取消
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <span className="text-emerald-950 font-medium">{item.after}</span>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-neutral-500 pt-1 border-t border-neutral-100">
                <span className="font-medium text-neutral-700">修改理由：</span>
                {item.reason}
              </div>
              {!isEditing && (
                <div className="flex items-center gap-2 pt-1">
                  <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => startEdit(item)}>
                    <Pencil className="h-3 w-3" /> 微调文案
                  </Button>
                  {canRevert(item) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-neutral-600"
                      onClick={() => updateOptimizedItem(item.id, { reverted: !isReverted })}
                    >
                      <RotateCcw className="h-3 w-3" />
                      {isReverted ? "重新采纳改写" : "还原保留原句"}
                    </Button>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Desktop Table View (hidden on mobile) */}
      <Card className="hidden sm:block mb-6 overflow-hidden">
        <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm flex items-center gap-2">
            <span>修改对照表</span>
            <Badge variant="secondary" className="font-normal">
              {STYLE_LABELS[optimizeStyle]}
            </Badge>
          </CardTitle>
          <span className="text-xs text-neutral-500">
            已采纳 {optimizedItems.filter((i) => !i.reverted).length} / {optimizedItems.length} 项优化
          </span>
        </CardHeader>
        <CardContent className="p-0 pb-2 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[100px]">模块</TableHead>
                <TableHead className="min-w-[170px]">修改前</TableHead>
                <TableHead className="min-w-[210px]">修改后（可微调）</TableHead>
                <TableHead className="min-w-[120px]">修改理由</TableHead>
                <TableHead className="min-w-[120px]">风险提示</TableHead>
                <TableHead className="w-[120px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {optimizedItems.map((item) => {
                const isEditing = editingId === item.id;
                const isReverted = Boolean(item.reverted);
                return (
                  <TableRow key={item.id} className={cn(isReverted && "bg-neutral-50/70")}>
                    <TableCell className="font-medium align-top">
                      <div className="space-y-1">
                        <div>{item.section}</div>
                        <Badge variant={isReverted ? "secondary" : "success"} className="text-[10px] font-normal">
                          {isReverted ? "保留原句" : "已采纳"}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className={cn("align-top", isReverted ? "text-neutral-900 font-medium" : "text-neutral-500")}>
                      {item.before}
                    </TableCell>
                    <TableCell className={cn("align-top", isReverted ? "text-neutral-400 line-through" : "text-neutral-900")}>
                      {isEditing ? (
                        <div className="space-y-2">
                          <Textarea
                            className="min-h-[84px] text-xs bg-white"
                            value={draftAfter}
                            onChange={(e) => setDraftAfter(e.target.value)}
                          />
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                              onClick={() => saveEdit(item.id)}
                            >
                              <Check className="h-3 w-3" /> 保存
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => setEditingId(null)}
                            >
                              <X className="h-3 w-3" /> 取消
                            </Button>
                          </div>
                        </div>
                      ) : (
                        item.after
                      )}
                    </TableCell>
                    <TableCell className="text-neutral-600 align-top">{item.reason}</TableCell>
                    <TableCell className="align-top">
                      <span className="text-amber-700">{item.riskWarning}</span>
                    </TableCell>
                    <TableCell className="align-top">
                      {!isEditing && (
                        <div className="flex flex-col gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-[11px] justify-start px-2"
                            onClick={() => startEdit(item)}
                          >
                            <Pencil className="h-3 w-3 mr-1 text-blue-600" />
                            微调文案
                          </Button>
                          {canRevert(item) && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 text-[11px] justify-start px-2 text-neutral-600 hover:text-neutral-900"
                              onClick={() => updateOptimizedItem(item.id, { reverted: !isReverted })}
                            >
                              <RotateCcw className="h-3 w-3 mr-1" />
                              {isReverted ? "重新采纳" : "保留原句"}
                            </Button>
                          )}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="flex justify-between">
        <Button variant="outline" size="sm" onClick={() => setCurrentStep("follow-up")}>
          <ChevronLeft className="h-4 w-4" />
          上一步：经历追问
        </Button>
        <Button variant="outline" size="sm" onClick={() => setCurrentStep("interview")}>
          下一步：面试准备
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
