import Konva from "konva";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Image as KImage, Layer, Rect, Stage, Text, Transformer } from "react-konva";
import { runToolOnBox } from "./actions";
import type { Box } from "./engine";
import type { Layer as DocLayer } from "./model";
import { useStore } from "./store";

export type CanvasHandle = { render: () => HTMLCanvasElement };

// Place text by its alphabetic baseline; fitText() relies on this.
(Konva as unknown as { _fixTextRendering: boolean })._fixTextRendering = true;

const MARGIN = 40;

export const Canvas = forwardRef<CanvasHandle>(function Canvas(_props, ref) {
  const doc = useStore((s) => s.doc)!;
  const assets = useStore((s) => s.assets);
  const selectedId = useStore((s) => s.selectedId);
  const tool = useStore((s) => s.tool);
  const select = useStore((s) => s.select);
  const patch = useStore((s) => s.patch);

  const frame = useRef<HTMLDivElement>(null);
  const stage = useRef<Konva.Stage>(null);
  const artwork = useRef<Konva.Layer>(null);
  const transformer = useRef<Konva.Transformer>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number; toX: number; toY: number } | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width: Math.floor(width), height: Math.floor(height) });
    });
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  const fit = () => {
    if (!size.width || !size.height) return;
    const scale = Math.max(
      0.02,
      Math.min((size.width - MARGIN * 2) / doc.width, (size.height - MARGIN * 2) / doc.height, 4),
    );
    setView({
      scale,
      x: (size.width - doc.width * scale) / 2,
      y: (size.height - doc.height * scale) / 2,
    });
  };
  useEffect(fit, [size.width, size.height, doc.id, doc.width, doc.height]);

  const zoomAt = (factor: number, point = { x: size.width / 2, y: size.height / 2 }) =>
    setView((v) => {
      const scale = Math.max(0.02, Math.min(16, v.scale * factor));
      const k = scale / v.scale;
      return { scale, x: point.x - (point.x - v.x) * k, y: point.y - (point.y - v.y) * k };
    });

  const selected = doc.layers.find((l) => l.id === selectedId);
  useEffect(() => {
    const node =
      selected && !selected.locked && tool === "select"
        ? stage.current?.findOne(`#${selected.id}`)
        : undefined;
    transformer.current?.nodes(node ? [node] : []);
  }, [selected, tool]);

  useImperativeHandle(ref, () => ({
    // Draw the artwork at its real size, independent of the current zoom and of the handles.
    render: () => {
      const s = stage.current!;
      s.scale({ x: 1, y: 1 });
      s.position({ x: 0, y: 0 });
      try {
        return artwork.current!.toCanvas({
          x: 0,
          y: 0,
          width: doc.width,
          height: doc.height,
          pixelRatio: 1,
        });
      } finally {
        s.scale({ x: view.scale, y: view.scale });
        s.position({ x: view.x, y: view.y });
      }
    },
  }));

  const pointer = () => {
    const p = stage.current!.getRelativePointerPosition();
    return p ?? { x: 0, y: 0 };
  };
  const dragBox: Box | null = drag && {
    x: Math.min(drag.x, drag.toX),
    y: Math.min(drag.y, drag.toY),
    width: Math.abs(drag.toX - drag.x),
    height: Math.abs(drag.toY - drag.y),
  };

  const finishDrag = () => {
    if (!dragBox) return;
    setDrag(null);
    void runToolOnBox(dragBox);
  };

  const onTransformEnd = (layer: DocLayer, node: Konva.Node) => {
    const sx = node.scaleX();
    const sy = node.scaleY();
    node.scale({ x: 1, y: 1 });
    const common = { x: node.x(), y: node.y(), rotation: node.rotation() };
    const width = Math.max(4, layer.width * sx);
    if (layer.type === "text") {
      // Corner handles scale the letters; side handles only change the wrapping width.
      const uniform = Math.abs(sy - 1) > 0.001;
      patch(layer.id, {
        ...common,
        width,
        ...(uniform
          ? {
              fontSize: Math.max(4, Math.round(layer.fontSize * sy * 10) / 10),
              letterSpacing: layer.letterSpacing * sy,
              height: layer.height * sy,
            }
          : {}),
      });
    } else {
      patch(layer.id, { ...common, width, height: Math.max(4, layer.height * sy) });
    }
  };

  return (
    <div className={`canvas ${tool !== "select" ? "drawing" : ""}`} ref={frame}>
      <Stage
        ref={stage}
        width={size.width}
        height={size.height}
        scaleX={view.scale}
        scaleY={view.scale}
        x={view.x}
        y={view.y}
        onWheel={(e) => {
          e.evt.preventDefault();
          if (e.evt.ctrlKey || e.evt.metaKey) {
            zoomAt(Math.exp(-e.evt.deltaY * 0.005), stage.current!.getPointerPosition()!);
          } else {
            setView((v) => ({ ...v, x: v.x - e.evt.deltaX, y: v.y - e.evt.deltaY }));
          }
        }}
        onMouseDown={(e) => {
          if (tool !== "select") {
            const p = pointer();
            setDrag({ ...p, toX: p.x, toY: p.y });
          } else if (e.target === e.target.getStage()) select(null);
        }}
        onMouseMove={() => {
          if (!drag) return;
          const p = pointer();
          setDrag({ ...drag, toX: p.x, toY: p.y });
        }}
        onMouseUp={finishDrag}
        onMouseLeave={finishDrag}
      >
        <Layer
          ref={artwork}
          listening={tool === "select"}
          clipX={0}
          clipY={0}
          clipWidth={doc.width}
          clipHeight={doc.height}
        >
          <KImage
            image={assets[doc.originalAssetId]?.image}
            width={doc.width}
            height={doc.height}
            onMouseDown={() => select(null)}
          />
          {doc.covers
            .filter((c) => c.active)
            .map((c) => (
              <KImage
                key={c.id}
                image={assets[c.assetId]?.image}
                x={c.x}
                y={c.y}
                width={c.width}
                height={c.height}
                listening={false}
              />
            ))}
          {doc.layers.map((layer) => {
            const events = {
              id: layer.id,
              x: layer.x,
              y: layer.y,
              rotation: layer.rotation,
              visible: layer.visible,
              listening: !layer.locked,
              draggable: !layer.locked && tool === "select",
              onMouseDown: () => select(layer.id),
              onMouseEnter: () => setHoverId(layer.id),
              onMouseLeave: () => setHoverId(null),
              onDblClick: () => document.getElementById("text-input")?.focus(),
              onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) =>
                patch(layer.id, { x: e.target.x(), y: e.target.y() }),
              onTransformEnd: (e: Konva.KonvaEventObject<Event>) => onTransformEnd(layer, e.target),
            };
            if (layer.type === "image") {
              return (
                <KImage
                  key={layer.id}
                  {...events}
                  image={assets[layer.assetId]?.image}
                  width={layer.width}
                  height={layer.height}
                  opacity={layer.opacity}
                />
              );
            }
            if (layer.pristine) {
              // Invisible but clickable: the original pixels are still showing.
              return (
                <Rect
                  key={layer.id}
                  {...events}
                  width={layer.width}
                  height={layer.height}
                  fill="rgba(0,0,0,0.001)"
                />
              );
            }
            return (
              <Text
                key={layer.id}
                {...events}
                text={layer.text}
                width={layer.width}
                fontFamily={`"${layer.fontFamily}", sans-serif`}
                fontSize={layer.fontSize}
                fontStyle={String(layer.fontWeight)}
                letterSpacing={layer.letterSpacing}
                fill={layer.color}
                align={layer.textAlign}
                opacity={layer.opacity}
              />
            );
          })}
        </Layer>
        <Layer>
          {doc.layers
            .filter(
              (l) =>
                l.type === "text" &&
                l.visible &&
                l.id !== selectedId &&
                (l.pristine || l.id === hoverId),
            )
            .map((l) => (
              <Rect
                key={l.id}
                x={l.x}
                y={l.y}
                width={l.width}
                height={l.height}
                rotation={l.rotation}
                stroke="#2f7d6b"
                strokeWidth={l.id === hoverId ? 2 : 1}
                strokeScaleEnabled={false}
                dash={l.id === hoverId ? undefined : [4, 4]}
                listening={false}
              />
            ))}
          <Transformer
            ref={transformer}
            flipEnabled={false}
            anchorStroke="#2f7d6b"
            borderStroke="#2f7d6b"
            anchorSize={9}
            anchorCornerRadius={2}
            rotationSnaps={[0, 90, 180, 270]}
            keepRatio
            enabledAnchors={
              selected?.type === "text"
                ? ["top-left", "top-right", "bottom-left", "bottom-right", "middle-left", "middle-right"]
                : undefined
            }
          />
          {dragBox && (
            <Rect
              {...dragBox}
              stroke="#2f7d6b"
              strokeWidth={1.5}
              strokeScaleEnabled={false}
              fill="rgba(47,125,107,0.15)"
              listening={false}
            />
          )}
        </Layer>
      </Stage>
      <div className="zoom">
        <button onClick={() => zoomAt(1 / 1.25)} aria-label="Zoom out">−</button>
        <button onClick={fit} title="Fit to window">{Math.round(view.scale * 100)}%</button>
        <button onClick={() => zoomAt(1.25)} aria-label="Zoom in">+</button>
      </div>
    </div>
  );
});
