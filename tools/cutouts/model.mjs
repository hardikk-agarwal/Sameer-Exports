// Downloads the BiRefNet-lite segmentation model (MIT, onnx-community/BiRefNet_lite-ONNX, 224 MB) next to this script.
import { createWriteStream, existsSync, statSync, renameSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const URL_ = 'https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/main/onnx/model.onnx';
const SIZE = 224005088;
const file = fileURLToPath(new URL('./birefnet_lite.onnx', import.meta.url));

if (existsSync(file) && statSync(file).size === SIZE) {
  console.log('model already here:', file);
} else {
  const res = await fetch(URL_);
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(`${file}.part`));
  if (statSync(`${file}.part`).size !== SIZE) throw new Error('download incomplete, run it again');
  renameSync(`${file}.part`, file);
  console.log('model saved:', file);
}
