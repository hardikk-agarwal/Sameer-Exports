// BiRefNet-lite product segmentation shared by masks.mjs and cutout.mjs: RGB pixels in, a 0–255 product mask out.
import ort from 'onnxruntime-node';
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../', import.meta.url));
const MODEL = fileURLToPath(new URL('./birefnet_lite.onnx', import.meta.url));
if (!existsSync(MODEL)) throw new Error('Model missing: run "npm run model" in tools/cutouts first.');

const S = 1024, mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
const session = await ort.InferenceSession.create(MODEL, { executionProviders: ['cpu'], graphOptimizationLevel: 'all' });

export async function segment(rgb, W, H) {
  // sharp resizes before it extends whatever the call order, so scale and pad in two passes with known offsets.
  const sc = S / Math.max(W, H), w2 = Math.round(W * sc), h2 = Math.round(H * sc);
  const l = Math.floor((S - w2) / 2), tp = Math.floor((S - h2) / 2);
  const small = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } }).resize(w2, h2, { fit: 'fill', kernel: 'cubic' }).raw().toBuffer();
  const sq = await sharp(small, { raw: { width: w2, height: h2, channels: 3 } }).extend({ left: l, right: S - w2 - l, top: tp, bottom: S - h2 - tp, background: '#ffffff' }).raw().toBuffer();
  const x = new Float32Array(3 * S * S);
  for (let i = 0; i < S * S; i++) for (let c = 0; c < 3; c++) x[c * S * S + i] = (sq[i * 3 + c] / 255 - mean[c]) / std[c];
  const logits = (await session.run({ input_image: new ort.Tensor('float32', x, [1, 3, S, S]) })).output_image.data;
  const m8 = Buffer.alloc(S * S);
  for (let i = 0; i < S * S; i++) m8[i] = Math.round(255 / (1 + Math.exp(-logits[i])));
  return sharp(m8, { raw: { width: S, height: S, channels: 1 } }).extract({ left: l, top: tp, width: w2, height: h2 }).resize(W, H, { fit: 'fill', kernel: 'cubic' }).extractChannel(0).raw().toBuffer();
}
