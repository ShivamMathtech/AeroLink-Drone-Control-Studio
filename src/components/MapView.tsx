import { useRef, useState } from 'react';
import { Crosshair, Layers, Minus, Plus, Navigation, Maximize2 } from 'lucide-react';
import type { Mission, Point, Sample, Telemetry } from '../lib/types';
import { local, offset } from '../lib/mission';
type Props = {
  home: Point;
  telemetry: Telemetry;
  mission: Mission;
  radius: number;
  editable?: boolean;
  onAdd?: (p: Point) => void;
  selected?: string;
  onSelect?: (id: string) => void;
  trail?: Sample[];
};
export function MapView({
  home,
  telemetry: t,
  mission,
  radius,
  editable,
  onAdd,
  selected,
  onSelect,
  trail = [],
}: Props) {
  const [zoom, setZoom] = useState(0.75),
    [pan, setPan] = useState({ x: 0, y: 0 }),
    [terrain, setTerrain] = useState(true);
  const svg = useRef<SVGSVGElement>(null);
  const down = useRef<{
    x: number;
    y: number;
    pan: { x: number; y: number };
    moved: boolean;
  } | null>(null);
  const size = 1100 / zoom;
  const origin = { x: 500 + pan.x, y: 340 + pan.y };
  const project = (p: Point) => {
    const q = local(p, home);
    return { x: origin.x + (q.x * 900) / size, y: origin.y - (q.y * 900) / size };
  };
  const position = t.lat !== null && t.lon !== null ? project({ lat: t.lat, lon: t.lon }) : null;
  const r = (radius * 900) / size;
  const coords = (e: React.PointerEvent) => {
    const pt = svg.current!.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(svg.current!.getScreenCTM()!.inverse());
  };
  const pts = [home, ...mission.waypoints, home].map(project);
  const path = pts.map((p) => `${p.x},${p.y}`).join(' ');
  return (
    <div className={`map-view ${editable ? 'editing' : ''}`}>
      <svg
        ref={svg}
        role="img"
        aria-label="Interactive mission map"
        viewBox="0 0 1000 680"
        preserveAspectRatio="xMidYMid slice"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const p = coords(e);
          down.current = { x: p.x, y: p.y, pan: { ...pan }, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!down.current) return;
          const p = coords(e);
          if (Math.hypot(p.x - down.current.x, p.y - down.current.y) > 4) down.current.moved = true;
          if (down.current.moved)
            setPan({
              x: down.current.pan.x + p.x - down.current.x,
              y: down.current.pan.y + p.y - down.current.y,
            });
        }}
        onPointerUp={(e) => {
          if (!down.current) return;
          const p = coords(e);
          if (!down.current.moved && editable) {
            onAdd?.(offset(home, ((p.x - origin.x) * size) / 900, ((origin.y - p.y) * size) / 900));
          }
          down.current = null;
        }}
        onPointerCancel={() => {
          down.current = null;
        }}
      >
        <defs>
          <pattern id="grid" width="80" height="80" patternUnits="userSpaceOnUse">
            <path d="M 80 0 H 0 V 80" fill="none" stroke="#68776d" strokeWidth=".5" opacity=".22" />
          </pattern>
          <pattern id="trees" width="32" height="28" patternUnits="userSpaceOnUse">
            <circle cx="9" cy="9" r="5" fill="#23392e" />
            <circle cx="26" cy="24" r="7" fill="#263c30" />
          </pattern>
          <radialGradient id="map-shade">
            <stop offset="0" stopColor="#14231d" stopOpacity="0" />
            <stop offset="1" stopColor="#0d151b" stopOpacity=".6" />
          </radialGradient>
        </defs>
        <rect width="1000" height="680" fill={terrain ? '#1c2a25' : '#152126'} />
        {terrain && (
          <g
            transform={`translate(${origin.x - 500 * zoom} ${origin.y - 340 * zoom}) scale(${zoom})`}
          >
            <path d="M-100-100H1200V780H-100Z" fill="#1c2a25" />
            <path
              d="M-60 340 120 260 250 290 340 200 490 200 550 140 750 150 850 50 1100 70V-100H-100Z"
              fill="url(#trees)"
            />
            <path d="M600 460 760 360 840 410 960 340 1150 390V800H480Z" fill="url(#trees)" />
            <path
              d="m60 360 190-48 48 130-183 74Z"
              fill="#31412e"
              stroke="#4b5a3e"
              strokeWidth="2"
            />
            <path
              d="m305 278 155-22 5 151-145 22Z"
              fill="#374631"
              stroke="#526047"
              strokeWidth="2"
            />
            <path
              d="m500 244 182-14-18 163-144 13Z"
              fill="#2d3c2e"
              stroke="#485b40"
              strokeWidth="2"
            />
            <path
              d="m693 199 125-60 50 142-130 55Z"
              fill="#3c4934"
              stroke="#536147"
              strokeWidth="2"
            />
            <path
              d="M-30 560Q160 470 340 470T700 410T1030 180"
              fill="none"
              stroke="#54706e"
              strokeWidth="26"
              opacity=".25"
            />
            <path
              d="M-30 560Q160 470 340 470T700 410T1030 180"
              fill="none"
              stroke="#2b4850"
              strokeWidth="17"
            />
            <path
              d="M-50 630 260 535 430 580 620 520 760 570 1100 490M190-50 230 160 390 230 490 420 470 750"
              fill="none"
              stroke="#566259"
              strokeWidth="9"
            />
            <path
              d="M-50 630 260 535 430 580 620 520 760 570 1100 490M190-50 230 160 390 230 490 420 470 750"
              fill="none"
              stroke="#28342f"
              strokeWidth="5"
            />
            <g fill="#455049" stroke="#687167" strokeWidth="1.2">
              {[
                [100, 570, 35, 20],
                [145, 550, 25, 38],
                [245, 540, 40, 22],
                [285, 560, 24, 30],
                [545, 540, 34, 20],
                [588, 550, 28, 35],
                [380, 540, 26, 20],
              ].map(([x, y, w, h], i) => (
                <rect
                  key={i}
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx="2"
                  transform={`rotate(-16 ${x} ${y})`}
                />
              ))}
            </g>
            <g fill="none" stroke="#6e8369" opacity=".13">
              {Array.from({ length: 9 }, (_, i) => (
                <path
                  key={i}
                  d={`M ${-120 + i * 30} -30 C ${50 + i * 55} 200 ${300 + i * 35} -80 ${600 + i * 35} 80 S 850 260 1100 ${40 + i * 22}`}
                />
              ))}
            </g>
          </g>
        )}
        <rect width="1000" height="680" fill="url(#grid)" />
        <rect width="1000" height="680" fill="url(#map-shade)" />
        <circle
          cx={origin.x}
          cy={origin.y}
          r={r}
          fill="#afe36b"
          fillOpacity=".015"
          stroke="#b8ed72"
          strokeOpacity=".3"
          strokeDasharray="8 9"
        />
        {[100, 200, 300].map((m) => (
          <circle
            key={m}
            cx={origin.x}
            cy={origin.y}
            r={(m * 900) / size}
            fill="none"
            stroke="#acc9b6"
            strokeOpacity=".09"
          />
        ))}
        <polyline
          points={path}
          fill="none"
          stroke="#c0ef8c"
          strokeWidth="1.5"
          strokeDasharray="7 5"
          opacity=".7"
        />
        {trail.length > 1 && (
          <polyline
            points={trail
              .slice(-1000)
              .map((p) => project(p))
              .map((p) => `${p.x},${p.y}`)
              .join(' ')}
            fill="none"
            stroke="#61cad7"
            strokeWidth="2.5"
            opacity=".8"
          />
        )}
        {mission.waypoints.map((p, i) => {
          const q = project(p);
          return (
            <g
              key={p.id}
              role="button"
              tabIndex={0}
              aria-label={`Select waypoint ${i + 1}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSelect?.(p.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelect?.(p.id);
              }}
              style={{ cursor: 'pointer' }}
            >
              <circle
                cx={q.x}
                cy={q.y}
                r={selected === p.id ? 19 : 14}
                fill="#1e3026"
                stroke="#c1f18a"
                strokeWidth={selected === p.id ? 2 : 1}
              />
              <text
                x={q.x}
                y={q.y + 4}
                textAnchor="middle"
                fill="#daf4ba"
                fontSize="11"
                fontFamily="monospace"
              >
                {String(i + 1).padStart(2, '0')}
              </text>
              <text x={q.x + 23} y={q.y - 8} fill="#bbcaba" fontSize="10" fontFamily="monospace">
                {p.altitude}m
              </text>
            </g>
          );
        })}
        <g transform={`translate(${origin.x} ${origin.y})`}>
          <circle r="16" fill="#121e20" stroke="#85b7c4" />
          <text y="4" textAnchor="middle" fill="#b5d9df" fontSize="12" fontFamily="monospace">
            H
          </text>
          <text y="32" textAnchor="middle" fill="#b9c9c4" fontSize="9" letterSpacing="2">
            HOME POINT
          </text>
        </g>
        {position && (
          <g transform={`translate(${position.x} ${position.y}) rotate(${t.heading ?? 0})`}>
            <circle r="32" fill="#b7ed6c" fillOpacity=".09" />
            <circle r="24" fill="none" stroke="#b7ed6c" strokeOpacity=".25" />
            <path d="M0-17 11 12 0 7-11 12Z" fill="#c3f587" stroke="#e6ffd0" strokeWidth="1" />
          </g>
        )}
      </svg>
      <div className="map-label">
        <span className="live-dot" /> {editable ? 'MISSION EDITOR' : 'FLIGHT MAP'}{' '}
        <span className="muted">/ LOCAL FIELD</span>
      </div>
      <div className="map-legend">
        <span>
          <i className="legend-line" /> Planned route
        </span>
        <span>
          <i className="legend-line flown" /> Flight path
        </span>
      </div>
      <div className="map-compass">
        <Navigation size={18} />
        <b>N</b>
      </div>
      <div className="map-tools">
        <button
          title="Zoom in"
          aria-label="Zoom in"
          onClick={() => setZoom(Math.min(zoom * 1.3, 4))}
        >
          <Plus size={17} />
        </button>
        <button
          title="Zoom out"
          aria-label="Zoom out"
          onClick={() => setZoom(Math.max(zoom / 1.3, 0.35))}
        >
          <Minus size={17} />
        </button>
        <span />
        <button
          title="Center on home"
          aria-label="Center on home"
          onClick={() => {
            setPan({ x: 0, y: 0 });
            setZoom(0.75);
          }}
        >
          <Crosshair size={17} />
        </button>
        <button
          title="Toggle field layer"
          aria-label="Toggle field layer"
          onClick={() => setTerrain(!terrain)}
        >
          <Layers size={17} />
        </button>
        <button
          title="Fit planning radius"
          aria-label="Fit planning radius"
          onClick={() => {
            setZoom(Math.min(0.55, 200 / radius));
            setPan({ x: 0, y: 0 });
          }}
        >
          <Maximize2 size={16} />
        </button>
      </div>
      <div className="map-footer">
        <span>
          {editable
            ? 'Click to add a waypoint · drag to pan'
            : 'Illustrative terrain · GPS-relative plotting · drag to pan'}
        </span>
        <span className="map-scale" style={{ width: (100 * 900) / size }}>
          100 m
        </span>
      </div>
    </div>
  );
}
