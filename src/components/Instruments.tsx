import { ArrowDownToLine, BatteryMedium, Navigation, Gauge, Radio, Satellite } from 'lucide-react';
import type { Sample, Telemetry } from '../lib/types';
export const val = (n: number | null | undefined, d = 1) =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : n.toFixed(d);
export function Sparkline({
  values,
  color = '#b8ec78',
  height = 42,
}: {
  values: (number | null)[];
  color?: string;
  height?: number;
}) {
  const data = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (data.length < 2)
    return (
      <div className="chart-empty" style={{ height }}>
        Waiting for samples
      </div>
    );
  const min = Math.min(...data),
    max = Math.max(...data);
  const points = data
    .map(
      (v, i) =>
        `${(i / (data.length - 1)) * 280},${height - 5 - ((v - min) / (max - min || 1)) * (height - 10)}`,
    )
    .join(' ');
  return (
    <svg
      className="sparkline"
      viewBox={`0 0 280 ${height}`}
      preserveAspectRatio="none"
      aria-label="Telemetry trend"
    >
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="1.7"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
export function Metrics({ t, history }: { t: Telemetry; history: Sample[] }) {
  const list = [
    {
      title: 'Relative altitude',
      value: val(t.altitude),
      unit: 'm',
      icon: ArrowDownToLine,
      values: history.map((p) => p.altitude),
      sub: 'Above home',
    },
    {
      title: 'Ground speed',
      value: val(t.speed),
      unit: 'm/s',
      icon: Gauge,
      values: history.map((p) => p.speed),
      sub: 'Horizontal velocity',
    },
    {
      title: 'Battery reserve',
      value: val(t.battery, 0),
      unit: '%',
      icon: BatteryMedium,
      values: history.map((p) => p.battery),
      sub: `${val(t.voltage)} V · pack voltage`,
    },
    {
      title: 'GPS satellites',
      value: val(t.satellites, 0),
      unit: '',
      icon: Satellite,
      values: [],
      sub: t.fix !== null && t.fix >= 3 ? '3D position fix' : 'No 3D position fix',
    },
  ];
  return (
    <div className="metrics">
      {list.map(({ title, value, unit, icon: Icon, values, sub }) => (
        <div className="metric panel" key={title}>
          <div className="metric-top">
            <span>{title}</span>
            <Icon size={16} />
          </div>
          <div className="metric-number">
            {value}
            <small>{unit}</small>
          </div>
          <div className="metric-bottom">
            <span>{sub}</span>
            {values.length > 1 && <Sparkline values={values.slice(-50)} />}
          </div>
        </div>
      ))}
    </div>
  );
}
export function Attitude({ t }: { t: Telemetry }) {
  return (
    <div className="attitude">
      <svg viewBox="0 0 230 154" role="img" aria-label="Attitude indicator">
        <defs>
          <clipPath id="horizon-clip">
            <rect x="4" y="4" width="222" height="146" rx="8" />
          </clipPath>
        </defs>
        <g clipPath="url(#horizon-clip)">
          <rect width="230" height="154" fill="#172c38" />
          <g transform={`translate(115 ${77 + (t.pitch ?? 0) * 2}) rotate(${-(t.roll ?? 0)})`}>
            <rect x="-200" y="0" width="400" height="230" fill="#35362b" />
            <path d="M-200 0H200" stroke="#7b9798" />
            {[-40, -20, 20, 40].map((v) => (
              <g key={v}>
                <path d={`M-20 ${v}H20`} stroke="#c7d1c3" strokeOpacity=".6" />
                <text x="29" y={v + 3} fill="#a7b4af" fontSize="8">
                  {Math.abs(v / 2)}
                </text>
              </g>
            ))}
          </g>
          <path
            d="M61 77H96L102 84H128L134 77H169"
            fill="none"
            stroke="#d0ef9a"
            strokeWidth="2.5"
          />
          <path d="M115 18 110 27H120Z" fill="#cbe99c" />
          <path d="M73 32Q115 7 157 32" fill="none" stroke="#84938e" />
        </g>
        <text x="14" y="139" fill="#b9c7bf" fontSize="9">
          ROLL {val(t.roll)}°
        </text>
        <text x="143" y="139" fill="#b9c7bf" fontSize="9">
          PITCH {val(t.pitch)}°
        </text>
      </svg>
    </div>
  );
}
export function Health({ t }: { t: Telemetry }) {
  return (
    <div className="health-strip">
      <span>
        <Radio size={14} />
        {t.connected ? 'Link healthy' : 'Link unavailable'}
      </span>
      <span>
        <Satellite size={14} />
        {t.fix !== null && t.fix >= 3 ? 'GPS 3D' : 'GPS waiting'}
      </span>
      <span>
        <Navigation size={14} />
        {val(t.heading, 0)}° heading
      </span>
    </div>
  );
}
