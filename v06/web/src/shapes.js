// Node shapes by kind (ui-model 4): problem diamond, Idea circle, artifact square, plan node triangle, slice cross, judgment
// star, attempt dot. `addShape` draws into a canvas Path2D; `shapeSvg` draws the same geometry for the legend.
const TAU = Math.PI * 2;

export function addShape(p, kind, x, y, r) {
  switch (kind) {
    case 'problem':
      p.moveTo(x, y - r * 1.3); p.lineTo(x + r * 1.15, y); p.lineTo(x, y + r * 1.3); p.lineTo(x - r * 1.15, y); p.closePath(); break;
    case 'artifact': p.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8); break;
    case 'node':
      p.moveTo(x, y - r * 1.15); p.lineTo(x + r * 1.1, y + r * 0.85); p.lineTo(x - r * 1.1, y + r * 0.85); p.closePath(); break;
    case 'slice': {
      const a = r * 0.42, b = r * 1.2;
      p.moveTo(x - a, y - b); p.lineTo(x + a, y - b); p.lineTo(x + a, y - a); p.lineTo(x + b, y - a); p.lineTo(x + b, y + a); p.lineTo(x + a, y + a);
      p.lineTo(x + a, y + b); p.lineTo(x - a, y + b); p.lineTo(x - a, y + a); p.lineTo(x - b, y + a); p.lineTo(x - b, y - a); p.lineTo(x - a, y - a); p.closePath(); break;
    }
    case 'judgment':
      for (let k = 0; k < 10; k++) {
        const rr = k % 2 ? r * 0.5 : r * 1.3, a = (k * Math.PI) / 5 - Math.PI / 2;
        k ? p.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)) : p.moveTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
      }
      p.closePath(); break;
    case 'attempt': p.moveTo(x + r * 0.55, y); p.arc(x, y, r * 0.55, 0, TAU); break;
    default: p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); // idea
  }
}


/** A Path2D look-alike that records an SVG path, so the legend matches the canvas exactly. */
class SvgPath {
  d = '';
  moveTo(x, y) { this.d += `M${x.toFixed(2)} ${y.toFixed(2)}`; }
  lineTo(x, y) { this.d += `L${x.toFixed(2)} ${y.toFixed(2)}`; }
  closePath() { this.d += 'Z'; }
  rect(x, y, w, h) { this.d += `M${x} ${y}h${w}v${h}h${-w}Z`; }
  arc(cx, cy, r) { this.d += `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`; }
}
export function shapeSvg(kind, color = 'currentColor', size = 12) {
  const p = new SvgPath();
  addShape(p, kind, 0, 0, size * 0.36);
  return `<svg class="shp" width="${size}" height="${size}" viewBox="${-size / 2} ${-size / 2} ${size} ${size}" aria-hidden="true"><path d="${p.d}" fill="${color}"/></svg>`;
}
