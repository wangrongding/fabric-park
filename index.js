const canvas = new fabric.Canvas('c', { backgroundColor: '#fff' });

let drawingPoints = [];
let tempCircles = [];
let tempLines = [];
let drawing = true;

// 射线与边界交点
function rayCastEdge(center, dir, polygon) {
  let maxDist = Infinity;
  let hit = null;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const denom = (b.y - a.y) * dir.x - (b.x - a.x) * dir.y;
    if (Math.abs(denom) < 1e-6) continue;
    const t = ((a.x - center.x) * (b.y - a.y) - (a.y - center.y) * (b.x - a.x)) / denom;
    const u = ((a.x - center.x) * dir.y - (a.y - center.y) * dir.x) / denom;
    if (t > 0 && u >= 0 && u <= 1) {
      const px = center.x + t * dir.x;
      const py = center.y + t * dir.y;
      if (t < maxDist) {
        maxDist = t;
        hit = { x: px, y: py };
      }
    }
  }
  return hit;
}

// 绘制多边形和十字
function drawPolygonWithCross(points) {
  const poly = new fabric.Polygon(points, {
    fill: '#eef6ff',
    stroke: '#2c6cff',
    strokeWidth: 2,
    objectCaching: false
  });

  const bounds = poly.getBoundingRect();
  const center = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };

  const transformed = points;
  const l = rayCastEdge(center, { x: -1, y: 0 }, transformed);
  const r = rayCastEdge(center, { x: 1, y: 0 }, transformed);
  const t = rayCastEdge(center, { x: 0, y: -1 }, transformed);
  const b = rayCastEdge(center, { x: 0, y: 1 }, transformed);

  const hLine = new fabric.Line([l.x, l.y, r.x, r.y], {
    stroke: '#111', strokeWidth: 2, selectable: false, evented: false, strokeUniform: true
  });
  const vLine = new fabric.Line([t.x, t.y, b.x, b.y], {
    stroke: '#111', strokeWidth: 2, selectable: false, evented: false, strokeUniform: true
  });

  // 把十字和多边形放到同一个组，并且十字排在多边形上层
  const group = new fabric.Group([poly, hLine, vLine], {
    originX: 'center',
    originY: 'center',
    left: center.x,
    top: center.y
  });

  canvas.add(group);

  function updateCross() {
    const bounds = group.getBoundingRect();
    const c = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    const transformedPts = poly.points.map(p => {
      const pt = new fabric.Point(p.x, p.y);
      return fabric.util.transformPoint(pt, group.calcTransformMatrix());
    });
    const l = rayCastEdge(c, { x: -1, y: 0 }, transformedPts);
    const r = rayCastEdge(c, { x: 1, y: 0 }, transformedPts);
    const t = rayCastEdge(c, { x: 0, y: -1 }, transformedPts);
    const b = rayCastEdge(c, { x: 0, y: 1 }, transformedPts);
    if (l && r) hLine.set({ x1: l.x, y1: l.y, x2: r.x, y2: r.y });
    if (t && b) vLine.set({ x1: t.x, y1: t.y, x2: b.x, y2: b.y });
    hLine.set({ angle: 0 });
    vLine.set({ angle: 0 });
    canvas.requestRenderAll();
  }

  group.on('moving', updateCross);
  group.on('scaling', updateCross);
  group.on('rotating', updateCross);

  canvas.setActiveObject(group);
  canvas.requestRenderAll();
}

// 添加点的逻辑函数
function addPoint(x, y) {
  if (!drawing) return;

  drawingPoints.push({ x: x, y: y });
  const circle = new fabric.Circle({
    left: x - 3,
    top: y - 3,
    radius: 3,
    fill: 'red',
    selectable: false,
    evented: false
  });
  canvas.add(circle);
  tempCircles.push(circle);

  if (drawingPoints.length > 1) {
    const prev = drawingPoints[drawingPoints.length - 2];
    const line = new fabric.Line([prev.x, prev.y, x, y], {
      stroke: 'gray', selectable: false, evented: false
    });
    canvas.add(line);
    tempLines.push(line);
  }
}

// 完成绘制的逻辑函数
function finishDrawing() {
  if (drawingPoints.length < 3) return;
  // 清理临时标记
  tempCircles.forEach(c => canvas.remove(c));
  tempLines.forEach(l => canvas.remove(l));
  tempCircles = [];
  tempLines = [];

  drawPolygonWithCross(drawingPoints);
  drawingPoints = [];
  drawing = false;
}

// 清理绘制状态的逻辑函数
function clearDrawingState() {
  drawingPoints = [];
  tempCircles.forEach(c => canvas.remove(c));
  tempLines.forEach(l => canvas.remove(l));
  tempCircles = [];
  tempLines = [];
  drawing = true;
}

// 自动绘制矩形的函数
function drawAutoRectangle() {
  const rectPoints = [
    { x: 200, y: 150 },
    { x: 350, y: 150 },
    { x: 350, y: 250 },
    { x: 200, y: 250 }
  ];

  // 清理之前的绘制状态
  clearDrawingState();
  rectPoints.forEach(point => addPoint(point.x, point.y));
  finishDrawing();
}

// ------------------------------------

// 点击画布添加点
canvas.on('mouse:down', function (opt) {
  const pointer = canvas.getPointer(opt.e);
  addPoint(pointer.x, pointer.y);
});

// 完成绘制
document.getElementById('finish').onclick = () => {
  finishDrawing();
};

// 清理画布
document.getElementById('clear').onclick = () => {
  canvas.clear();
  clearDrawingState();
};

// 页面加载完成后自动绘制矩形
window.addEventListener('load', function () {
  // 等待 canvas 完全初始化后再绘制
  setTimeout(() => drawAutoRectangle(), 100);
});