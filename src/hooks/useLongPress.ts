import { useCallback, useEffect, useRef } from "react";

const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

export function useLongPress(onLongPress: (x: number, y: number) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppressClickUntil = useRef(0);
  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pointer.current = null;
  }, []);

  useEffect(() => clear, [clear]);

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "touch" || !event.isPrimary || event.button !== 0) return;
    clear();
    const start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    pointer.current = start;
    timer.current = setTimeout(() => {
      if (pointer.current?.id !== start.id) return;
      suppressClickUntil.current = Date.now() + 1000;
      onLongPress(start.x, start.y);
      timer.current = null;
    }, LONG_PRESS_MS);
  }, [clear, onLongPress]);

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) clear();
  }, [clear]);

  const onPointerEnd = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (pointer.current?.id === event.pointerId) clear();
  }, [clear]);

  const onClickCapture = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (Date.now() > suppressClickUntil.current) return;
    suppressClickUntil.current = 0;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  return { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd, onClickCapture };
}
