import { impRows, toRuns } from './sprites.js';
import './PixelImp.css';

// Draws rows of pixels as SVG shapes. Place it inside an <svg>.
export function Pixels({ rows }) {
  return toRuns(rows).map(({ x, y, width, code }) => (
    <rect key={`${x}-${y}`} className={`px-${code}`} x={x} y={y} width={width} height="1" />
  ));
}

export default function PixelImp({ imp }) {
  return <g className={`imp imp--${imp.color}`}><Pixels rows={impRows(imp)} /></g>;
}
