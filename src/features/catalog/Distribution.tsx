// A wireframe of a Gaussian density, projected onto an isometric grid.
const steps = Array.from({ length: 33 }, (_, i) => (i - 16) / 16);
function project(x: number, y: number) {
  const height = 188 * Math.exp(-4.5 * (x * x + y * y));
  return `${220 + 104 * (x - y)},${(235 + 49 * (x + y) - height).toFixed(1)}`;
}

const grid = steps.flatMap((x) => [
  steps.map((y) => project(x, y)).join(" "),
  steps.map((y) => project(y, x)).join(" "),
]);

export function Distribution() {
  return (
    <svg className="distribution" viewBox="0 0 440 360" aria-hidden="true">
      <defs>
        <linearGradient id="density" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".24" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="currentColor" strokeDasharray="3 5" opacity=".5">
        <path d="M220 16V235 M12 235H428" />
        <ellipse cx="220" cy="235" rx="145" ry="68" />
      </g>
      <g fill="none" stroke="url(#density)" strokeWidth=".9">
        {grid.map((points) => <polyline key={points} points={points} />)}
      </g>
      <circle cx="220" cy="47" r="4" fill="currentColor" />
    </svg>
  );
}
