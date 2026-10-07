import {
  Directive,
  ElementRef,
  OnDestroy,
  afterNextRender,
  inject,
  input,
} from '@angular/core';
import { createGlowCursor } from '../../glow-cursor/glow-cursor';

/**
 * Aplica o efeito GlowCursor (trilha luminosa que segue o ponteiro) a um
 * elemento. Envolve a versao em JavaScript puro, que veio da conversao do
 * componente React do React Bits.
 *
 * O elemento hospedeiro vira o "palco": o canvas e inserido como primeiro
 * filho, com `position: absolute` e `pointer-events: none`, entao o
 * conteudo existente continua clicavel e por cima.
 *
 * Uso:
 *   <div class="hero" appGlowCursor color="#f5a524" [trailLength]="28"> ... </div>
 *
 * Nao liga o efeito quando:
 *   - o dispositivo nao tem ponteiro preciso (toque): nao ha cursor a seguir;
 *   - o usuario pediu menos animacao (`prefers-reduced-motion`), que e
 *     criterio de acessibilidade (WCAG 2.3.3).
 */
@Directive({
  selector: '[appGlowCursor]',
  standalone: true,
})
export class GlowCursorDirective implements OnDestroy {
  private readonly host = inject(ElementRef<HTMLElement>);
  private cursor: { setConfig: (c: object) => void; destroy: () => void } | null = null;

  /** Cor do trecho mais brilhante da trilha. */
  readonly color = input('#22d3ee');
  /** Cor que entra no fim da trilha. */
  readonly secondaryColor = input('#f5a524');
  readonly trailLength = input(40);
  readonly trailWidth = input(8);
  readonly trailTaper = input(0.8);
  readonly followSpeed = input(0.16);
  readonly glowIntensity = input(1.9);
  readonly glowSpread = input(1.2);
  readonly hotspot = input(0.65);
  readonly brightness = input(1.25);
  readonly opacity = input(1);
  readonly pulseSpeed = input(1.1);
  readonly noiseStrength = input(0.035);
  readonly idleFade = input(true);
  readonly idleTimeout = input(700);
  readonly fadeDuration = input(900);
  readonly blendMode = input<'normal' | 'screen' | 'plus-lighter'>('screen');
  readonly maxDevicePixelRatio = input(1.5);
  /**
   * Efeito de tela cheia: o canvas vira uma camada fixa cobrindo a viewport
   * e o ponteiro e lido de `window`. Sem isto, o efeito fica limitado ao
   * tamanho do elemento hospedeiro — util para um cartao, inutil para a
   * pagina (o cursor passa a maior parte do tempo fora da area).
   */
  readonly fullscreen = input(false);

  constructor() {
    // afterNextRender garante que o elemento ja esta no DOM com tamanho
    // calculado — criar o renderer antes disso daria um canvas 1x1.
    afterNextRender(() => {
      if (!this.podeAnimar()) return;

      const el = this.host.nativeElement;
      this.cursor = createGlowCursor(el, {
        // Em tela cheia o container e uma camada inerte: quem alimenta a
        // posicao e a window, senao o efeito nunca receberia pointermove.
        listenTarget: this.fullscreen() ? window : null,
        color: this.color(),
        secondaryColor: this.secondaryColor(),
        trailLength: this.trailLength(),
        trailWidth: this.trailWidth(),
        trailTaper: this.trailTaper(),
        followSpeed: this.followSpeed(),
        glowIntensity: this.glowIntensity(),
        glowSpread: this.glowSpread(),
        hotspot: this.hotspot(),
        brightness: this.brightness(),
        opacity: this.opacity(),
        pulseSpeed: this.pulseSpeed(),
        noiseStrength: this.noiseStrength(),
        idleFade: this.idleFade(),
        idleTimeout: this.idleTimeout(),
        fadeDuration: this.fadeDuration(),
        blendMode: this.blendMode(),
        maxDevicePixelRatio: this.maxDevicePixelRatio(),
      });
    });
  }

  ngOnDestroy(): void {
    this.cursor?.destroy();
    this.cursor = null;
  }

  /** Um canvas WebGL rodando a 60fps nao se justifica em toque nem para
   *  quem pediu menos movimento. */
  private podeAnimar(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    // `hover: hover` = o dispositivo tem um ponteiro que paira de verdade.
    return window.matchMedia('(hover: hover)').matches;
  }
}
