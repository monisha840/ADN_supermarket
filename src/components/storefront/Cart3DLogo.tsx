import React from 'react';
import { motion } from 'motion/react';
import { useApp } from '../../context/AppContext.tsx';
import { formatINR } from '../../lib/format.ts';

/**
 * Animated 3D-perspective rolling shopping cart emblem (zero extra WebGL context).
 */
export function Cart3DIcon({
  size = 24,
  rolling = false,
  dark = false,
  className = '',
}: {
  size?: number;
  rolling?: boolean;
  dark?: boolean;
  className?: string;
}) {
  const stroke = dark ? '#FACC15' : '#171717';
  const fill = dark ? '#262626' : '#FEF08A';
  const accent = dark ? '#FACC15' : '#171717';

  return (
    <motion.span
      style={{ perspective: 280, transformStyle: 'preserve-3d', width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      animate={
        rolling
          ? {
              rotateY: [0, -18, 14, 0],
              rotateZ: [0, -6, 6, 0],
              x: [0, 2, -1, 0],
            }
          : {
              rotateY: [0, 12, 0, -10, 0],
            }
      }
      transition={
        rolling
          ? { duration: 0.55, ease: [0.16, 1, 0.3, 1] }
          : { duration: 4.5, repeat: Infinity, ease: 'easeInOut' }
      }
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible drop-shadow-[0_2px_3px_rgba(0,0,0,0.22)]"
      >
        {/* 3D shadow ellipse under rolling wheels */}
        <ellipse cx="19" cy="31.5" rx="9" ry="2" fill="rgba(0,0,0,0.18)" />

        {/* Back depth wall for true 3D basket look */}
        <path
          d="M11 11 H31 L29 21 H12 Z"
          fill={dark ? '#171717' : '#EAB308'}
          opacity="0.55"
        />

        {/* Handle & main tilted 3D cart frame */}
        <path
          d="M4 7 H8.5 L12.2 22.2 H27.2 L30.8 11.2 H9.8"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Glossy front highlight bars */}
        <path d="M14.5 14.5 L15.5 19" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
        <path d="M20 14.5 L20 19" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
        <path d="M25.5 14.5 L24.5 19" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />

        {/* Rotating Left 3D Wheel */}
        <motion.g
          style={{ originX: '14.5px', originY: '27px' }}
          animate={{ rotate: 360 }}
          transition={{ duration: rolling ? 0.45 : 3.2, repeat: Infinity, ease: 'linear' }}
        >
          <circle cx="14.5" cy="27" r="3" fill={accent} />
          <line x1="14.5" y1="24.5" x2="14.5" y2="29.5" stroke={dark ? '#171717' : '#FACC15'} strokeWidth="1.1" />
        </motion.g>

        {/* Rotating Right 3D Wheel */}
        <motion.g
          style={{ originX: '25px', originY: '27px' }}
          animate={{ rotate: 360 }}
          transition={{ duration: rolling ? 0.45 : 3.2, repeat: Infinity, ease: 'linear' }}
        >
          <circle cx="25" cy="27" r="3" fill={accent} />
          <line x1="25" y1="24.5" x2="25" y2="29.5" stroke={dark ? '#171717' : '#FACC15'} strokeWidth="1.1" />
        </motion.g>
      </svg>
    </motion.span>
  );
}

/**
 * Draggable / movable 3D floating Cart Bubble inspired by quick-commerce apps.
 * Users can grab & reposition it anywhere on the viewport or tap to open their cart.
 */
export function MovableCart3DFab() {
  const { cart, cartBump, setCartDrawerOpen, cartDrawerOpen } = useApp();
  const [rolling, setRolling] = React.useState(false);
  const draggedRef = React.useRef(false);

  const itemCount = cart?.itemCount ?? 0;
  const totalPaise = cart?.grandTotalPaise ?? 0;

  React.useEffect(() => {
    if (cartBump === 0) return;
    setRolling(true);
    const t = window.setTimeout(() => setRolling(false), 650);
    return () => window.clearTimeout(t);
  }, [cartBump]);

  if (cartDrawerOpen) return null;

  return (
    <motion.button
      type="button"
      drag
      dragMomentum={false}
      dragElastic={0.12}
      onDragStart={() => {
        draggedRef.current = true;
      }}
      onDragEnd={() => {
        window.setTimeout(() => {
          draggedRef.current = false;
        }, 80);
      }}
      onClick={() => {
        if (draggedRef.current) return;
        setCartDrawerOpen(true);
      }}
      whileHover={{ scale: 1.06, rotateY: 12 }}
      whileTap={{ scale: 0.96 }}
      style={{ perspective: 500, transformStyle: 'preserve-3d' }}
      aria-label={`Movable 3D cart, ${itemCount} items`}
      title="Drag to move · Tap to open cart"
      className="print-hide fixed right-5 bottom-20 z-30 flex cursor-grab items-center gap-2.5 rounded-2xl border-2 border-ink bg-brand px-3.5 py-2.5 text-ink shadow-[0_12px_28px_rgba(23,23,23,0.28)] active:cursor-grabbing lg:bottom-6"
    >
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-ink">
        <Cart3DIcon size={24} dark rolling={rolling} />
        {itemCount > 0 && (
          <motion.span
            key={itemCount}
            initial={{ scale: 0.5 }}
            animate={{ scale: 1 }}
            className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-extrabold text-ink ring-2 ring-ink tabular-nums"
          >
            {itemCount}
          </motion.span>
        )}
      </span>
      <span className="flex flex-col items-start leading-tight text-left pr-0.5">
        <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
          {itemCount > 0 ? 'Drag · Cart' : '3D Cart'}
        </span>
        <span className="text-xs font-extrabold tabular-nums">
          {itemCount > 0 ? formatINR(totalPaise) : 'Open'}
        </span>
      </span>
    </motion.button>
  );
}
