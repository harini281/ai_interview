import { type RefObject, useEffect, useRef } from "react";
import type { Landmarks, Mood } from "./people";

// A small program for the graphics card. For every pixel on the screen it decides which pixel
// of the photo to show. Moving that choice a little bends the photo, so the face can move.
const VERTEX = `
attribute vec2 corner;
varying vec2 place;
void main() {
  place = vec2(corner.x * 0.5 + 0.5, 0.5 - corner.y * 0.5);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const FRAGMENT = `
precision highp float;
varying vec2 place;
uniform sampler2D photo;
uniform vec2 size;
uniform vec4 mouth;    // x, corner y, middle y, half width
uniform float chinY;
uniform vec4 eyeA;     // x, half width, corner y, top
uniform vec4 eyeB;
uniform vec2 eyeBottom;
uniform vec4 head;     // x, y, half width, half height
uniform float browY;
uniform float open;    // 0 to 1
uniform float blink;   // 0 to 1
uniform float brow;    // pixels
uniform vec2 shift;    // pixels
uniform float tilt;    // radians
uniform float breath;  // pixels

float closeLid(vec2 p, vec4 eye, float bottom) {
  float u = (p.x - eye.x) / eye.y;
  if (abs(u) >= 1.0 || blink <= 0.0) return p.y;
  float k = 1.0 - u * u;
  float lid = eye.z - (eye.z - eye.w) * k;
  float low = eye.z + (bottom - eye.z) * k;
  float edge = mix(lid, low, blink);
  float skin = lid - 14.0;
  float lash = 5.0;
  if (p.y <= skin || p.y >= edge) return p.y;
  if (p.y > edge - lash) return lid - (edge - p.y);
  return skin + (p.y - skin) * (lid - lash - skin) / (edge - lash - skin);
}

void main() {
  vec2 p = place * size;

  // The head turns and moves. The effect fades out around it, so the room stays still.
  float far = length((p - head.xy) / head.zw);
  float weight = 1.0 - smoothstep(0.7, 1.35, far);
  vec2 neck = vec2(head.x, chinY + 40.0);
  vec2 arm = p - neck;
  p += vec2(arm.y, -arm.x) * tilt * weight - shift * weight;
  p.y += breath * smoothstep(chinY, chinY + 160.0, p.y);

  float u = (p.x - mouth.x) / mouth.w;
  float bow = max(0.0, 1.0 - u * u);
  float line = mouth.y + (mouth.z - mouth.y) * bow;
  float gap = open * 27.0 * pow(bow, 0.8);
  float upper = line - gap * 0.12;
  float lower = line + gap * 0.88;

  vec2 from = p;
  if (p.y >= lower) {
    float fade = 1.0 - smoothstep(0.0, 1.0, (p.y - lower) / (chinY + 70.0 - mouth.z));
    float side = exp(-pow((p.x - mouth.x) / 120.0, 2.0));
    from.y -= gap * 0.88 * fade + open * 7.0 * side * fade * (1.0 - fade) * 2.0;
  } else if (p.y <= upper) {
    from.y += gap * 0.12 * (1.0 - smoothstep(0.0, 40.0, upper - p.y));
  }
  from.y += brow * exp(-pow((p.y - browY) / 26.0, 2.0)) * weight;
  from.y = closeLid(from, eyeA, eyeBottom.x);
  from.y = closeLid(from, eyeB, eyeBottom.y);
  vec3 color = texture2D(photo, from / size).rgb;

  // The inside of the mouth: dark, with the upper teeth and a little tongue.
  float inside = smoothstep(upper - 0.6, upper + 1.2, p.y) * (1.0 - smoothstep(lower - 1.6, lower + 0.4, p.y));
  inside *= smoothstep(1.0, 4.0, gap);
  if (inside > 0.0) {
    float depth = (p.y - upper) / max(lower - upper, 0.001);
    vec3 dark = mix(vec3(0.16, 0.05, 0.05), vec3(0.42, 0.17, 0.17), smoothstep(0.55, 1.0, depth) * bow);
    float teethEnd = upper + min(10.0, gap * 0.5) * (0.65 + 0.35 * bow);
    float teeth = (1.0 - smoothstep(teethEnd - 1.6, teethEnd + 0.6, p.y)) * smoothstep(0.12, 0.5, bow);
    float between = smoothstep(0.0, 0.16, abs(fract((p.x - mouth.x) / 11.5) - 0.5) * 2.0);
    vec3 white = vec3(0.72, 0.67, 0.62) * (0.62 + 0.38 * bow) * mix(0.90, 1.0, between);
    white *= 0.62 + 0.38 * smoothstep(0.0, 5.0, p.y - upper); // the lip makes a shadow
    color = mix(color, mix(dark, white, teeth), inside);
  }
  gl_FragColor = vec4(color, 1.0);
}`;

function makeProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

type Props = {
  src: string;
  landmarks: Landmarks;
  name: string;
  mood: Mood;
  lips: RefObject<number | null>;
};

/** A photo that talks, blinks and nods. Without a graphics card, the photo simply stays still. */
export default function PhotoFace({ src, landmarks, name, mood, lips }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const moodNow = useRef(mood);
  moodNow.current = mood;

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = canvas.current!;
    const gl = target.getContext("webgl", { alpha: true });
    const program = gl && makeProgram(gl);
    if (!gl || !program) return;

    const [width, height] = landmarks.size;
    const { mouth, eyes, head } = landmarks;
    const at = (key: string) => gl.getUniformLocation(program, key);
    let frame = 0;
    let stopped = false;

    const picture = new Image();
    picture.onload = () => {
      if (stopped) return;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const corner = gl.getAttribLocation(program, "corner");
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

      const [a, b] = eyes;
      gl.uniform2f(at("size"), width, height);
      gl.uniform4f(at("mouth"), mouth.x, mouth.cornerY, mouth.middleY, mouth.halfWidth);
      gl.uniform1f(at("chinY"), mouth.chinY);
      gl.uniform4f(at("eyeA"), a.x, a.halfWidth, a.cornerY, a.top);
      gl.uniform4f(at("eyeB"), b.x, b.halfWidth, b.cornerY, b.top);
      gl.uniform2f(at("eyeBottom"), a.bottom, b.bottom);
      gl.uniform4f(at("head"), head.x, head.y, head.halfWidth, head.halfHeight);
      gl.uniform1f(at("browY"), landmarks.browY);
      const moving = {
        open: at("open"), blink: at("blink"), brow: at("brow"),
        shift: at("shift"), tilt: at("tilt"), breath: at("breath"),
      };

      let open = 0;
      let lively = 0; // grows slowly while speaking, so the head does not jump
      let nextBlink = 1.5;
      let nextNod = 3;
      function draw(ms: number) {
        const t = ms / 1000;
        const speaking = moodNow.current === "speaking";
        const level = lips.current;
        // The browser's voice gives no loudness, so make a likely mouth movement instead.
        const guess = Math.abs(Math.sin(t * 8.3) * Math.sin(t * 3.1 + 1)) * 0.8;
        const wanted = speaking ? (level ?? guess) : 0;
        open += (Math.pow(wanted, 0.8) - open) * 0.45;
        lively += ((speaking ? 1 : 0.35) - lively) * 0.04;

        if (t > nextBlink + 0.24) nextBlink = t + 2 + Math.random() * 4;
        const blinkTime = (t - nextBlink) / 0.24;
        const blink = blinkTime > 0 && blinkTime < 1 ? Math.min(1, Math.sin(blinkTime * Math.PI) * 1.25) : 0;

        if (moodNow.current !== "listening") nextNod = t + 2.5;
        else if (t > nextNod + 1.1) nextNod = t + 3 + Math.random() * 4;
        const nodTime = (t - nextNod) / 1.1;
        const nod = nodTime > 0 && nodTime < 1 ? Math.sin(nodTime * Math.PI * 2) ** 2 * 7 : 0;
        const away = moodNow.current === "thinking" ? 1 : 0;

        gl!.uniform1f(moving.open, open);
        gl!.uniform1f(moving.blink, blink);
        gl!.uniform1f(moving.brow, lively * (1.5 + 2 * Math.sin(t * 1.3)) * open + away * 2);
        gl!.uniform2f(
          moving.shift,
          (Math.sin(t * 0.7) * 4 + Math.sin(t * 1.9) * 2) * lively,
          (Math.sin(t * 1.1) * 2.5 + open * 2) * lively + nod,
        );
        gl!.uniform1f(moving.tilt, (Math.sin(t * 0.53) * 0.014 + Math.sin(t * 1.4) * 0.006) * lively + away * 0.012);
        gl!.uniform1f(moving.breath, Math.sin(t * 1.5) * 1.6);
        gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
        target.style.opacity = "1";
        frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
    };
    picture.src = src;

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [src]);

  return (
    <div className="face">
      <img src={src} alt={`${name}, your AI interviewer`} />
      <canvas key={src} ref={canvas} width={landmarks.size[0]} height={landmarks.size[1]} aria-hidden="true" />
    </div>
  );
}
