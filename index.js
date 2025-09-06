const canvas = new fabric.Canvas('c', { backgroundColor: '#fff' });

let drawingPoints = [];
let tempCircles = [];
let tempLines = [];
let drawing = true;

// 绘制多边形
function drawPolygon(points) {
  const poly = new fabric.Polygon(points, {
    fill: '#eef6ff',
    stroke: '#2c6cff',
    strokeWidth: 2,
    objectCaching: false,
    transparentCorners: false,
    cornerColor: 'blue',
  });

  canvas.add(poly);

  // 添加双击事件来切换编辑模式
  poly.on('mousedblclick', function () {
    togglePolygonEdit(poly);
  });

  // 添加失焦事件，自动关闭编辑模式
  poly.on('deselected', function () {
    if (poly.edit) togglePolygonEdit(poly);
  });

  canvas.setActiveObject(poly);
  canvas.requestRenderAll();
}

// 添加单个点到画布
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

// 完成多边形绘制
function finishDrawing() {
  if (drawingPoints.length < 3) return;
  // 清理临时标记
  tempCircles.forEach(c => canvas.remove(c));
  tempLines.forEach(l => canvas.remove(l));
  tempCircles = [];
  tempLines = [];

  drawPolygon(drawingPoints);
  drawingPoints = [];
  drawing = false;
}

// 清理绘制状态
function clearDrawingState() {
  drawingPoints = [];
  tempCircles.forEach(c => canvas.remove(c));
  tempLines.forEach(l => canvas.remove(l));
  tempCircles = [];
  tempLines = [];
  drawing = true;
}

// 获取多边形控制点位置
function polygonPositionHandler(dim, finalMatrix, fabricObject) {
  const x = (fabricObject.points[this.pointIndex].x - fabricObject.pathOffset.x);
  const y = (fabricObject.points[this.pointIndex].y - fabricObject.pathOffset.y);
  return fabric.util.transformPoint(
    { x: x, y: y },
    fabric.util.multiplyTransformMatrices(
      fabricObject.canvas.viewportTransform,
      fabricObject.calcTransformMatrix()
    )
  );
}

// 获取对象包含边框的尺寸
function getObjectSizeWithStroke(object) {
  const stroke = new fabric.Point(
    object.strokeUniform ? 1 / object.scaleX : 1,
    object.strokeUniform ? 1 / object.scaleY : 1
  ).multiply(object.strokeWidth);
  return new fabric.Point(object.width + stroke.x, object.height + stroke.y);
}

// 处理控制点拖拽动作
function actionHandler(eventData, transform, x, y) {
  const polygon = transform.target;
  const currentControl = polygon.controls[polygon.__corner];

  // 如果控制点不存在（可能已被删除），直接返回
  if (!currentControl) return true;

  const mouseLocalPosition = polygon.toLocalPoint(new fabric.Point(x, y), 'center', 'center');
  const polygonBaseSize = getObjectSizeWithStroke(polygon);
  const size = polygon._getTransformedDimensions(0, 0);
  const finalPointPosition = {
    x: mouseLocalPosition.x * polygonBaseSize.x / size.x + polygon.pathOffset.x,
    y: mouseLocalPosition.y * polygonBaseSize.y / size.y + polygon.pathOffset.y
  };

  const currentIndex = currentControl.pointIndex;
  const mergeThreshold = 15; // 合并阈值，像素距离

  // 检查是否与其他点足够接近以进行合并
  let mergeWithIndex = -1;
  let minDistance = Infinity;

  for (let i = 0; i < polygon.points.length; i++) {
    if (i === currentIndex) continue; // 跳过当前点

    const otherPoint = polygon.points[i];
    const distance = Math.sqrt(
      Math.pow(finalPointPosition.x - otherPoint.x, 2) +
      Math.pow(finalPointPosition.y - otherPoint.y, 2)
    );

    if (distance < mergeThreshold && distance < minDistance) {
      minDistance = distance;
      mergeWithIndex = i;
    }
  }

  if (mergeWithIndex !== -1 && polygon.points.length > 3) {
    // 直接删除正在拖拽的点，目标点和其他点位置都不变
    polygon.points.splice(currentIndex, 1);

    // 重新创建控制点
    const lastControl = polygon.points.length - 1;
    polygon.controls = {};

    for (let i = 0; i < polygon.points.length; i++) {
      polygon.controls['p' + i] = new fabric.Control({
        positionHandler: polygonPositionHandler,
        actionHandler: anchorWrapper(i > 0 ? i - 1 : lastControl, actionHandler),
        actionName: 'modifyPolygon',
        pointIndex: i
      });
    }

    // 清除当前激活的控制点，因为它已经被删除了
    polygon.__corner = null;

  } else {
    // 正常更新点位置
    polygon.points[currentIndex] = finalPointPosition;
  }

  return true;
}

// 锚点包装器，保持对象位置稳定
function anchorWrapper(anchorIndex, fn) {
  return function (eventData, transform, x, y) {
    const fabricObject = transform.target;
    const absolutePoint = fabric.util.transformPoint({
      x: (fabricObject.points[anchorIndex].x - fabricObject.pathOffset.x),
      y: (fabricObject.points[anchorIndex].y - fabricObject.pathOffset.y),
    }, fabricObject.calcTransformMatrix());
    const actionPerformed = fn(eventData, transform, x, y);
    const newDim = fabricObject._setPositionDimensions({});
    const polygonBaseSize = getObjectSizeWithStroke(fabricObject);
    const newX = (fabricObject.points[anchorIndex].x - fabricObject.pathOffset.x) / polygonBaseSize.x;
    const newY = (fabricObject.points[anchorIndex].y - fabricObject.pathOffset.y) / polygonBaseSize.y;
    fabricObject.setPositionByOrigin(absolutePoint, newX + 0.5, newY + 0.5);
    return actionPerformed;
  }
}

// 切换多边形编辑模式
function togglePolygonEdit(poly) {
  poly.edit = !poly.edit;
  if (poly.edit) {
    const lastControl = poly.points.length - 1;
    poly.cornerStyle = 'circle';
    poly.cornerColor = 'rgba(255,0,0,0.8)';
    poly.controls = poly.points.reduce(function (acc, point, index) {
      acc['p' + index] = new fabric.Control({
        positionHandler: polygonPositionHandler,
        actionHandler: anchorWrapper(index > 0 ? index - 1 : lastControl, actionHandler),
        actionName: 'modifyPolygon',
        pointIndex: index
      });
      return acc;
    }, {});
  } else {
    poly.cornerColor = 'blue';
    poly.cornerStyle = 'rect';
    poly.controls = fabric.Object.prototype.controls;
  }
  poly.hasBorders = !poly.edit;
  canvas.requestRenderAll();
}

// 自动绘制矩形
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

// 开启编辑点
document.getElementById('edit').onclick = () => {
  const activeObject = canvas.getActiveObject();
  if (!activeObject || activeObject && activeObject.type !== 'polygon') return alert('请先选择一个多边形对象');
  togglePolygonEdit(activeObject);
};

// 页面加载完成后自动绘制矩形
window.addEventListener('load', function () {
  // 等待 canvas 完全初始化后再绘制
  setTimeout(() => drawAutoRectangle(), 100);
});