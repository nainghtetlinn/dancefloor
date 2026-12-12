import assert from "node:assert/strict";
import test from "node:test";
import {
  createChromaKeyRenderer,
  DEFAULT_CHROMA_KEY_OPTIONS,
  fitStageDimensions,
} from "./chroma-key";

test("fitStageDimensions preserves natural aspect ratio across landscape, portrait, square, and 4:3 videos", () => {
  // Landscape 16:9 constrained by width
  const wideByWidth = fitStageDimensions({
    videoWidth: 1920,
    videoHeight: 1080,
    viewportWidth: 1200,
    viewportHeight: 800,
  });
  assert.deepEqual(wideByWidth, {
    width: 1200,
    height: 675,
    aspectRatio: 16 / 9,
  });

  // Landscape 16:9 constrained by height
  const wideByHeight = fitStageDimensions({
    videoWidth: 1920,
    videoHeight: 1080,
    viewportWidth: 1200,
    viewportHeight: 450,
  });
  assert.deepEqual(wideByHeight, {
    width: 800,
    height: 450,
    aspectRatio: 16 / 9,
  });

  // Portrait 9:16 constrained by height
  const portrait = fitStageDimensions({
    videoWidth: 1080,
    videoHeight: 1920,
    viewportWidth: 1200,
    viewportHeight: 800,
  });
  assert.deepEqual(portrait, {
    width: 450,
    height: 800,
    aspectRatio: 9 / 16,
  });

  // Square 1:1
  const square = fitStageDimensions({
    videoWidth: 1080,
    videoHeight: 1080,
    viewportWidth: 1000,
    viewportHeight: 700,
  });
  assert.deepEqual(square, {
    width: 700,
    height: 700,
    aspectRatio: 1,
  });

  // 4:3 classic
  const fourThree = fitStageDimensions({
    videoWidth: 640,
    videoHeight: 480,
    viewportWidth: 1000,
    viewportHeight: 1000,
  });
  assert.deepEqual(fourThree, {
    width: 1000,
    height: 750,
    aspectRatio: 4 / 3,
  });

  // Invalid / non-positive dimensions safely return zero bounds with 4:3 fallback aspect
  assert.deepEqual(
    fitStageDimensions({
      videoWidth: 0,
      videoHeight: 1080,
      viewportWidth: 800,
      viewportHeight: 600,
    }),
    { width: 0, height: 0, aspectRatio: 4 / 3 },
  );
  assert.deepEqual(
    fitStageDimensions({
      videoWidth: 1920,
      videoHeight: 1080,
      viewportWidth: 0,
      viewportHeight: 600,
    }),
    { width: 0, height: 0, aspectRatio: 16 / 9 },
  );
});

interface MockGlRecorder {
  uniform3fCalls: Array<{ name: string; values: [number, number, number] }>;
  uniform1fCalls: Array<{ name: string; value: number }>;
  uniform1iCalls: Array<{ name: string; value: number }>;
  drawArraysCalls: number;
  texImage2DCalls: number;
  texSubImage2DCalls: number;
  clearCalls: number;
  viewportCalls: Array<[number, number, number, number]>;
  deletedPrograms: number;
  deletedShaders: number;
  deletedBuffers: number;
  deletedTextures: number;
}

function createMockWebGLContext(
  overrides: {
    failShaderCompile?: "vertex" | "fragment";
    failProgramLink?: boolean;
  } = {},
) {
  const recorder: MockGlRecorder = {
    uniform3fCalls: [],
    uniform1fCalls: [],
    uniform1iCalls: [],
    drawArraysCalls: 0,
    texImage2DCalls: 0,
    texSubImage2DCalls: 0,
    clearCalls: 0,
    viewportCalls: [],
    deletedPrograms: 0,
    deletedShaders: 0,
    deletedBuffers: 0,
    deletedTextures: 0,
  };

  let shaderCounter = 0;
  const shaderTypes = new Map<object, number>();
  const uniformNames = new Map<object, string>();

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    CLAMP_TO_EDGE: 0x812f,
    LINEAR: 0x2601,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    COLOR_BUFFER_BIT: 0x4000,
    TRIANGLE_STRIP: 0x0005,

    createShader(type: number) {
      shaderCounter += 1;
      const shader = { id: shaderCounter };
      shaderTypes.set(shader, type);
      return shader;
    },
    shaderSource() {},
    compileShader() {},
    getShaderParameter(shader: object, pname: number) {
      if (pname !== this.COMPILE_STATUS) return true;
      const type = shaderTypes.get(shader);
      if (
        overrides.failShaderCompile === "vertex" &&
        type === this.VERTEX_SHADER
      ) {
        return false;
      }
      if (
        overrides.failShaderCompile === "fragment" &&
        type === this.FRAGMENT_SHADER
      ) {
        return false;
      }
      return true;
    },
    getShaderInfoLog() {
      return "Mock shader compile error";
    },
    deleteShader() {
      recorder.deletedShaders += 1;
    },
    createProgram() {
      return { id: "program" };
    },
    attachShader() {},
    linkProgram() {},
    getProgramParameter(_program: object, pname: number) {
      if (pname === this.LINK_STATUS && overrides.failProgramLink) {
        return false;
      }
      return true;
    },
    getProgramInfoLog() {
      return "Mock program link error";
    },
    deleteProgram() {
      recorder.deletedPrograms += 1;
    },
    useProgram() {},
    createBuffer() {
      return { id: "buffer" };
    },
    bindBuffer() {},
    bufferData() {},
    deleteBuffer() {
      recorder.deletedBuffers += 1;
    },
    getAttribLocation() {
      return 0;
    },
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    createTexture() {
      return { id: "texture" };
    },
    activeTexture() {},
    bindTexture() {},
    texParameteri() {},
    deleteTexture() {
      recorder.deletedTextures += 1;
    },
    getUniformLocation(_program: object, name: string) {
      const loc = { name };
      uniformNames.set(loc, name);
      return loc;
    },
    uniform3f(loc: object, x: number, y: number, z: number) {
      recorder.uniform3fCalls.push({
        name: uniformNames.get(loc) ?? "",
        values: [x, y, z],
      });
    },
    uniform1f(loc: object, v: number) {
      recorder.uniform1fCalls.push({
        name: uniformNames.get(loc) ?? "",
        value: v,
      });
    },
    uniform1i(loc: object, v: number) {
      recorder.uniform1iCalls.push({
        name: uniformNames.get(loc) ?? "",
        value: v,
      });
    },
    viewport(x: number, y: number, w: number, h: number) {
      recorder.viewportCalls.push([x, y, w, h]);
    },
    clearColor() {},
    clear() {
      recorder.clearCalls += 1;
    },
    texImage2D() {
      recorder.texImage2DCalls += 1;
    },
    texSubImage2D() {
      recorder.texSubImage2DCalls += 1;
    },
    drawArrays() {
      recorder.drawArraysCalls += 1;
    },
  };

  return { gl, recorder };
}

function createMockCanvas(gl: unknown) {
  return {
    width: 0,
    height: 0,
    getContext() {
      return gl;
    },
  } as unknown as HTMLCanvasElement;
}

test("createChromaKeyRenderer reports error when WebGL context is unavailable", () => {
  const result = createChromaKeyRenderer(createMockCanvas(null));
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /WebGL/i);
  }
});

test("createChromaKeyRenderer cleans up and reports error on shader compile or program link failure", () => {
  const fragFail = createMockWebGLContext({ failShaderCompile: "fragment" });
  const fragResult = createChromaKeyRenderer(createMockCanvas(fragFail.gl));
  assert.equal(fragResult.ok, false);
  if (!fragResult.ok) {
    assert.match(fragResult.error, /Mock shader compile error/);
  }
  assert.ok(fragFail.recorder.deletedShaders >= 1);

  const linkFail = createMockWebGLContext({ failProgramLink: true });
  const linkResult = createChromaKeyRenderer(createMockCanvas(linkFail.gl));
  assert.equal(linkResult.ok, false);
  if (!linkResult.ok) {
    assert.match(linkResult.error, /Mock program link error/);
  }
  assert.equal(linkFail.recorder.deletedPrograms, 1);
  assert.equal(linkFail.recorder.deletedShaders, 2);
});

test("createChromaKeyRenderer uploads fixed global defaults, renders frames, resizes, and disposes", () => {
  const { gl, recorder } = createMockWebGLContext();
  const canvas = createMockCanvas(gl);
  const result = createChromaKeyRenderer(canvas);

  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.deepEqual(result.renderer.options, DEFAULT_CHROMA_KEY_OPTIONS);
  assert.deepEqual(recorder.uniform3fCalls, [
    {
      name: "uKeyColor",
      values: [...DEFAULT_CHROMA_KEY_OPTIONS.keyColor],
    },
  ]);
  assert.deepEqual(recorder.uniform1fCalls, [
    { name: "uSimilarity", value: DEFAULT_CHROMA_KEY_OPTIONS.similarity },
    { name: "uSmoothness", value: DEFAULT_CHROMA_KEY_OPTIONS.smoothness },
    { name: "uSpill", value: DEFAULT_CHROMA_KEY_OPTIONS.spill },
  ]);
  assert.deepEqual(recorder.uniform1iCalls, [{ name: "uTexture", value: 0 }]);

  result.renderer.resize(1280, 720);
  assert.equal(canvas.width, 1280);
  assert.equal(canvas.height, 720);
  assert.deepEqual(recorder.viewportCalls, [[0, 0, 1280, 720]]);

  result.renderer.renderFrame({} as TexImageSource);
  assert.equal(recorder.texImage2DCalls, 1);
  assert.equal(recorder.drawArraysCalls, 1);

  result.renderer.clear();
  assert.equal(recorder.clearCalls, 2);

  result.renderer.dispose();
  assert.equal(recorder.deletedTextures, 1);
  assert.equal(recorder.deletedBuffers, 1);
  assert.equal(recorder.deletedPrograms, 1);
});

test("createChromaKeyRenderer uses texSubImage2D for subsequent frames with matching dimensions", () => {
  const { gl, recorder } = createMockWebGLContext();
  const result = createChromaKeyRenderer(createMockCanvas(gl));
  assert.equal(result.ok, true);
  if (!result.ok) return;

  const frameA = { videoWidth: 1280, videoHeight: 720 } as TexImageSource;
  const frameB = { videoWidth: 1920, videoHeight: 1080 } as TexImageSource;

  result.renderer.renderFrame(frameA);
  result.renderer.renderFrame(frameA);
  result.renderer.renderFrame(frameA);
  assert.equal(recorder.texImage2DCalls, 1);
  assert.equal(recorder.texSubImage2DCalls, 2);

  result.renderer.renderFrame(frameB);
  result.renderer.renderFrame(frameB);
  assert.equal(recorder.texImage2DCalls, 2);
  assert.equal(recorder.texSubImage2DCalls, 3);
});
