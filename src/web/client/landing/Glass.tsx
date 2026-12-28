// Makes its parent look like thick glass: the edges bend what is behind them.
// Only Chromium browsers can bend a backdrop. The others keep the plain blur from style.css.
import { useEffect, useRef, useState } from "react";

const EDGE = 18; // How far the bent edge reaches inwards, in pixels.
const BEND = 48; // The filter moves a pixel by at most half of this.

interface Lens {
  width: number;
  height: number;
  map: string;
}

export function Glass() {
  const svg = useRef<SVGSVGElement>(null);
  const [lens, setLens] = useState<Lens>();

  useEffect(() => {
    const pane = svg.current?.parentElement;
    if (!pane || !("userAgentData" in navigator)) return;
    const observer = new ResizeObserver(() => {
      const width = pane.offsetWidth;
      const height = pane.offsetHeight;
      const map = drawMap(width, height, parseFloat(getComputedStyle(pane).borderTopLeftRadius));
      if (map) setLens({ width, height, map });
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);

  return (
    <svg ref={svg} className={lens ? "lens ready" : "lens"} width="0" height="0" aria-hidden="true">
      {lens && (
        <filter
          id="glass"
          filterUnits="userSpaceOnUse"
          x="0"
          y="0"
          width={lens.width}
          height={lens.height}
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur in="SourceGraphic" stdDeviation="2.5" result="soft" />
          <feImage href={lens.map} x="0" y="0" width={lens.width} height={lens.height} result="map" />
          <feDisplacementMap in="soft" in2="map" scale={BEND} xChannelSelector="R" yChannelSelector="G" />
        </filter>
      )}
    </svg>
  );
}

/** A picture whose red and green say how far each pixel moves sideways and up or down. */
function drawMap(width: number, height: number, radius: number): string | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context || !width || !height) return undefined;

  const image = context.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // The distance to the rounded edge, and the direction that points out of the glass.
      const fromX = x + 0.5 - width / 2;
      const fromY = y + 0.5 - height / 2;
      const cornerX = Math.abs(fromX) - (width / 2 - radius);
      const cornerY = Math.abs(fromY) - (height / 2 - radius);
      const isCorner = cornerX > 0 && cornerY > 0;
      const length = Math.hypot(cornerX, cornerY);
      const depth = radius - (isCorner ? length : Math.max(cornerX, cornerY));
      const outX = isCorner ? cornerX / length : cornerX > cornerY ? 1 : 0;
      const outY = isCorner ? cornerY / length : cornerX > cornerY ? 0 : 1;

      // Strongest at the rim, nothing once past the edge. It looks inwards, as a lens does.
      const bend = Math.min(1, Math.max(0, 1 - depth / EDGE)) ** 2;
      const at = (y * width + x) * 4;
      image.data[at] = 128 - 127 * bend * outX * Math.sign(fromX);
      image.data[at + 1] = 128 - 127 * bend * outY * Math.sign(fromY);
      image.data[at + 2] = 128;
      image.data[at + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}
