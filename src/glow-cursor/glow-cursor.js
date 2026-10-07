/**
 * GlowCursor — versao em JavaScript puro (vanilla).
 *
 * Convertido do componente React do React Bits. A logica de renderizacao,
 * os shaders e o comportamento sao identicos; o que mudou foi so a forma de
 * ligar/desligar o efeito:
 *
 *   React                          -> JavaScript puro
 *   ---------------------------------------------------------------
 *   useRef                         -> variaveis locais do closure
 *   useEffect(() => {...}, [dpr])  -> createGlowCursor() / destroy()
 *   propsRef.current = {...}       -> setConfig({...}) a cada frame
 *   children (ReactNode)           -> conteudo que ja existe no container
 *
 * Uso:
 *   import { createGlowCursor } from './glow-cursor.js';
 *   const cursor = createGlowCursor(document.querySelector('#palco'), {
 *     color: '#C17D0B',
 *   });
 *   cursor.setConfig({ trailLength: 24 });   // atualiza ao vivo
 *   cursor.destroy();                        // remove listeners e o GL
 */

import { Mesh, Program, Renderer, Triangle } from 'ogl';

const MAX_POINTS = 64;

const VERTEX_SHADER = `
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

#define MAX_POINTS 64

uniform vec2 uResolution;
uniform vec2 uPoints[MAX_POINTS];
uniform float uPointCount;
uniform vec3 uColor;
uniform vec3 uSecondaryColor;
uniform float uTrailWidth;
uniform float uTaper;
uniform float uGlowIntensity;
uniform float uGlowSpread;
uniform float uHotspot;
uniform float uBrightness;
uniform float uOpacity;
uniform float uPulseSpeed;
uniform float uNoiseStrength;
uniform float uNormalBlend;
uniform float uTime;
uniform float uFade;

varying vec2 vUv;

float sRGB(float x) {
  if (x <= 0.00031308) return 12.92 * x;
  return 1.055 * pow(x, 1.0 / 2.4) - 0.055;
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float filmGrain(vec2 p, float time) {
  float frame = time * 18.0;
  float frameIndex = mod(floor(frame), 256.0);
  float nextFrameIndex = mod(frameIndex + 1.0, 256.0);
  float blend = fract(frame);
  blend = blend * blend * (3.0 - 2.0 * blend);
  vec2 pixel = floor(p);
  float current = hash(pixel + vec2(frameIndex * 17.0, frameIndex * 31.0));
  float next = hash(pixel + vec2(nextFrameIndex * 17.0, nextFrameIndex * 31.0));
  return mix(current, next, blend) * 2.0 - 1.0;
}

void main() {
  vec2 pixel = vUv * uResolution;
  float denominator = max(uPointCount - 1.0, 1.0);
  float strongest = 0.0;
  float strongestCore = 0.0;
  float colorWeight = 0.0;
  vec3 colorSum = vec3(0.0);

  for (int i = 0; i < MAX_POINTS - 1; i++) {
    float index = float(i);
    float active = 1.0 - step(uPointCount - 1.0, index);
    vec2 start = uPoints[i];
    vec2 end = uPoints[i + 1];
    vec2 toPixel = pixel - start;
    vec2 segment = end - start;
    float along = clamp(dot(toPixel, segment) / max(dot(segment, segment), 0.0001), 0.0, 1.0);
    float progress = clamp((index + along) / denominator, 0.0, 1.0);
    float life = pow(max(1.0 - progress, 0.0), mix(0.55, 1.25, uTaper));
    float width = uTrailWidth * mix(1.0, 0.25, pow(progress, mix(0.55, 1.6, uTaper)));
    float distanceToTrail = length(toPixel - segment * along);
    float falloff = max(width * (0.8 + uGlowSpread * 1.4), 0.5);
    float beam = min(1.0, (falloff * falloff) / (distanceToTrail * distanceToTrail + falloff * falloff));
    float core = exp(-pow(distanceToTrail / max(width, 0.5), 2.0) * 2.5);
    float pulseAmount = min(abs(uPulseSpeed), 1.0);
    float pulse = 1.0 + sin(uTime * uPulseSpeed * 3.0 - progress * 11.0) * 0.16 * pulseAmount;
    float intensity = (core + beam * uGlowIntensity * 0.55) * life * pulse * active;
    vec3 segmentColor = mix(uColor, uSecondaryColor, progress);

    strongest = max(strongest, intensity);
    strongestCore = max(strongestCore, core * life * active);
    colorSum += segmentColor * intensity;
    colorWeight += intensity;
  }

  float grain = filmGrain(pixel, uTime);
  float noiseAmount = (1.0 - exp(-uNoiseStrength * 2.2)) * 0.4;
  float alpha = clamp(strongest * uOpacity * uFade, 0.0, 1.0);
  if (alpha < 0.0005) discard;

  vec3 color = colorSum / max(colorWeight, 0.0001);
  color = mix(color, vec3(1.0), smoothstep(0.25, 0.95, strongestCore) * uHotspot);
  float luminance = sRGB(clamp(strongest * uBrightness, 0.0, 1.0));
  luminance *= 1.0 + grain * noiseAmount;
  vec3 additiveColor = color * luminance;
  float normalAlpha = clamp(strongest * uBrightness * uOpacity * uFade, 0.0, 1.0);
  vec3 normalColor = mix(color, vec3(1.0), smoothstep(0.45, 1.0, strongestCore) * uHotspot * 0.35);
  gl_FragColor = vec4(mix(additiveColor, normalColor, uNormalBlend), mix(alpha, normalAlpha, uNormalBlend));
}
`;

const DEFAULTS = {
  color: '#67E8F9',
  secondaryColor: '#A78BFA',
  trailLength: 40,
  trailWidth: 8,
  trailTaper: 0.8,
  followSpeed: 0.16,
  glowIntensity: 1.9,
  glowSpread: 1.2,
  hotspot: 0.65,
  brightness: 1.25,
  opacity: 1,
  pulseSpeed: 1.1,
  noiseStrength: 0.035,
  idleFade: true,
  idleTimeout: 700,
  fadeDuration: 900,
  blendMode: 'screen',
  maxDevicePixelRatio: 1.5,
  enabled: true,
  /**
   * Onde escutar o ponteiro. Por padrao o proprio container — certo quando
   * ele ja cobre a area de interesse. Para um efeito de TELA CHEIA o
   * container precisa ser `pointer-events: none` (senao bloqueia os cliques
   * da pagina), e um elemento sem eventos nunca recebe pointermove: passe
   * `window` para seguir o ponteiro sem roubar cliques.
   */
  listenTarget: null,
  // Manter o buffer de desenho apos o compositing. Custa memoria e so serve
  // para LER os pixels (testes automatizados, captura de imagem). Em
  // producao fica false.
  preserveDrawingBuffer: false,
};

const hexToRgb = (hex) => {
  let value = (hex || '').replace('#', '').trim();
  if (value.length === 3) {
    value = value
      .split('')
      .map((char) => char + char)
      .join('');
  }
  const parsed = Number.parseInt(value || '000000', 16);
  return [((parsed >> 16) & 255) / 255, ((parsed >> 8) & 255) / 255, (parsed & 255) / 255];
};

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/**
 * @param {HTMLElement} container Elemento que recebe o efeito. Precisa ter
 *   tamanho (o canvas e posicionado em cima dele) e `position` definido —
 *   a classe .glow-cursor cuida disso.
 * @param {object} [options] Mesmas props do componente React.
 * @returns {{setConfig: Function, destroy: Function, canvas: HTMLCanvasElement}}
 */
export function createGlowCursor(container, options = {}) {
  if (!container) throw new Error('createGlowCursor: container obrigatorio');

  const config = { ...DEFAULTS, ...options };

  container.classList.add('glow-cursor');

  const canvas = document.createElement('canvas');
  canvas.className = 'glow-cursor__canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.mixBlendMode = config.blendMode;
  container.insertBefore(canvas, container.firstChild);

  const renderer = new Renderer({
    canvas,
    alpha: true,
    dpr: Math.min(window.devicePixelRatio || 1, config.maxDevicePixelRatio),
    preserveDrawingBuffer: config.preserveDrawingBuffer,
  });
  const gl = renderer.gl;
  gl.clearColor(0, 0, 0, 0);

  const pointData = Array(MAX_POINTS * 2).fill(0);
  const points = Array.from({ length: MAX_POINTS }, () => ({ x: 0, y: 0 }));
  const target = { x: 0, y: 0 };
  const head = { x: 0, y: 0 };

  const program = new Program(gl, {
    vertex: VERTEX_SHADER,
    fragment: FRAGMENT_SHADER,
    uniforms: {
      uResolution: { value: [1, 1] },
      uPoints: { value: pointData },
      uPointCount: { value: config.trailLength },
      uColor: { value: hexToRgb(config.color) },
      uSecondaryColor: { value: hexToRgb(config.secondaryColor) },
      uTrailWidth: { value: config.trailWidth },
      uTaper: { value: config.trailTaper },
      uGlowIntensity: { value: config.glowIntensity },
      uGlowSpread: { value: config.glowSpread },
      uHotspot: { value: config.hotspot },
      uBrightness: { value: config.brightness },
      uOpacity: { value: config.opacity },
      uPulseSpeed: { value: config.pulseSpeed },
      uNoiseStrength: { value: config.noiseStrength },
      uNormalBlend: { value: config.blendMode === 'normal' ? 1 : 0 },
      uTime: { value: 0 },
      uFade: { value: 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });

  let width = 1;
  let height = 1;
  let initialized = false;
  let pointerInside = false;
  let fade = 0;
  let lastInputTime = performance.now();
  let lastFrameTime = performance.now();
  let raf = 0;
  let destroyed = false;

  const resize = () => {
    width = Math.max(container.clientWidth, 1);
    height = Math.max(container.clientHeight, 1);
    renderer.setSize(width, height);
    program.uniforms.uResolution.value = [width, height];
  };

  const initializeTrail = (x, y) => {
    target.x = x;
    target.y = y;
    head.x = x;
    head.y = y;
    for (const point of points) {
      point.x = x;
      point.y = y;
    }
    initialized = true;
    fade = 1;
  };

  const updatePointer = (event) => {
    // Em modo tela cheia o container coincide com a viewport: usar o
    // clientX/clientY direto evita uma leitura de layout (getBoundingClientRect)
    // a cada movimento do mouse, que causaria reflow constante.
    const rect = usaContainer ? container.getBoundingClientRect() : null;
    const x = rect
      ? clamp(event.clientX - rect.left, 0, rect.width)
      : clamp(event.clientX, 0, width);
    // O eixo Y e invertido: o GL tem origem embaixo, o ponteiro em cima.
    const y = rect
      ? clamp(rect.height - (event.clientY - rect.top), 0, rect.height)
      : clamp(height - event.clientY, 0, height);
    if (!initialized) initializeTrail(x, y);
    target.x = x;
    target.y = y;
    pointerInside = true;
    lastInputTime = performance.now();
  };

  const onPointerLeave = () => {
    pointerInside = false;
    lastInputTime = performance.now();
  };

  const render = (now) => {
    if (destroyed) return;
    const delta = Math.min((now - lastFrameTime) / 16.667, 3);
    lastFrameTime = now;

    if (initialized) {
      const headEase = 1 - Math.pow(1 - clamp(config.followSpeed, 0.01, 0.99), delta);
      const chainBase = clamp(0.28 + config.followSpeed * 0.35, 0.08, 0.92);
      const chainEase = 1 - Math.pow(1 - chainBase, delta);
      head.x += (target.x - head.x) * headEase;
      head.y += (target.y - head.y) * headEase;
      points[0].x = head.x;
      points[0].y = head.y;

      for (let i = 1; i < MAX_POINTS; i++) {
        points[i].x += (points[i - 1].x - points[i].x) * chainEase;
        points[i].y += (points[i - 1].y - points[i].y) * chainEase;
      }

      for (let i = 0; i < MAX_POINTS; i++) {
        pointData[i * 2] = points[i].x;
        pointData[i * 2 + 1] = points[i].y;
      }
    }

    const idleFor = now - lastInputTime;
    const shouldFade = config.idleFade && (!pointerInside || idleFor > config.idleTimeout);
    const fadeStep = (16.667 * delta) / Math.max(config.fadeDuration, 16);
    const fadeTarget = initialized && config.enabled && !shouldFade ? 1 : 0;
    fade += (fadeTarget - fade) * Math.min(1, fadeStep * 7);

    program.uniforms.uPointCount.value = clamp(Math.round(config.trailLength), 2, MAX_POINTS);
    program.uniforms.uColor.value = hexToRgb(config.color);
    program.uniforms.uSecondaryColor.value = hexToRgb(config.secondaryColor);
    program.uniforms.uTrailWidth.value = Math.max(config.trailWidth, 0.1);
    program.uniforms.uTaper.value = clamp(config.trailTaper, 0, 1);
    program.uniforms.uGlowIntensity.value = Math.max(config.glowIntensity, 0);
    program.uniforms.uGlowSpread.value = Math.max(config.glowSpread, 0);
    program.uniforms.uHotspot.value = clamp(config.hotspot, 0, 1);
    program.uniforms.uBrightness.value = Math.max(config.brightness, 0);
    program.uniforms.uOpacity.value = clamp(config.opacity, 0, 1);
    program.uniforms.uPulseSpeed.value = config.pulseSpeed;
    program.uniforms.uNoiseStrength.value = clamp(config.noiseStrength, 0, 1);
    program.uniforms.uNormalBlend.value = config.blendMode === 'normal' ? 1 : 0;
    program.uniforms.uTime.value = now * 0.001;
    program.uniforms.uFade.value = fade;

    renderer.render({ scene: mesh });
    if (!destroyed) raf = requestAnimationFrame(render);
  };

  // Sem listenTarget o comportamento e o original: o container escuta.
  // Com ele, o container pode ser uma camada inerte e outro elemento
  // (tipicamente window) alimenta a posicao.
  const listenTarget = config.listenTarget || container;
  const usaContainer = listenTarget === container;

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  listenTarget.addEventListener('pointermove', updatePointer);
  listenTarget.addEventListener('pointerenter', updatePointer);
  if (usaContainer) {
    // Só faz sentido "sair" quando o alvo e o container: window nunca
    // dispara pointerleave, e o idle cuida do resto.
    listenTarget.addEventListener('pointerleave', onPointerLeave);
  } else {
    listenTarget.addEventListener('pointerleave', onPointerLeave);
  }
  resize();
  raf = requestAnimationFrame(render);

  const setConfig = (next) => {
    Object.assign(config, next);
    if (next.blendMode) canvas.style.mixBlendMode = next.blendMode;
  };

  const destroy = () => {
    destroyed = true;
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    listenTarget.removeEventListener('pointermove', updatePointer);
    listenTarget.removeEventListener('pointerenter', updatePointer);
    listenTarget.removeEventListener('pointerleave', onPointerLeave);
    mesh.geometry.remove();
    program.remove();
    canvas.remove();
    container.classList.remove('glow-cursor');
  };

  /**
   * Conta os pixels com alfa acima de `limiar`. Existe para os testes
   * automatizados conseguirem provar que o shader desenhou algo — sem
   * `preserveDrawingBuffer` o buffer ja foi limpo e a leitura da 0.
   */
  const countLitPixels = (limiar = 8) => {
    const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(
      0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight,
      gl.RGBA, gl.UNSIGNED_BYTE, px,
    );
    let n = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > limiar) n++;
    return n;
  };

  /**
   * Soma dos canais de alfa (energia total do efeito). countLitPixels
   * satura — o halo fraco fica acima do limiar por muito tempo — entao o
   * decaimento do fade so aparece de verdade nesta medida.
   */
  const totalAlpha = () => {
    const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(
      0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight,
      gl.RGBA, gl.UNSIGNED_BYTE, px,
    );
    let soma = 0;
    for (let i = 3; i < px.length; i += 4) soma += px[i];
    return soma;
  };

  /**
   * Estado interno para diagnostico. Sem isto, "nao desenha" e
   * indistinguivel entre nao receber ponteiro, fade zerado, loop de
   * animacao morto ou contexto WebGL perdido.
   */
  const debug = () => ({
    initialized,
    fade,
    pointerInside,
    head: { x: Math.round(head.x), y: Math.round(head.y) },
    target: { x: Math.round(target.x), y: Math.round(target.y) },
    width,
    height,
    uPointCount: program.uniforms.uPointCount.value,
    uFade: program.uniforms.uFade.value,
    glError: gl.getError(),
    contextLost: gl.isContextLost ? gl.isContextLost() : null,
    usaContainer,
    listenTarget: usaContainer ? 'container' : 'externo',
  });

  return {
    setConfig,
    destroy,
    canvas,
    countLitPixels,
    totalAlpha,
    debug,
    get config() { return config; },
  };
}

export default createGlowCursor;
