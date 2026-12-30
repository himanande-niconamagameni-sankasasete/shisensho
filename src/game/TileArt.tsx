import React from 'react';
import { getTileDef } from './tiles';

interface TileArtProps {
  tileId: number;
  className?: string;
}

const KANJI_MAN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

const INK = '#182026';
const RED = '#C63428';
const GREEN = '#177548';
const BLUE = '#1E5288';

function PinCircle({
  cx,
  cy,
  r,
  color,
  inner = true,
}: {
  cx: number;
  cy: number;
  r: number;
  color: string;
  inner?: boolean;
}) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      {inner && (
        <>
          <circle cx={cx} cy={cy} r={r * 0.56} fill="none" stroke="#FAF6EE" strokeWidth={Math.max(1.1, r * 0.19)} />
          <circle cx={cx} cy={cy} r={r * 0.24} fill="#FAF6EE" />
        </>
      )}
    </g>
  );
}

function BambooStalk({ x, y, h, color }: { x: number; y: number; h: number; color: string }) {
  const w = 4.6;
  return (
    <g>
      <rect x={x - w / 2} y={y} width={w} height={h} rx={w / 2} fill={color} />
      <line
        x1={x - w / 2 - 0.6}
        y1={y + h / 2}
        x2={x + w / 2 + 0.6}
        y2={y + h / 2}
        stroke="#FAF6EE"
        strokeWidth={1.35}
        strokeLinecap="round"
      />
      <circle cx={x} cy={y + h * 0.22} r={0.85} fill="#FAF6EE" opacity={0.85} />
      <circle cx={x} cy={y + h * 0.78} r={0.85} fill="#FAF6EE" opacity={0.85} />
    </g>
  );
}

function renderPin(value: number) {
  switch (value) {
    case 1:
      return (
        <g>
          <circle cx={22} cy={29} r={14.5} fill={GREEN} stroke={BLUE} strokeWidth={1.5} />
          <circle cx={22} cy={29} r={11.5} fill="none" stroke="#FAF6EE" strokeWidth={1.2} strokeDasharray="2.8 2.1" />
          <circle cx={22} cy={29} r={7.2} fill={RED} />
          <circle cx={22} cy={29} r={3.6} fill="none" stroke="#FAF6EE" strokeWidth={1.2} />
          <circle cx={22} cy={29} r={1.6} fill="#FAF6EE" />
        </g>
      );
    case 2:
      return (
        <g>
          <PinCircle cx={22} cy={17} r={7.4} color={GREEN} />
          <PinCircle cx={22} cy={41} r={7.4} color={BLUE} />
        </g>
      );
    case 3:
      return (
        <g>
          <PinCircle cx={12.5} cy={14.5} r={6.2} color={BLUE} />
          <PinCircle cx={22} cy={29} r={6.2} color={RED} />
          <PinCircle cx={31.5} cy={43.5} r={6.2} color={GREEN} />
        </g>
      );
    case 4:
      return (
        <g>
          <PinCircle cx={13.5} cy={17.5} r={6.4} color={BLUE} />
          <PinCircle cx={30.5} cy={17.5} r={6.4} color={GREEN} />
          <PinCircle cx={13.5} cy={40.5} r={6.4} color={GREEN} />
          <PinCircle cx={30.5} cy={40.5} r={6.4} color={BLUE} />
        </g>
      );
    case 5:
      return (
        <g>
          <PinCircle cx={12.5} cy={15} r={5.8} color={BLUE} />
          <PinCircle cx={31.5} cy={15} r={5.8} color={GREEN} />
          <PinCircle cx={22} cy={29} r={6} color={RED} />
          <PinCircle cx={12.5} cy={43} r={5.8} color={GREEN} />
          <PinCircle cx={31.5} cy={43} r={5.8} color={BLUE} />
        </g>
      );
    case 6:
      return (
        <g>
          <PinCircle cx={13.5} cy={13.5} r={5.6} color={GREEN} />
          <PinCircle cx={30.5} cy={13.5} r={5.6} color={GREEN} />
          <PinCircle cx={13.5} cy={30.5} r={5.6} color={RED} />
          <PinCircle cx={30.5} cy={30.5} r={5.6} color={RED} />
          <PinCircle cx={13.5} cy={44.5} r={5.6} color={RED} />
          <PinCircle cx={30.5} cy={44.5} r={5.6} color={RED} />
        </g>
      );
    case 7:
      return (
        <g>
          <PinCircle cx={11} cy={11.5} r={4.9} color={GREEN} />
          <PinCircle cx={22} cy={15.5} r={4.9} color={GREEN} />
          <PinCircle cx={33} cy={19.5} r={4.9} color={GREEN} />
          <PinCircle cx={13.5} cy={32.5} r={5.2} color={RED} />
          <PinCircle cx={30.5} cy={32.5} r={5.2} color={RED} />
          <PinCircle cx={13.5} cy={46} r={5.2} color={RED} />
          <PinCircle cx={30.5} cy={46} r={5.2} color={RED} />
        </g>
      );
    case 8:
      return (
        <g>
          {[11, 23, 35, 47].map((cy) => (
            <React.Fragment key={cy}>
              <PinCircle cx={14} cy={cy} r={4.9} color={BLUE} />
              <PinCircle cx={30} cy={cy} r={4.9} color={BLUE} />
            </React.Fragment>
          ))}
        </g>
      );
    case 9:
      return (
        <g>
          {[12.5, 29, 45.5].map((cy, rowIdx) => {
            const col = rowIdx === 0 ? GREEN : rowIdx === 1 ? RED : BLUE;
            return (
              <React.Fragment key={cy}>
                <PinCircle cx={10.5} cy={cy} r={4.9} color={col} />
                <PinCircle cx={22} cy={cy} r={4.9} color={col} />
                <PinCircle cx={33.5} cy={cy} r={4.9} color={col} />
              </React.Fragment>
            );
          })}
        </g>
      );
    default:
      return null;
  }
}

function renderSou(value: number) {
  switch (value) {
    case 1:
      // Classic stylized sparrow / peacock emblem for 一索
      return (
        <g>
          <path d="M12 45 C18 41 26 41 32 45" fill="none" stroke={GREEN} strokeWidth={2.4} strokeLinecap="round" />
          <path
            d="M22 42 C14 39 11 31 14 23 C16 18 20 14 22 10 C25 14 29 19 30 26 C31 33 28 39 22 42 Z"
            fill={GREEN}
          />
          <path d="M22 14 C19 19 18 27 22 36 C26 27 25 19 22 14 Z" fill={RED} opacity={0.85} />
          <circle cx={22} cy={17} r={3.6} fill="#FAF6EE" />
          <circle cx={22} cy={17} r={1.8} fill={INK} />
          <path d="M25 15 L31 12.5 L26.5 18 Z" fill={RED} />
          <path d="M14 28 L8 22 L12.5 34 Z" fill={BLUE} />
          <path d="M30 28 L36 22 L31.5 34 Z" fill={GREEN} />
        </g>
      );
    case 2:
      return (
        <g>
          <BambooStalk x={22} y={8} h={18} color={GREEN} />
          <BambooStalk x={22} y={32} h={18} color={GREEN} />
        </g>
      );
    case 3:
      return (
        <g>
          <BambooStalk x={22} y={8} h={18} color={GREEN} />
          <BambooStalk x={13.5} y={32} h={18} color={GREEN} />
          <BambooStalk x={30.5} y={32} h={18} color={GREEN} />
        </g>
      );
    case 4:
      return (
        <g>
          <BambooStalk x={13.5} y={8} h={18} color={GREEN} />
          <BambooStalk x={30.5} y={8} h={18} color={GREEN} />
          <BambooStalk x={13.5} y={32} h={18} color={GREEN} />
          <BambooStalk x={30.5} y={32} h={18} color={GREEN} />
        </g>
      );
    case 5:
      return (
        <g>
          <BambooStalk x={11.5} y={8} h={18} color={GREEN} />
          <BambooStalk x={32.5} y={8} h={18} color={GREEN} />
          <BambooStalk x={22} y={20} h={18} color={RED} />
          <BambooStalk x={11.5} y={32} h={18} color={GREEN} />
          <BambooStalk x={32.5} y={32} h={18} color={GREEN} />
        </g>
      );
    case 6:
      return (
        <g>
          {[11.5, 22, 32.5].map((x) => (
            <React.Fragment key={x}>
              <BambooStalk x={x} y={8} h={18} color={GREEN} />
              <BambooStalk x={x} y={32} h={18} color={GREEN} />
            </React.Fragment>
          ))}
        </g>
      );
    case 7:
      return (
        <g>
          <BambooStalk x={22} y={6} h={14} color={RED} />
          {[11.5, 22, 32.5].map((x) => (
            <React.Fragment key={x}>
              <BambooStalk x={x} y={23} h={13.5} color={GREEN} />
              <BambooStalk x={x} y={39.5} h={13.5} color={GREEN} />
            </React.Fragment>
          ))}
        </g>
      );
    case 8:
      return (
        <g>
          <BambooStalk x={10} y={8} h={16} color={GREEN} />
          <BambooStalk x={34} y={8} h={16} color={GREEN} />
          <g transform="rotate(28 17 16)">
            <BambooStalk x={17} y={8} h={16} color={GREEN} />
          </g>
          <g transform="rotate(-28 27 16)">
            <BambooStalk x={27} y={8} h={16} color={GREEN} />
          </g>
          <BambooStalk x={10} y={34} h={16} color={GREEN} />
          <BambooStalk x={34} y={34} h={16} color={GREEN} />
          <g transform="rotate(-28 17 42)">
            <BambooStalk x={17} y={34} h={16} color={GREEN} />
          </g>
          <g transform="rotate(28 27 42)">
            <BambooStalk x={27} y={34} h={16} color={GREEN} />
          </g>
        </g>
      );
    case 9:
      return (
        <g>
          {[6, 22.5, 39].map((y) => (
            <React.Fragment key={y}>
              <BambooStalk x={11} y={y} h={13.5} color={GREEN} />
              <BambooStalk x={22} y={y} h={13.5} color={RED} />
              <BambooStalk x={33} y={y} h={13.5} color={BLUE} />
            </React.Fragment>
          ))}
        </g>
      );
    default:
      return null;
  }
}

export const TileArt: React.FC<TileArtProps> = ({ tileId, className = 'w-full h-full' }) => {
  const def = getTileDef(tileId);

  return (
    <svg viewBox="0 0 44 58" className={className} aria-hidden="true" shapeRendering="geometricPrecision">
      {def.suit === 'man' && (
        <g>
          <text
            x="22"
            y="24"
            textAnchor="middle"
            dominantBaseline="central"
            fill={INK}
            fontSize="24"
            fontWeight="700"
            fontFamily="var(--font-display)"
          >
            {KANJI_MAN[def.value]}
          </text>
          <text
            x="22"
            y="43.5"
            textAnchor="middle"
            dominantBaseline="central"
            fill={RED}
            fontSize="20"
            fontWeight="700"
            fontFamily="var(--font-display)"
          >
            萬
          </text>
        </g>
      )}

      {def.suit === 'pin' && renderPin(def.value)}
      {def.suit === 'sou' && renderSou(def.value)}

      {def.suit === 'wind' && (
        <text
          x="22"
          y="30"
          textAnchor="middle"
          dominantBaseline="central"
          fill={INK}
          fontSize="30"
          fontWeight="700"
          fontFamily="var(--font-display)"
        >
          {def.name}
        </text>
      )}

      {def.suit === 'dragon' && def.value === 1 && (
        <g>
          <rect
            x="9"
            y="10"
            width="26"
            height="38"
            rx="3.5"
            fill="none"
            stroke={BLUE}
            strokeWidth="2.1"
            opacity="0.72"
          />
          <rect
            x="12.5"
            y="13.5"
            width="19"
            height="31"
            rx="1.8"
            fill="none"
            stroke={BLUE}
            strokeWidth="1.1"
            opacity="0.45"
          />
        </g>
      )}

      {def.suit === 'dragon' && def.value === 2 && (
        <text
          x="22"
          y="30"
          textAnchor="middle"
          dominantBaseline="central"
          fill={GREEN}
          fontSize="30"
          fontWeight="700"
          fontFamily="var(--font-display)"
        >
          發
        </text>
      )}

      {def.suit === 'dragon' && def.value === 3 && (
        <text
          x="22"
          y="30"
          textAnchor="middle"
          dominantBaseline="central"
          fill={RED}
          fontSize="30"
          fontWeight="700"
          fontFamily="var(--font-display)"
        >
          中
        </text>
      )}
    </svg>
  );
};
