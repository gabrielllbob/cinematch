/**
 * Declarações TypeScript para o módulo JavaScript puro ripple-distortion.js.
 * O arquivo .js não tem tipos próprios; esta declaration file permite que
 * o Angular o importe com type-safety.
 */

export interface RippleDistortionOptions {
  src?: string;
  brushSize?: number;
  strength?: number;
  swirl?: number;
  rings?: number;
  spread?: number;
  fade?: number;
  spacing?: number;
  dispersion?: number;
  glint?: number;
  tint?: string;
  tintAmount?: number;
  grayscale?: boolean;
  highlightColor?: string;
  trigger?: 'hover' | 'click' | 'both';
  clickStrength?: number;
  quality?: 'low' | 'medium' | 'high';
  enabled?: boolean;
}

export interface RippleDistortionHandle {
  destroy: () => void;
  setConfig: (config: Partial<RippleDistortionOptions>) => void;
  setUniforms: (uniforms: Record<string, unknown>) => void;
}

export function createRippleDistortion(
  mount: HTMLElement,
  options?: RippleDistortionOptions,
): RippleDistortionHandle;
