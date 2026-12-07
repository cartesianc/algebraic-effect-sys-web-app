import { useRef, useState, type ReactNode } from "react";
import { IconButton } from "@mui/material";
import { GripVertical, X } from "lucide-react";

const arrowSteps: Record<string, [number, number]> = {
  ArrowLeft: [-16, 0],
  ArrowRight: [16, 0],
  ArrowUp: [0, -16],
  ArrowDown: [0, 16],
};

export function GraphInspector({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const grab = useRef<{ id: number; x: number; y: number } | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );

  function moveTo(left: number, top: number) {
    const element = panel.current;
    if (!element?.parentElement) return;
    const canvas = element.parentElement.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    // A fraction of the available space keeps the panel inside a resized canvas.
    const fraction = (offset: number, room: number) =>
      room > 0 ? Math.max(0, Math.min(1, offset / room)) : 0;
    setPosition({
      x: fraction(left - canvas.left, canvas.width - box.width) * 100,
      y: fraction(top - canvas.top, canvas.height - box.height) * 100,
    });
  }

  if (!children) return null;
  return (
    <aside
      ref={panel}
      className="inspector"
      aria-label={title.endsWith("详情") ? title : title + "详情"}
      style={
        position
          ? {
              inset: `${position.y}% auto auto ${position.x}%`,
              transform: `translate(${-position.x}%, ${-position.y}%)`,
            }
          : undefined
      }
    >
      <div className="panel-bar">
        <button
          type="button"
          className="inspector-grip"
          aria-label={`移动${title}详情面板，使用方向键调整位置`}
          title="拖动标题栏或使用方向键移动"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0 || !panel.current) return;
            const box = panel.current.getBoundingClientRect();
            grab.current = {
              id: e.pointerId,
              x: e.clientX - box.left,
              y: e.clientY - box.top,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const offset = grab.current;
            if (
              offset &&
              e.currentTarget.hasPointerCapture(e.pointerId) &&
              offset.id === e.pointerId
            )
              moveTo(e.clientX - offset.x, e.clientY - offset.y);
          }}
          onLostPointerCapture={(e) => {
            if (grab.current?.id === e.pointerId) grab.current = null;
          }}
          onKeyDown={(e) => {
            const step = arrowSteps[e.key];
            if (!step || !panel.current) return;
            e.preventDefault();
            const box = panel.current.getBoundingClientRect();
            moveTo(box.left + step[0], box.top + step[1]);
          }}
        >
          <GripVertical size={15} aria-hidden="true" />
          {title}
        </button>
        <IconButton aria-label="关闭详情" onClick={close}>
          <X size={16} />
        </IconButton>
      </div>
      {children}
    </aside>
  );
}
