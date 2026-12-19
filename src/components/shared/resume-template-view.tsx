"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { getPageMarginValues, renderTemplateHTML } from "@/lib/resume-templates";
import { useResumeStore } from "@/store/resume-store";
import type { FinalResume, TemplateId } from "@/types/resume";

interface ResumeTemplateViewProps {
  resume: FinalResume;
  templateId: TemplateId;
}

// Standard A4 physical dimensions in W3C CSS pixels (96px = 1in = 25.4mm)
export const A4_PAPER_WIDTH_PX = Math.round(210 * (96 / 25.4)); // 794px (210mm)
export const A4_PAPER_HEIGHT_PX = Math.round(297 * (96 / 25.4)); // 1123px (297mm)
const MM_TO_PX = 96 / 25.4;

/**
 * Injects screen-only WYSIWYG measurement rules into preview HTML so that:
 * 1. `doc.body.getBoundingClientRect().height` always measures true intrinsic content + @page margin
 *    (never ratcheting to iframe viewport height or `100vh`).
 * 2. Custom HTML templates also respect the exact same `@page` margin box as `exportResumeAsPDF`.
 */
export function buildPreviewSrcDocHTML(
  compiledHTML: string,
  templateId: TemplateId,
  marginVal: string
): string {
  const customMarginRule =
    templateId === "custom" ? `body { padding: ${marginVal} !important; }` : "";
  const previewPatchStyle = `<style data-preview-wysiwyg="true">
    html {
      width: 100% !important;
      height: auto !important;
      min-height: 0 !important;
      background: #ffffff !important;
    }
    body {
      width: 100% !important;
      height: auto !important;
      min-height: 0 !important;
      overflow: hidden !important;
      margin: 0 !important;
    }
    ${customMarginRule}
    .container, .layout-container, .layout-modern-sidebar, .layout-corporate-banner {
      height: auto !important;
      min-height: 0 !important;
    }
    body > *:last-child {
      margin-bottom: 0 !important;
    }
  </style>`;

  if (/<\/head>/i.test(compiledHTML)) {
    return compiledHTML.replace(/<\/head>/i, `${previewPatchStyle}</head>`);
  }
  return `${previewPatchStyle}${compiledHTML}`;
}

export function ResumeTemplateView({ resume, templateId }: ResumeTemplateViewProps) {
  const { customTemplateHTML, templateOptions, showPageBreakGuide } = useResumeStore();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const bodyObserverRef = useRef<ResizeObserver | null>(null);

  const [contentHeight, setContentHeight] = useState<number>(A4_PAPER_HEIGHT_PX);
  const [fitScale, setFitScale] = useState<number>(1);
  const [fitToContent, setFitToContent] = useState<boolean>(false);

  const { marginVal, marginMm } = getPageMarginValues(templateOptions?.pageMargin);

  const compiledHTML = useMemo(
    () => renderTemplateHTML(resume, templateId, customTemplateHTML, templateOptions),
    [resume, templateId, customTemplateHTML, templateOptions]
  );

  const previewHTML = useMemo(
    () => buildPreviewSrcDocHTML(compiledHTML, templateId, marginVal),
    [compiledHTML, templateId, marginVal]
  );

  // Measure true intrinsic content height of `doc.body` (never ratcheting to iframe height)
  const updateIframeDimensions = useCallback(() => {
    if (!iframeRef.current) return;
    try {
      const doc = iframeRef.current.contentDocument || iframeRef.current.contentWindow?.document;
      if (doc && doc.body) {
        const rectH = Math.ceil(doc.body.getBoundingClientRect().height);
        const offsetH = doc.body.offsetHeight;
        const measured = rectH > 0 ? rectH : offsetH;
        if (measured > 80) {
          setContentHeight(measured);
        }
      }
    } catch {
      // Ignore cross-origin / unmounted fallback
    }
  }, []);

  const attachIframeObservers = useCallback(() => {
    updateIframeDimensions();
    bodyObserverRef.current?.disconnect();
    try {
      const doc = iframeRef.current?.contentDocument || iframeRef.current?.contentWindow?.document;
      if (doc?.body && typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(() => updateIframeDimensions());
        ro.observe(doc.body);
        bodyObserverRef.current = ro;
      }
    } catch {
      // ignore
    }
  }, [updateIframeDimensions]);

  useEffect(() => {
    updateIframeDimensions();
    const t1 = setTimeout(updateIframeDimensions, 180);
    const t2 = setTimeout(updateIframeDimensions, 600);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [previewHTML, updateIframeDimensions]);

  useEffect(() => () => bodyObserverRef.current?.disconnect(), []);

  // Scale the exact 210mm (794px) A4 paper sheet proportionally when container is narrower (e.g. Compare Mode / Mobile)
  useEffect(() => {
    const updateStageScale = () => {
      if (!stageRef.current) return;
      const style = window.getComputedStyle(stageRef.current);
      const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      const availableWidth = stageRef.current.clientWidth - padX;
      if (availableWidth > 120) {
        const nextScale = availableWidth < A4_PAPER_WIDTH_PX
          ? Number((availableWidth / A4_PAPER_WIDTH_PX).toFixed(4))
          : 1;
        setFitScale(nextScale);
      }
    };

    updateStageScale();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && stageRef.current) {
      ro = new ResizeObserver(updateStageScale);
      ro.observe(stageRef.current);
    }
    window.addEventListener("resize", updateStageScale);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateStageScale);
    };
  }, []);

  // Exact print pagination math accounting for @page top & bottom margins on each printed sheet
  const marginPx = marginMm * MM_TO_PX;
  const printablePageHeightPx = Math.max(400, A4_PAPER_HEIGHT_PX - 2 * marginPx);
  const innerContentHeightPx = Math.max(0, contentHeight - 2 * marginPx);
  const totalPages = Math.max(1, Math.ceil((innerContentHeightPx - 4) / printablePageHeightPx));

  // Total A4 sheet height for 1:1 paper preview vs tight content-fit mode
  const fullA4SheetHeightPx =
    totalPages === 1
      ? A4_PAPER_HEIGHT_PX
      : Math.max(contentHeight, totalPages * printablePageHeightPx + 2 * marginPx);
  const displayPaperHeightPx =
    fitToContent && totalPages === 1
      ? Math.max(360, contentHeight)
      : Math.max(contentHeight, fullA4SheetHeightPx);

  const singlePageFillPct = Math.min(100, Math.max(1, Math.round((contentHeight / A4_PAPER_HEIGHT_PX) * 100)));
  const hasNoticeableBottomSpace = totalPages === 1 && !fitToContent && A4_PAPER_HEIGHT_PX - contentHeight > 110;
  const scaledHeightPx = Math.ceil(displayPaperHeightPx * fitScale);
  const scaledWidthPx = Math.ceil(A4_PAPER_WIDTH_PX * fitScale);

  return (
    <Card className="relative overflow-hidden border-slate-200 shadow-md bg-white rounded-xl w-full">
      {/* Smart Pagination & 1:1 WYSIWYG Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-100 bg-slate-50/70 text-xs select-none">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`flex h-2 w-2 rounded-full ${
              totalPages === 1 ? "bg-emerald-500" : "bg-blue-500"
            }`}
          />
          <span className="font-semibold text-slate-700">A4 导出一致性预览：</span>
          {totalPages === 1 ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 font-medium">
              ✅ 标准 A4 单页 · 版面填充 {singlePageFillPct}%（折行与导出 PDF 1:1 一致）
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200 font-medium">
              📄 标准 A4 篇幅约 {totalPages} 页（折行与导出 PDF 1:1 一致）
            </span>
          )}
        </div>

        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2.5">
          {totalPages === 1 && A4_PAPER_HEIGHT_PX - contentHeight > 60 && (
            <button
              type="button"
              onClick={() => setFitToContent((prev) => !prev)}
              className="rounded border border-slate-200 bg-white hover:bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
              title="切换是否隐藏 A4 纸面底部的自然空白区"
            >
              {fitToContent ? "切换为 A4 完整纸面" : "收起纸面底部留白"}
            </button>
          )}
          <span>
            防截断:{" "}
            <strong
              className={
                templateOptions.enableSmartPagination !== false
                  ? "text-emerald-600 font-bold"
                  : "text-amber-600 font-bold"
              }
            >
              {templateOptions.enableSmartPagination !== false ? "已开启" : "已关闭"}
            </strong>
          </span>
          <span className="text-slate-300">|</span>
          <span>
            密度:{" "}
            <strong className="text-slate-700 font-semibold">
              {templateOptions.density === "compact"
                ? "紧凑"
                : templateOptions.density === "relaxed"
                ? "宽松"
                : "标准"}
            </strong>
          </span>
        </div>
      </div>

      {/* Desk Backdrop & Exact 210mm A4 Paper Sheet */}
      <div ref={stageRef} className="relative w-full overflow-hidden bg-slate-200/70 p-3 sm:p-6">
        <div
          className="relative mx-auto"
          style={{
            width: `${scaledWidthPx}px`,
            height: `${scaledHeightPx}px`,
          }}
        >
          <div
            className="relative bg-white shadow-lg ring-1 ring-slate-900/10 rounded-[2px] overflow-hidden"
            style={{
              width: `${A4_PAPER_WIDTH_PX}px`,
              height: `${displayPaperHeightPx}px`,
              transform: fitScale < 1 ? `scale(${fitScale})` : undefined,
              transformOrigin: "top left",
            }}
          >
            {/* Dynamic Multi-Page A4 Cut Guides */}
            {showPageBreakGuide && (
              <>
                {Array.from({ length: totalPages }).map((_, index) => {
                  const cutTop =
                    totalPages === 1
                      ? A4_PAPER_HEIGHT_PX - 2
                      : Math.round(marginPx + (index + 1) * printablePageHeightPx);
                  const isLastPageEnd = index === totalPages - 1;

                  if (cutTop > displayPaperHeightPx + 40 && !isLastPageEnd) {
                    return null;
                  }

                  return (
                    <div
                      key={`a4-cut-guide-${index}`}
                      className="pointer-events-none absolute inset-x-0 z-30 flex items-center justify-between border-b-2 border-dashed border-rose-500 bg-rose-500/10 px-3.5 py-1 text-xs font-bold text-rose-700 backdrop-blur-[1px] shadow-2xs"
                      style={{ top: `${Math.min(cutTop, displayPaperHeightPx - 26)}px` }}
                    >
                      <span className="flex items-center gap-1.5">
                        <span>✂️ A4 物理分页线</span>
                        <span className="font-mono text-[11px] bg-rose-600 text-white px-1.5 py-0.2 rounded shadow-2xs">
                          {isLastPageEnd ? `第 ${index + 1} 页底边 (297mm)` : `第 ${index + 1} 页结束 / 第 ${index + 2} 页开始`}
                        </span>
                      </span>
                      <span className="text-[11px] font-semibold text-rose-600/90">
                        标准 A4 (210mm × 297mm)
                      </span>
                    </div>
                  );
                })}
              </>
            )}

            {/* Subtle visual indicator when content is much shorter than 1 full A4 page */}
            {hasNoticeableBottomSpace && !showPageBreakGuide && (
              <div
                className="pointer-events-none absolute inset-x-6 bottom-3 z-20 flex items-center justify-center border-t border-dashed border-slate-200 pt-2 text-[11px] text-slate-400 select-none"
              >
                <span>— A4 单页纸张底边 (210mm × 297mm) · 上方留白为导出 PDF 实际纸面剩余空间（可调为「宽松」间距或补充经历充实版面）—</span>
              </div>
            )}

            {/* Seamless Exact-210mm Iframe */}
            <iframe
              ref={iframeRef}
              key={`${templateId}-${JSON.stringify(templateOptions)}-${resume?.personalInfo?.avatarUrl ? "has-avatar" : "no-avatar"}`}
              srcDoc={previewHTML}
              title="Resume Template Live Preview"
              sandbox="allow-same-origin"
              onLoad={attachIframeObservers}
              scrolling="no"
              className="border-0 bg-white block"
              style={{
                width: `${A4_PAPER_WIDTH_PX}px`,
                height: `${displayPaperHeightPx}px`,
              }}
            />
          </div>
        </div>
      </div>
    </Card>
  );
}
