"use client";

import { useEffect, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { FinalResume, ProjectExperience, WorkExperience } from "@/types/resume";

interface ResumeEditorDialogProps {
  resume: FinalResume;
  lang: "zh" | "en";
  onSave: (updated: FinalResume, lang: "zh" | "en") => void;
  triggerLabel?: string;
}

function cloneResume(resume: FinalResume): FinalResume {
  return {
    personalInfo: {
      name: resume.personalInfo?.name || "",
      email: resume.personalInfo?.email || "",
      phone: resume.personalInfo?.phone || "",
      location: resume.personalInfo?.location || "",
      avatarUrl: resume.personalInfo?.avatarUrl,
    },
    jobIntent: resume.jobIntent || "",
    summary: resume.summary || "",
    coreSkills: [...(resume.coreSkills || [])],
    workExperience: (resume.workExperience || []).map((w) => ({
      company: w.company || "",
      role: w.role || "",
      period: w.period || "",
      bullets: [...(w.bullets || [])],
    })),
    projectExperience: (resume.projectExperience || []).map((p) => ({
      name: p.name || "",
      role: p.role || "",
      period: p.period || "",
      bullets: [...(p.bullets || [])],
    })),
    skillsAndTools: [...(resume.skillsAndTools || [])],
    education: {
      school: resume.education?.school || "",
      degree: resume.education?.degree || "",
      period: resume.education?.period || "",
    },
  };
}

function linesToList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[•*·\-]\s*/, "").trim())
    .filter(Boolean);
}

export function ResumeEditorDialog({
  resume,
  lang,
  onSave,
  triggerLabel = "编辑简历内容",
}: ResumeEditorDialogProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<FinalResume>(() => cloneResume(resume));
  const [coreSkillsText, setCoreSkillsText] = useState("");
  const [toolsText, setToolsText] = useState("");
  const [workBulletsText, setWorkBulletsText] = useState<string[]>([]);
  const [projBulletsText, setProjBulletsText] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      const cloned = cloneResume(resume);
      setDraft(cloned);
      setCoreSkillsText(cloned.coreSkills.join("\n"));
      setToolsText(cloned.skillsAndTools.join(" · "));
      setWorkBulletsText(cloned.workExperience.map((w) => w.bullets.join("\n")));
      setProjBulletsText(cloned.projectExperience.map((p) => p.bullets.join("\n")));
    }
  }, [open, resume]);

  const updateWorkField = (idx: number, field: keyof Omit<WorkExperience, "bullets">, val: string) => {
    setDraft((prev) => ({
      ...prev,
      workExperience: prev.workExperience.map((item, i) => (i === idx ? { ...item, [field]: val } : item)),
    }));
  };

  const addWorkItem = () => {
    setDraft((prev) => ({
      ...prev,
      workExperience: [...prev.workExperience, { company: "", role: "", period: "", bullets: [] }],
    }));
    setWorkBulletsText((prev) => [...prev, ""]);
  };

  const removeWorkItem = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      workExperience: prev.workExperience.filter((_, i) => i !== idx),
    }));
    setWorkBulletsText((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateProjField = (idx: number, field: keyof Omit<ProjectExperience, "bullets">, val: string) => {
    setDraft((prev) => ({
      ...prev,
      projectExperience: prev.projectExperience.map((item, i) => (i === idx ? { ...item, [field]: val } : item)),
    }));
  };

  const addProjItem = () => {
    setDraft((prev) => ({
      ...prev,
      projectExperience: [...prev.projectExperience, { name: "", role: "", period: "", bullets: [] }],
    }));
    setProjBulletsText((prev) => [...prev, ""]);
  };

  const removeProjItem = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      projectExperience: prev.projectExperience.filter((_, i) => i !== idx),
    }));
    setProjBulletsText((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = () => {
    const normalizedTools = toolsText
      .split(/[·,，;；|\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const updated: FinalResume = {
      ...draft,
      coreSkills: linesToList(coreSkillsText),
      skillsAndTools: normalizedTools,
      workExperience: draft.workExperience.map((w, idx) => ({
        ...w,
        bullets: linesToList(workBulletsText[idx] || ""),
      })),
      projectExperience: draft.projectExperience.map((p, idx) => ({
        ...p,
        bullets: linesToList(projBulletsText[idx] || ""),
      })),
    };
    onSave(updated, lang);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="text-xs text-indigo-700 border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 font-semibold gap-1 shadow-2xs"
        >
          <Pencil className="h-3.5 w-3.5 text-indigo-600" />
          <span>{triggerLabel}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88vh] max-w-4xl overflow-y-auto bg-white text-neutral-900 p-6 rounded-2xl">
        <DialogHeader className="pb-3 border-b border-neutral-200">
          <DialogTitle className="text-base font-bold text-neutral-900 flex items-center gap-2">
            <Pencil className="w-4 h-4 text-indigo-600" />
            <span>编辑{lang === "en" ? "英文版 (English)" : "中文版"}最终简历内容</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-neutral-500">
            修改保存后将立即同步更新实时模板预览、双栏对比、纯文本以及 Word / PDF 导出内容。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-3 text-xs">
          {/* 1. Personal Info & Intent */}
          <div className="rounded-xl border border-neutral-200 p-4 space-y-3 bg-neutral-50/50">
            <h4 className="font-bold text-neutral-800 text-xs">一、基本信息与求职意向</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">姓名</Label>
                <Input
                  value={draft.personalInfo.name}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, personalInfo: { ...p.personalInfo, name: e.target.value } }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">电话</Label>
                <Input
                  value={draft.personalInfo.phone}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, personalInfo: { ...p.personalInfo, phone: e.target.value } }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">邮箱</Label>
                <Input
                  value={draft.personalInfo.email}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, personalInfo: { ...p.personalInfo, email: e.target.value } }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">城市 / 所在地</Label>
                <Input
                  value={draft.personalInfo.location}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, personalInfo: { ...p.personalInfo, location: e.target.value } }))
                  }
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">求职意向</Label>
              <Input
                value={draft.jobIntent}
                onChange={(e) => setDraft((p) => ({ ...p, jobIntent: e.target.value }))}
              />
            </div>
          </div>

          {/* 2. Summary & Skills */}
          <div className="rounded-xl border border-neutral-200 p-4 space-y-3 bg-neutral-50/50">
            <h4 className="font-bold text-neutral-800 text-xs">二、职业摘要与核心能力</h4>
            <div className="space-y-1">
              <Label className="text-xs">职业摘要</Label>
              <Textarea
                className="min-h-[80px] text-xs bg-white"
                value={draft.summary}
                onChange={(e) => setDraft((p) => ({ ...p, summary: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">核心能力（每行一条）</Label>
                <Textarea
                  className="min-h-[90px] text-xs bg-white"
                  value={coreSkillsText}
                  onChange={(e) => setCoreSkillsText(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">技能与工具（用 · 或逗号分隔）</Label>
                <Textarea
                  className="min-h-[90px] text-xs bg-white"
                  value={toolsText}
                  onChange={(e) => setToolsText(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* 3. Work Experience */}
          <div className="rounded-xl border border-neutral-200 p-4 space-y-3 bg-neutral-50/50">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-neutral-800 text-xs">三、工作经历</h4>
              <Button type="button" variant="outline" size="sm" onClick={addWorkItem} className="h-7 text-xs gap-1">
                <Plus className="h-3 w-3" /> 新增一段工作经历
              </Button>
            </div>
            {draft.workExperience.map((work, idx) => (
              <div key={idx} className="rounded-lg border border-neutral-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-700">工作经历 #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => removeWorkItem(idx)}
                    className="text-rose-600 hover:text-rose-800 flex items-center gap-0.5 text-[11px] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" /> 删除
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Input
                    placeholder="公司名称"
                    value={work.company}
                    onChange={(e) => updateWorkField(idx, "company", e.target.value)}
                  />
                  <Input
                    placeholder="担任职位"
                    value={work.role}
                    onChange={(e) => updateWorkField(idx, "role", e.target.value)}
                  />
                  <Input
                    placeholder="起止时间（如 2022.06 - 至今）"
                    value={work.period}
                    onChange={(e) => updateWorkField(idx, "period", e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-neutral-500">工作业绩 Bullet（每行一条）</Label>
                  <Textarea
                    className="min-h-[85px] text-xs"
                    value={workBulletsText[idx] ?? ""}
                    onChange={(e) =>
                      setWorkBulletsText((prev) => prev.map((t, i) => (i === idx ? e.target.value : t)))
                    }
                  />
                </div>
              </div>
            ))}
          </div>

          {/* 4. Project Experience */}
          <div className="rounded-xl border border-neutral-200 p-4 space-y-3 bg-neutral-50/50">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-neutral-800 text-xs">四、项目经历</h4>
              <Button type="button" variant="outline" size="sm" onClick={addProjItem} className="h-7 text-xs gap-1">
                <Plus className="h-3 w-3" /> 新增一段项目经历
              </Button>
            </div>
            {draft.projectExperience.map((proj, idx) => (
              <div key={idx} className="rounded-lg border border-neutral-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-700">项目经历 #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => removeProjItem(idx)}
                    className="text-rose-600 hover:text-rose-800 flex items-center gap-0.5 text-[11px] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" /> 删除
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Input
                    placeholder="项目名称"
                    value={proj.name}
                    onChange={(e) => updateProjField(idx, "name", e.target.value)}
                  />
                  <Input
                    placeholder="项目角色"
                    value={proj.role}
                    onChange={(e) => updateProjField(idx, "role", e.target.value)}
                  />
                  <Input
                    placeholder="项目时间"
                    value={proj.period}
                    onChange={(e) => updateProjField(idx, "period", e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-neutral-500">项目成果 Bullet（每行一条）</Label>
                  <Textarea
                    className="min-h-[80px] text-xs"
                    value={projBulletsText[idx] ?? ""}
                    onChange={(e) =>
                      setProjBulletsText((prev) => prev.map((t, i) => (i === idx ? e.target.value : t)))
                    }
                  />
                </div>
              </div>
            ))}
          </div>

          {/* 5. Education */}
          <div className="rounded-xl border border-neutral-200 p-4 space-y-3 bg-neutral-50/50">
            <h4 className="font-bold text-neutral-800 text-xs">五、教育背景</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">学校名称</Label>
                <Input
                  value={draft.education.school}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, education: { ...p.education, school: e.target.value } }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">专业与学历</Label>
                <Input
                  value={draft.education.degree}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, education: { ...p.education, degree: e.target.value } }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">就读时间</Label>
                <Input
                  value={draft.education.period}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, education: { ...p.education, period: e.target.value } }))
                  }
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-200">
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
            <X className="h-3.5 w-3.5" /> 取消
          </Button>
          <Button type="button" size="sm" onClick={handleSave} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            <Check className="h-3.5 w-3.5" /> 保存简历修改
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
