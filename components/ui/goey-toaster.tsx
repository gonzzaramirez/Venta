"use client"

import { GooeyToaster as GooeyToasterPrimitive, gooeyToast } from "goey-toast"
import type { GooeyToasterProps } from "goey-toast"

export { gooeyToast }
export type { GooeyToasterProps }
export type {
  GooeyToastOptions,
  GooeyPromiseData,
  GooeyToastAction,
  GooeyToastClassNames,
  GooeyToastTimings,
} from "goey-toast"

/**
 * Toast con la API de goey-toast, pero con la piel del sistema: tarjeta blanca,
 * hairline y tipografía propia. El "blob" líquido se oculta para mantener el
 * mismo lenguaje sobrio que el resto de la app.
 */
const GOOEY_THEME_CSS = `
[data-sonner-toaster] {
  z-index: 80 !important;
}
[data-sonner-toaster][data-y-position="top"] {
  --offset-top: 68px !important;
  --offset-right: 20px !important;
}
[data-sonner-toast] {
  width: fit-content;
  background: transparent;
}
.gooey-wrapper {
  font-family: var(--font-instrument), ui-sans-serif, system-ui, sans-serif;
  color: var(--foreground);
  background: #ffffff;
  border: 1px solid #dfe7d9;
  border-radius: 12px;
  box-shadow: 0 8px 24px rgba(15, 29, 7, 0.08), 0 1px 2px rgba(15, 29, 7, 0.04);
  overflow: hidden;
  --gooey-fill: #ffffff;
  --gooey-border: #dfe7d9;
  --gooey-title-default: #0e0f0c;
  --gooey-title-success: #0e0f0c;
  --gooey-title-error: #b3261e;
  --gooey-title-warning: #9a6216;
  --gooey-title-info: #0e0f0c;
  --gooey-title-loading: #54634d;
  --gooey-description: #54634d;
  --gooey-timestamp: #7c8a74;
  --gooey-progress-track: #eef4e8;
  --gooey-progress-default: #163300;
  --gooey-progress-success: #4ea832;
  --gooey-progress-error: #cb272f;
  --gooey-progress-warning: #9a6216;
  --gooey-progress-info: #2f6f9e;
}
.gooey-blobSvg,
.gooey-blobPath,
.gooey-closeButton {
  display: none !important;
}
.gooey-content {
  max-height: none !important;
  overflow: visible !important;
}
.gooey-description {
  opacity: 1 !important;
}
.gooey-contentCompact {
  padding: 10px 12px !important;
}
.gooey-contentExpanded {
  padding: 10px 12px 14px !important;
  min-width: 240px !important;
  max-width: 340px !important;
}
.gooey-header {
  gap: 7px !important;
  justify-content: flex-start !important;
  width: 100%;
}
.gooey-title {
  font-size: 13px !important;
  font-weight: 600 !important;
  line-height: 1.3 !important;
  letter-spacing: -0.005em;
}
.gooey-description {
  font-size: 12px !important;
  line-height: 1.45 !important;
  margin-top: 2px !important;
}
.gooey-timestamp {
  font-size: 10.5px !important;
}
.gooey-wrapper {
  width: fit-content !important;
  min-width: 210px;
}
.gooey-content { text-align: left !important; }
.gooey-timestamp { display: none !important; }
.gooey-iconWrapper {
  color: #4ea832;
}
.gooey-progressBar {
  border-radius: 999px;
}
`

function GooeyToaster(props: GooeyToasterProps) {
  return (
    <>
      <style>{GOOEY_THEME_CSS}</style>
      <GooeyToasterPrimitive
        closeButton={false}
        position="bottom-right"
        theme="light"
        visibleToasts={3}
        {...props}
      />
    </>
  )
}

export { GooeyToaster }






