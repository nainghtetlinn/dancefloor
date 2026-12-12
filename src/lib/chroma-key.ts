export interface ChromaKeyOptions {
  /** Normalized RGB key color `[r, g, b]` in `0..1`. */
  keyColor: readonly [number, number, number];
  /** Chroma distance threshold in `0..1` below which pixels become transparent. */
  similarity: number;
  /** Feathering range in `0..1` above `similarity` for anti-aliased edges. */
  smoothness: number;
  /** Green-spill desaturation factor in `0..1` for semi-transparent edge pixels. */
  spill: number;
}

export const DEFAULT_CHROMA_KEY_OPTIONS: ChromaKeyOptions = {
  keyColor: [0, 1, 0],
  similarity: 0.36,
  smoothness: 0.08,
  spill: 0.75,
};

export interface StageDimensionsInput {
  videoWidth: number;
  videoHeight: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface StageDimensions {
  width: number;
  height: number;
  aspectRatio: number;
}

const FALLBACK_ASPECT_RATIO = 4 / 3;

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/**
 * Fits a video's natural dimensions inside `(viewportWidth, viewportHeight)`
 * without cropping or stretching, preserving its natural aspect ratio.
 */
export function fitStageDimensions({
  videoWidth,
  videoHeight,
  viewportWidth,
  viewportHeight,
}: StageDimensionsInput): StageDimensions {
  const hasVideoBounds =
    isPositiveFinite(videoWidth) && isPositiveFinite(videoHeight);
  const aspectRatio = hasVideoBounds
    ? videoWidth / videoHeight
    : FALLBACK_ASPECT_RATIO;

  if (
    !hasVideoBounds ||
    !isPositiveFinite(viewportWidth) ||
    !isPositiveFinite(viewportHeight)
  ) {
    return {
      width: 0,
      height: 0,
      aspectRatio,
    };
  }

  const scale = Math.min(
    viewportWidth / videoWidth,
    viewportHeight / videoHeight,
  );
  return {
    width: videoWidth * scale,
    height: videoHeight * scale,
    aspectRatio,
  };
}

export interface ChromaKeyRenderer {
  renderFrame: (source: TexImageSource) => void;
  clear: () => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
  readonly options: ChromaKeyOptions;
}

export type ChromaKeyInitResult =
  | { ok: true; renderer: ChromaKeyRenderer }
  | { ok: false; error: string };

const VERTEX_SHADER_SOURCE = `
attribute vec2 aPosition;
attribute vec2 aTexCoord;
uniform vec3 uKeyColor;
varying vec2 vTexCoord;
varying vec2 vKeyChroma;

vec2 rgbToCbCr(vec3 rgb) {
  float cb = -0.168736 * rgb.r - 0.331264 * rgb.g + 0.500000 * rgb.b;
  float cr =  0.500000 * rgb.r - 0.418688 * rgb.g - 0.081312 * rgb.b;
  return vec2(cb, cr);
}

void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
  vTexCoord = vec2(aTexCoord.x, 1.0 - aTexCoord.y);
  vKeyChroma = rgbToCbCr(uKeyColor);
}
`;

const FRAGMENT_SHADER_SOURCE = `
precision mediump float;

uniform sampler2D uTexture;
uniform float uSimilarity;
uniform float uSmoothness;
uniform float uSpill;

varying vec2 vTexCoord;
varying vec2 vKeyChroma;

vec2 rgbToCbCr(vec3 rgb) {
  float cb = -0.168736 * rgb.r - 0.331264 * rgb.g + 0.500000 * rgb.b;
  float cr =  0.500000 * rgb.r - 0.418688 * rgb.g - 0.081312 * rgb.b;
  return vec2(cb, cr);
}

void main() {
  vec4 texel = texture2D(uTexture, vTexCoord);
  vec2 chroma = rgbToCbCr(texel.rgb);

  float dist = distance(chroma, vKeyChroma);
  float edgeEnd = uSimilarity + max(0.001, uSmoothness);
  float alpha = smoothstep(uSimilarity, edgeEnd, dist);

  float spillMask = smoothstep(uSimilarity, edgeEnd + 0.12, dist);
  float maxRB = max(texel.r, texel.b);
  float suppressedGreen = mix(texel.g, min(texel.g, maxRB), uSpill * (1.0 - spillMask));
  vec3 color = vec3(texel.r, suppressedGreen, texel.b);

  gl_FragColor = vec4(color, texel.a * alpha);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): { ok: true; shader: WebGLShader } | { ok: false; error: string } {
  const shader = gl.createShader(type);
  if (!shader) {
    return { ok: false, error: "Failed to allocate WebGL shader." };
  }

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || "Shader compilation failed.";
    gl.deleteShader(shader);
    return { ok: false, error: info };
  }

  return { ok: true, shader };
}

/**
 * Initializes a self-contained WebGL chroma-key renderer on `canvas` with
 * fixed global green-screen defaults, returning a clean error result if WebGL
 * context creation or shader compilation fails.
 */
export function createChromaKeyRenderer(
  canvas: HTMLCanvasElement,
): ChromaKeyInitResult {
  const options = DEFAULT_CHROMA_KEY_OPTIONS;

  const contextAttributes: WebGLContextAttributes = {
    alpha: true,
    premultipliedAlpha: false,
    antialias: false,
    depth: false,
    stencil: false,
  };

  const gl = (canvas.getContext("webgl2", contextAttributes) ??
    canvas.getContext(
      "webgl",
      contextAttributes,
    )) as WebGLRenderingContext | null;
  if (!gl) {
    return { ok: false, error: "WebGL is unavailable in this browser." };
  }

  const cleanupResources = ({
    vertexShader,
    fragmentShader,
    program,
    vertexBuffer,
    texture,
  }: {
    vertexShader?: WebGLShader | null;
    fragmentShader?: WebGLShader | null;
    program?: WebGLProgram | null;
    vertexBuffer?: WebGLBuffer | null;
    texture?: WebGLTexture | null;
  }) => {
    if (vertexBuffer) gl.deleteBuffer(vertexBuffer);
    if (texture) gl.deleteTexture(texture);
    if (program) gl.deleteProgram(program);
    if (vertexShader) gl.deleteShader(vertexShader);
    if (fragmentShader) gl.deleteShader(fragmentShader);
  };

  const vertexResult = compileShader(
    gl,
    gl.VERTEX_SHADER,
    VERTEX_SHADER_SOURCE,
  );
  if (!vertexResult.ok) {
    return { ok: false, error: vertexResult.error };
  }

  const fragmentResult = compileShader(
    gl,
    gl.FRAGMENT_SHADER,
    FRAGMENT_SHADER_SOURCE,
  );
  if (!fragmentResult.ok) {
    cleanupResources({ vertexShader: vertexResult.shader });
    return { ok: false, error: fragmentResult.error };
  }

  const program = gl.createProgram();
  if (!program) {
    cleanupResources({
      vertexShader: vertexResult.shader,
      fragmentShader: fragmentResult.shader,
    });
    return { ok: false, error: "Failed to create WebGL program." };
  }

  gl.attachShader(program, vertexResult.shader);
  gl.attachShader(program, fragmentResult.shader);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || "Program link failed.";
    cleanupResources({
      vertexShader: vertexResult.shader,
      fragmentShader: fragmentResult.shader,
      program,
    });
    return { ok: false, error: info };
  }

  const vertexBuffer = gl.createBuffer();
  const texture = gl.createTexture();
  if (!vertexBuffer || !texture) {
    cleanupResources({
      vertexShader: vertexResult.shader,
      fragmentShader: fragmentResult.shader,
      program,
      vertexBuffer,
      texture,
    });
    return { ok: false, error: "Failed to allocate WebGL buffers." };
  }

  // biome-ignore lint/correctness/useHookAtTopLevel: WebGLRenderingContext.useProgram is a WebGL API, not a React hook
  gl.useProgram(program);

  // Interleaved quad: [x, y, u, v]
  const quadVertices = new Float32Array([
    -1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, 1, 1, 1, 1,
  ]);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, quadVertices, gl.STATIC_DRAW);

  const stride = 4 * Float32Array.BYTES_PER_ELEMENT;
  const posLocation = gl.getAttribLocation(program, "aPosition");
  if (posLocation >= 0) {
    gl.enableVertexAttribArray(posLocation);
    gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, stride, 0);
  }

  const texCoordLocation = gl.getAttribLocation(program, "aTexCoord");
  if (texCoordLocation >= 0) {
    gl.enableVertexAttribArray(texCoordLocation);
    gl.vertexAttribPointer(
      texCoordLocation,
      2,
      gl.FLOAT,
      false,
      stride,
      2 * Float32Array.BYTES_PER_ELEMENT,
    );
  }

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const keyColorLoc = gl.getUniformLocation(program, "uKeyColor");
  const similarityLoc = gl.getUniformLocation(program, "uSimilarity");
  const smoothnessLoc = gl.getUniformLocation(program, "uSmoothness");
  const spillLoc = gl.getUniformLocation(program, "uSpill");
  const textureLoc = gl.getUniformLocation(program, "uTexture");

  if (keyColorLoc) {
    gl.uniform3f(
      keyColorLoc,
      options.keyColor[0],
      options.keyColor[1],
      options.keyColor[2],
    );
  }
  if (similarityLoc) gl.uniform1f(similarityLoc, options.similarity);
  if (smoothnessLoc) gl.uniform1f(smoothnessLoc, options.smoothness);
  if (spillLoc) gl.uniform1f(spillLoc, options.spill);
  if (textureLoc) gl.uniform1i(textureLoc, 0);

  let disposed = false;
  let uploadedWidth = 0;
  let uploadedHeight = 0;

  const resolveSourceDimensions = (
    source: TexImageSource,
  ): { width: number; height: number } => {
    const candidate = source as {
      videoWidth?: number;
      videoHeight?: number;
      naturalWidth?: number;
      naturalHeight?: number;
      width?: number;
      height?: number;
    };
    const width =
      candidate.videoWidth ?? candidate.naturalWidth ?? candidate.width ?? 0;
    const height =
      candidate.videoHeight ?? candidate.naturalHeight ?? candidate.height ?? 0;
    return {
      width: Number.isFinite(width) && width > 0 ? width : 0,
      height: Number.isFinite(height) && height > 0 ? height : 0,
    };
  };

  const clear = () => {
    if (disposed) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };

  const resize = (width: number, height: number) => {
    if (disposed) return;
    const safeW = Math.max(0, Math.round(width));
    const safeH = Math.max(0, Math.round(height));
    if (safeW === 0 || safeH === 0) return;
    if (canvas.width !== safeW) canvas.width = safeW;
    if (canvas.height !== safeH) canvas.height = safeH;
    gl.viewport(0, 0, safeW, safeH);
  };

  const renderFrame = (source: TexImageSource) => {
    if (disposed) return;
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGLRenderingContext.useProgram is a WebGL API, not a React hook
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);

    const { width: srcWidth, height: srcHeight } =
      resolveSourceDimensions(source);
    if (
      srcWidth > 0 &&
      srcHeight > 0 &&
      srcWidth === uploadedWidth &&
      srcHeight === uploadedHeight &&
      typeof gl.texSubImage2D === "function"
    ) {
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source,
      );
    } else {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source,
      );
      uploadedWidth = srcWidth;
      uploadedHeight = srcHeight;
    }

    clear();
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    uploadedWidth = 0;
    uploadedHeight = 0;
    gl.deleteTexture(texture);
    gl.deleteBuffer(vertexBuffer);
    gl.deleteProgram(program);
    gl.deleteShader(vertexResult.shader);
    gl.deleteShader(fragmentResult.shader);
  };

  return {
    ok: true,
    renderer: {
      renderFrame,
      clear,
      resize,
      dispose,
      options,
    },
  };
}
