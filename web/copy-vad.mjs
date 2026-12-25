// Copy the speech detection files into public/vad, so the page serves them itself
// and does not depend on another website. This runs before "dev" and "build".
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public/vad", { recursive: true });
for (const file of ["silero_vad_v5.onnx", "vad.worklet.bundle.min.js"]) {
  copyFileSync(`node_modules/@ricky0123/vad-web/dist/${file}`, `public/vad/${file}`);
}
