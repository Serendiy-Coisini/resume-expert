import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  BorderStyle,
  Table,
  TableRow,
  TableCell,
  WidthType,
} from "docx";
import type { FinalResume } from "@/types/resume";

interface DocxExportOptions {
  themeColor?: string;
  lang?: "zh" | "en";
}

function normalizeDocxHexColor(rawColor?: string, fallback = "1E3A8A"): string {
  const cleaned = (rawColor || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return cleaned
      .split("")
      .map((ch) => ch + ch)
      .join("")
      .toUpperCase();
  }
  return fallback;
}

/**
 * Creates a section heading paragraph with styled bottom border and primary accent color.
 */
function createSectionHeader(title: string, colorHex: string, fontFamily: string): Paragraph {
  const cleanColor = normalizeDocxHexColor(colorHex);
  return new Paragraph({
    spacing: { before: 240, after: 120 },
    border: {
      bottom: {
        color: cleanColor,
        space: 4,
        style: BorderStyle.SINGLE,
        size: 12,
      },
    },
    children: [
      new TextRun({
        text: title,
        bold: true,
        size: 24, // 12pt
        color: cleanColor,
        font: fontFamily,
      }),
    ],
  });
}

/**
 * Builds a professional OpenXML native (.docx) Document from a FinalResume object.
 */
export async function generateResumeDocx(
  resume: FinalResume,
  options: DocxExportOptions = {}
): Promise<Blob> {
  const themeColor = normalizeDocxHexColor(options.themeColor);
  const isEn = options.lang === "en";
  const fontFamily = isEn ? "Calibri" : "Microsoft YaHei";
  const p = resume.personalInfo || { name: isEn ? "Candidate" : "求职者", email: "", phone: "", location: "" };

  const paragraphs: (Paragraph | Table)[] = [];

  // 1. Header Name
  paragraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 100, after: 60 },
      children: [
        new TextRun({
          text: p.name || (isEn ? "Resume" : "个人简历"),
          bold: true,
          size: 36, // 18pt
          color: themeColor,
          font: fontFamily,
        }),
      ],
    })
  );

  // 2. Job Intent (if present)
  if (resume.jobIntent?.trim()) {
    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 60 },
        children: [
          new TextRun({
            text: isEn ? `Target Role: ${resume.jobIntent.trim()}` : `求职意向：${resume.jobIntent.trim()}`,
            bold: true,
            size: 22, // 11pt
            color: "475569",
            font: fontFamily,
          }),
        ],
      })
    );
  }

  // 3. Contact Details
  const contactParts = [p.email, p.phone, p.location].filter(Boolean);
  if (contactParts.length > 0) {
    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 180 },
        children: [
          new TextRun({
            text: contactParts.join("  |  "),
            size: 20, // 10pt
            color: "64748B",
            font: fontFamily,
          }),
        ],
      })
    );
  }

  // 4. Professional Summary
  if (resume.summary?.trim()) {
    paragraphs.push(createSectionHeader(isEn ? "▌ PROFESSIONAL SUMMARY" : "▌ 职业摘要 PROFILE", themeColor, fontFamily));
    paragraphs.push(
      new Paragraph({
        spacing: { before: 60, after: 120 },
        children: [
          new TextRun({
            text: resume.summary.trim(),
            size: 21, // 10.5pt
            color: "334155",
            font: fontFamily,
          }),
        ],
      })
    );
  }

  // 5. Core Skills
  if (resume.coreSkills && resume.coreSkills.length > 0) {
    paragraphs.push(createSectionHeader(isEn ? "▌ CORE COMPETENCIES" : "▌ 核心能力 CORE COMPETENCIES", themeColor, fontFamily));
    paragraphs.push(
      new Paragraph({
        spacing: { before: 60, after: 120 },
        children: [
          new TextRun({
            text: resume.coreSkills.join("  ·  "),
            size: 21,
            color: "1E293B",
            bold: true,
            font: fontFamily,
          }),
        ],
      })
    );
  }

  // 6. Work Experience
  if (resume.workExperience && resume.workExperience.length > 0) {
    paragraphs.push(createSectionHeader(isEn ? "▌ WORK EXPERIENCE" : "▌ 工作经历 WORK EXPERIENCE", themeColor, fontFamily));

    for (const w of resume.workExperience) {
      // Header row: Company · Role (Left) & Period (Right)
      const workHeaderTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.NONE },
          bottom: { style: BorderStyle.NONE },
          left: { style: BorderStyle.NONE },
          right: { style: BorderStyle.NONE },
          insideHorizontal: { style: BorderStyle.NONE },
          insideVertical: { style: BorderStyle.NONE },
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 70, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: `${w.company || ""} · ${w.role || ""}`,
                        bold: true,
                        size: 22,
                        color: "0F172A",
                        font: fontFamily,
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 30, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: w.period || "",
                        size: 20,
                        color: "64748B",
                        font: fontFamily,
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      });
      paragraphs.push(workHeaderTable);

      // Bullets
      if (w.bullets && w.bullets.length > 0) {
        for (const bullet of w.bullets) {
          paragraphs.push(
            new Paragraph({
              bullet: { level: 0 },
              spacing: { before: 40, after: 40 },
              children: [
                new TextRun({
                  text: bullet,
                  size: 21,
                  color: "334155",
                  font: fontFamily,
                }),
              ],
            })
          );
        }
      }

      // Spacing between experience items
      paragraphs.push(new Paragraph({ spacing: { before: 60, after: 60 } }));
    }
  }

  // 7. Project Experience
  if (resume.projectExperience && resume.projectExperience.length > 0) {
    paragraphs.push(createSectionHeader(isEn ? "▌ PROJECT EXPERIENCE" : "▌ 项目经历 PROJECT EXPERIENCE", themeColor, fontFamily));

    for (const pr of resume.projectExperience) {
      const projHeaderTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.NONE },
          bottom: { style: BorderStyle.NONE },
          left: { style: BorderStyle.NONE },
          right: { style: BorderStyle.NONE },
          insideHorizontal: { style: BorderStyle.NONE },
          insideVertical: { style: BorderStyle.NONE },
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 70, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: `${pr.name || ""} · ${pr.role || ""}`,
                        bold: true,
                        size: 22,
                        color: "0F172A",
                        font: fontFamily,
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 30, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: pr.period || "",
                        size: 20,
                        color: "64748B",
                        font: fontFamily,
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      });
      paragraphs.push(projHeaderTable);

      if (pr.bullets && pr.bullets.length > 0) {
        for (const bullet of pr.bullets) {
          paragraphs.push(
            new Paragraph({
              bullet: { level: 0 },
              spacing: { before: 40, after: 40 },
              children: [
                new TextRun({
                  text: bullet,
                  size: 21,
                  color: "334155",
                  font: fontFamily,
                }),
              ],
            })
          );
        }
      }

      paragraphs.push(new Paragraph({ spacing: { before: 60, after: 60 } }));
    }
  }

  // 8. Education
  if (resume.education && (resume.education.school || resume.education.degree)) {
    paragraphs.push(createSectionHeader(isEn ? "▌ EDUCATION" : "▌ 教育背景 EDUCATION", themeColor, fontFamily));
    const eduParts = [
      resume.education.school,
      resume.education.degree,
      resume.education.period,
    ].filter(Boolean);

    paragraphs.push(
      new Paragraph({
        spacing: { before: 60, after: 120 },
        children: [
          new TextRun({
            text: eduParts.join("  ·  "),
            size: 21,
            bold: true,
            color: "1E293B",
            font: fontFamily,
          }),
        ],
      })
    );
  }

  // 9. Skills and Tools
  if (resume.skillsAndTools && resume.skillsAndTools.length > 0) {
    paragraphs.push(createSectionHeader(isEn ? "▌ SKILLS & TOOLS" : "▌ 技能软件 & 工具 SKILLS & TOOLS", themeColor, fontFamily));
    paragraphs.push(
      new Paragraph({
        spacing: { before: 60, after: 120 },
        children: [
          new TextRun({
            text: resume.skillsAndTools.join("  ·  "),
            size: 21,
            color: "334155",
            font: fontFamily,
          }),
        ],
      })
    );
  }

  // Create document
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 720, // 0.5 inch / ~12.7mm
              bottom: 720,
              left: 720,
              right: 720,
            },
          },
        },
        children: paragraphs,
      },
    ],
  });

  return await Packer.toBlob(doc);
}
