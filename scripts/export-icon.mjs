import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const inputPath = 'src/assets/one-move-icon.svg';
const outputPath = 'src/assets/one-move-icon-128.png';

const svg = fs.readFileSync(inputPath, 'utf8');
const resvg = new Resvg(svg, {
  fitTo: {
    mode: 'width',
    value: 128
  }
});

const pngData = resvg.render();
const pngBuffer = pngData.asPng();

fs.writeFileSync(outputPath, pngBuffer);
