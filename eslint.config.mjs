import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // Local base64/blob user avatars, OCR screenshot previews, and Lego canvas/print nodes
    // require native <img> elements for html2canvas and standalone iframe print fidelity.
    files: [
      "src/components/legoDesigner/**/*.{ts,tsx}",
      "src/components/shared/template-customizer.tsx",
      "src/components/steps/input-step.tsx",
    ],
    rules: {
      "@next/next/no-img-element": "off",
    },
  },
];

export default eslintConfig;
