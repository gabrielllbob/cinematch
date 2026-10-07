/**
 * Tipos do GlowCursor em JavaScript puro.
 *
 * O componente em si e .js (a conversao do React Bits nao tem build step
 * proprio). Estes tipos existem para o TypeScript da aplicacao consumir a
 * lib sem `any` implicito.
 */

export interface GlowCursorConfig {
  /** Cor no trecho mais brilhante da trilha. */
  color?: string;
  /** Cor misturada no fim da trilha. */
  secondaryColor?: string;
  /** Quantidade de pontos suavizados na trilha (2 a 64). */
  trailLength?: number;
  /** Largura do nucleo luminoso, em pixels. */
  trailWidth?: number;
  /** Quanto a trilha afina e escurece em direcao a cauda (0 a 1). */
  trailTaper?: number;
  /** Velocidade com que a cabeca alcanca o ponteiro. */
  followSpeed?: number;
  /** Forca do halo suave ao redor da trilha. */
  glowIntensity?: number;
  /** Distancia que o halo externo alcanca. */
  glowSpread?: number;
  /** Quanto de branco incandescente entra na parte mais clara. */
  hotspot?: number;
  /** Multiplicador final de luminancia. */
  brightness?: number;
  /** Opacidade geral da trilha. */
  opacity?: number;
  /** Velocidade do pulso de energia. 0 desliga. */
  pulseSpeed?: number;
  /** Quantidade de textura fina animada no brilho. */
  noiseStrength?: number;
  /** Apagar o efeito quando o ponteiro para ou sai do container. */
  idleFade?: boolean;
  /** Tempo parado (ms) antes de comecar a apagar. */
  idleTimeout?: number;
  /** Duracao aproximada do fade (ms). */
  fadeDuration?: number;
  /** Modo de composicao do canvas sobre o conteudo. */
  blendMode?: 'normal' | 'screen' | 'plus-lighter';
  /** Teto de resolucao de render (equilibrio entre nitidez e GPU). */
  maxDevicePixelRatio?: number;
  /** Liga/desliga o efeito. */
  enabled?: boolean;
  /**
   * Manter o buffer apos o compositing, permitindo ler os pixels. Custa
   * memoria; util apenas para testes automatizados.
   */
  preserveDrawingBuffer?: boolean;
  /**
   * Onde escutar o ponteiro. Padrao: o proprio container. Para um efeito de
   * tela cheia passe `window` — o container fica `pointer-events: none` e
   * portanto nunca recebe pointermove.
   */
  listenTarget?: EventTarget | null;
}

export interface GlowCursorInstance {
  /** Atualiza qualquer opcao ao vivo (a proxima animacao ja usa). */
  setConfig(next: GlowCursorConfig): void;
  /** Remove listeners, observer, canvas e libera os recursos de GPU. */
  destroy(): void;
  /** O canvas criado pela lib. */
  canvas: HTMLCanvasElement;
  /** Conta pixels com alfa acima do limiar (diagnostico/teste). */
  countLitPixels(threshold?: number): number;
  /** Soma dos canais de alfa — medida de energia que nao satura. */
  totalAlpha(): number;
  /** Estado interno (posicao, fade, erros de GL) para diagnostico. */
  debug(): Record<string, unknown>;
  readonly config: Required<GlowCursorConfig>;
}

export declare function createGlowCursor(
  container: HTMLElement,
  options?: GlowCursorConfig,
): GlowCursorInstance;

export default createGlowCursor;
