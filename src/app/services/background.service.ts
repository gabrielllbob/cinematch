import { Injectable, afterNextRender } from '@angular/core';
import { createRippleDistortion } from '../../ripple-distortion/ripple-distortion';
import { createGlowCursor } from '../../glow-cursor/glow-cursor';

/**
 * BackgroundService — monta os efeitos de fundo globais (RippleDistortion e
 * GlowCursor) diretamente no <body>, fora de qualquer componente.
 *
 * Por que no body e não numa div de componente:
 *  - um componente Angular é renderizado dentro de <app-root>, que tem
 *    empilhamento próprio (stacking context). Qualquer z-index colocado lá
 *    compete com os cards do catálogo, o modal e o chat — foi exatamente o
 *    bug do ripple "sumindo" atrás de elementos.
 *  - no body, os efeitos são irmãos de <app-root>: z-index 0 (ripple, atrás
 *    de tudo) e 9999 (glow, na frente de tudo) valem contra a página inteira,
 *    sem herdar contexto de empilhamento de ninguém.
 *
 * Os elementos vão SOLTOS no body (sem wrapper): um wrapper `position: fixed`
 * cria stacking context e prende o z-index dos filhos, anulando o 9999 do glow.
 */
@Injectable({ providedIn: 'root' })
export class BackgroundService {
  private ripple: { destroy: () => void } | null = null;
  private glow: { destroy: () => void } | null = null;
  private root: HTMLElement | null = null;

  constructor() {
    // afterNextRender garante que o DOM existe e a viewport já tem tamanho
    // real quando o canvas WebGL for medido.
    afterNextRender(() => this.mount());
  }

  private mount(): void {
    if (this.root || typeof document === 'undefined') return;

    // IMPORTANTE: os dois efeitos são anexados DIRETO no <body>, sem wrapper.
    // Um wrapper com `position: fixed` cria stacking context e prende os
    // z-index dos filhos — foi o que impedia o glow (9999) de passar na
    // frente do .page (z-index 1). Soltos no body, cada z-index vale contra
    // a página inteira.
    this.root = document.body;

    // --- RippleDistortion: fundo de tudo (z-index 0) ---
    const rippleEl = document.createElement('div');
    rippleEl.className = 'ripple-layer';
    document.body.appendChild(rippleEl);
    this.ripple = createRippleDistortion(rippleEl, {
      src: '/assets/wallpaper.jpg',
      brushSize: 40,
      strength: 0.01,
      swirl: 3,
      rings: 5,
      grayscale: false,
      spread: 10,
      fade: 5,
      spacing: 40,
      tintAmount: 0,
      clickStrength: 4,
      trigger: 'both',
      quality: 'medium',
    });

    // --- GlowCursor: na frente de tudo (z-index 9999) ---
    const glowEl = document.createElement('div');
    glowEl.className = 'glow-layer';
    document.body.appendChild(glowEl);
    this.glow = createGlowCursor(glowEl, {
      listenTarget: window,
      color: '#ff0000',
      secondaryColor: '#3e00ff',
      trailLength: 9,
      trailWidth: 2,
      followSpeed: 0.33,
      glowIntensity: 2,
      glowSpread: 3,
      brightness: 2.5,
      idleTimeout: 2000,
      fadeDuration: 2500,
    });
  }

  destroy(): void {
    this.ripple?.destroy();
    this.glow?.destroy();
    this.ripple = this.glow = null;
    this.root = null;
  }
}
