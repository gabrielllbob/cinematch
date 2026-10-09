import {
  Directive,
  ElementRef,
  OnDestroy,
  afterNextRender,
  inject,
  input,
} from '@angular/core';
import { createRippleDistortion } from '../../ripple-distortion/ripple-distortion';

/**
 * Aplica o efeito RippleDistortion (distorção de água com ondulações que
 * seguem o mouse) a um elemento. Convertido de React Bits para JS puro.
 *
 * O elemento hospedeiro vira o "palco": o canvas é inserido como primeiro
 * filho, com `position: absolute` e `pointer-events: none`, então o
 * conteúdo existente continua clicável e por cima.
 *
 * Uso:
 *   <div class="hero" appRippleDistortion src="/assets/wallpaper.jpg"> ... </div>
 */
@Directive({
  selector: '[appRippleDistortion]',
  standalone: true,
})
export class RippleDistortionDirective implements OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private ripple: { destroy: () => void; setConfig: (c: object) => void; setUniforms: (u: Record<string, unknown>) => void } | null = null;

  /** Imagem que sofre a distoção. */
  readonly src = input('/assets/wallpaper.jpg');
  /** Diâmetro de cada ondulação em px. */
  readonly brushSize = input(150);
  /** Fração da imagem que é deslocada (0-1). */
  readonly strength = input(0.2);
  /** Voltas completas que a direção de empurrão faz conforme o ripple cresce. */
  readonly swirl = input(1);
  /** Ondulações concêntricas dentro de cada ripple. */
  readonly rings = input(4);
  /** Quantas vezes o ripple cresce em relação ao seu tamanho. */
  readonly spread = input(5);
  /** Tempo de vida do ripple em segundos. */
  readonly fade = input(3);
  /** Distância mínima do ponteiro entre ripples em px. */
  readonly spacing = input(15);
  /** Separação cromática entre canais R e B. */
  readonly dispersion = input(0);
  /** Brilho nos ombros de cada ripple. */
  readonly glint = input(0);
  /** Cor que a água distorcida assume. */
  readonly tint = input('#a855f7');
  /** Intensidade do tint (0-1). */
  readonly tintAmount = input(0.1);
  /** Converte para tons de cinza. */
  readonly grayscale = input(true);
  /** Cor do brilho. */
  readonly highlightColor = input('#ffffff');
  /** Quando a água é perturbada: hover, click ou both. */
  readonly trigger = input<'hover' | 'click' | 'both'>('hover');
  /** Força do clique vs hover. */
  readonly clickStrength = input(2);
  /** Resolução do buffer: low, medium, high. */
  readonly quality = input<'low' | 'medium' | 'high'>('low');
  /** Liga/desliga o efeito. */
  readonly enabled = input(true);
  /**
   * Torna o canvas um overlay fixo por cima de TODO o conteúdo (incluindo cards),
   * em vez de ficar preso ao tamanho do elemento hospedeiro.
   */
  readonly overlay = input(false);

  constructor() {
    afterNextRender(() => {
      if (!this.podeAnimar()) return;

      const el = this.host.nativeElement;
      this.ripple = createRippleDistortion(el, {
        src: this.src(),
        brushSize: this.brushSize(),
        strength: this.strength(),
        swirl: this.swirl(),
        rings: this.rings(),
        spread: this.spread(),
        fade: this.fade(),
        spacing: this.spacing(),
        dispersion: this.dispersion(),
        glint: this.glint(),
        tint: this.tint(),
        tintAmount: this.tintAmount(),
        grayscale: this.grayscale(),
        highlightColor: this.highlightColor(),
        trigger: this.trigger(),
        clickStrength: this.clickStrength(),
        quality: this.quality(),
        enabled: this.enabled(),
      });

      if (this.overlay()) {
        const canvas = el.querySelector('canvas');
        if (canvas) {
          canvas.style.position = 'fixed';
          canvas.style.top = '0';
          canvas.style.left = '0';
          canvas.style.width = '100vw';
          canvas.style.height = '100vh';
          canvas.style.zIndex = '9999';
          canvas.style.pointerEvents = 'none';
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.ripple?.destroy();
    this.ripple = null;
  }

  /** Um canvas WebGL rodando a 60fps não se justifica em toque nem para
   *  quem pediu menos movimento. */
  private podeAnimar(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    return window.matchMedia('(hover: hover)').matches;
  }
}
