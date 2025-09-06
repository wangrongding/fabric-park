// 初始化画布
function initCanvas() {
  const canvas = new fabric.Canvas('c', { 
    backgroundColor: '#fff',
    width: window.innerWidth,
    height: window.innerHeight
  });
  
  // 监听窗口大小变化
  window.addEventListener('resize', function() {
    canvas.setDimensions({
      width: window.innerWidth,
      height: window.innerHeight
    });
    canvas.renderAll();
  });
  
  return canvas;
}

const canvas = initCanvas();

// 创建顶点编辑器实例
const vertexEditor = new VertexEditor(canvas);

// 设置全局事件保护
vertexEditor.setupGlobalEventProtection();

let drawingPoints = [];
let tempCircles = [];
let tempLines = [];
let drawing = true;

// 创建箭头SVG对象
function createArrowSVG(polygon) {
  // 获取多边形的包围盒尺寸和位置
  const boundingRect = polygon.getBoundingRect();
  const width = boundingRect.width;
  const height = boundingRect.height;
  
  // 计算三角形的大小，确保它适合多边形
  const triangleSize = Math.min(width * 0.4, height * 0.4, 30); // 最大30px
  
  // 创建三角形SVG字符串
  const svgString = `
    <svg width="${triangleSize}" height="${triangleSize}" xmlns="http://www.w3.org/2000/svg">
      <polygon points="${triangleSize/2},2 2,${triangleSize-2} ${triangleSize-2},${triangleSize-2}" 
               fill="#4A90E2" 
               opacity="0.8" 
               stroke="#2c6cff" 
               stroke-width="1"/>
    </svg>`;

  // 创建fabric.js的图像对象
  return new Promise((resolve) => {
    fabric.loadSVGFromString(svgString, (objects, options) => {
      const arrow = fabric.util.groupSVGElements(objects, options);
      
      // 计算多边形的中心点
      const polyCenter = polygon.getCenterPoint();
      
      arrow.set({
        left: polyCenter.x - triangleSize / 2,
        top: polyCenter.y - triangleSize / 2,
        selectable: false,
        evented: false,
        excludeFromExport: false,
        originX: 'left',
        originY: 'top'
      });
      resolve(arrow);
    });
  });
}

// 绘制多边形
async function drawPolygon(points) {
  // 创建多边形
  const poly = new fabric.Polygon(points, {
    fill: '#eef6ff',
    stroke: '#2c6cff',
    strokeWidth: 2,
    objectCaching: false,
    transparentCorners: false,
    cornerColor: 'blue',
  });

  // 先添加到画布获取位置信息
  canvas.add(poly);
  
  // 创建箭头SVG
  const arrow = await createArrowSVG(poly);
  
  // 移除单独的多边形
  canvas.remove(poly);
  
  // 创建组合
  const group = new fabric.Group([poly, arrow], {
    objectCaching: false,
    transparentCorners: false,
    cornerColor: 'blue',
  });

  // 存储原始多边形的引用以便编辑
  group.polygon = poly;
  group.arrow = arrow;

  canvas.add(group);

  // 添加双击事件来切换编辑模式
  group.on('mousedblclick', function () {
    togglePolygonEdit(group);
  });

  // 添加失焦事件，自动关闭编辑模式
  group.on('deselected', function () {
    if (group.edit) togglePolygonEdit(group);
  });

  canvas.setActiveObject(group);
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
async function finishDrawing() {
  if (drawingPoints.length < 3) return;
  // 清理临时标记
  tempCircles.forEach(c => canvas.remove(c));
  tempLines.forEach(l => canvas.remove(l));
  tempCircles = [];
  tempLines = [];

  await drawPolygon(drawingPoints);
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
async function togglePolygonEdit(groupOrPoly) {
  // 如果传入的是多边形对象，说明是要退出编辑模式
  if (groupOrPoly.type === 'polygon' && groupOrPoly.edit) {
    const poly = groupOrPoly;
    
    // 使用顶点编辑器禁用编辑功能
    vertexEditor.disableVertexEditing(poly);
    
    // 恢复正常样式
    poly.cornerColor = 'blue';
    poly.cornerStyle = 'rect';
    poly.controls = fabric.Object.prototype.controls;
    poly.hasBorders = true;
    poly.edit = false;
    
    // 移除多边形
    canvas.remove(poly);
    
    // 重新创建箭头
    const arrow = await createArrowSVG(poly);
    
    // 创建新的组合
    const newGroup = new fabric.Group([poly, arrow], {
      objectCaching: false,
      transparentCorners: false,
      cornerColor: 'blue'
    });
    
    // 存储引用
    newGroup.polygon = poly;
    newGroup.arrow = arrow;
    
    // 重新绑定事件
    newGroup.on('mousedblclick', function () {
      togglePolygonEdit(newGroup);
    });
    
    canvas.add(newGroup);
    canvas.setActiveObject(newGroup);
    
    // 清理引用
    delete poly.originalGroup;
    
    canvas.requestRenderAll();
    return;
  }
  
  // 否则是组合对象，进入编辑模式
  const group = groupOrPoly;
  const objects = group.getObjects();
  const poly = objects.find(obj => obj.type === 'polygon');
  
  if (!poly) return;
  
  // 解组，这会自动保持对象的正确位置
  canvas.remove(group);
  group.destroy();
  
  // 重新添加多边形，fabric.js会自动处理位置变换
  canvas.add(poly);
  
  // 设置编辑样式和控制点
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
  
  poly.hasBorders = false;
  poly.edit = true;
  
  // 将编辑状态存储到多边形上
  poly.originalGroup = group;
  
  // 使用顶点编辑器启用编辑功能
  vertexEditor.enableVertexEditing(poly, polygonPositionHandler, anchorWrapper, actionHandler);
  
  canvas.setActiveObject(poly);
  canvas.requestRenderAll();
}

// 自动绘制矩形
async function drawAutoRectangle() {
  const centerX = window.innerWidth / 2;
  const centerY = window.innerHeight / 2;
  const width = 150;
  const height = 100;
  
  const rectPoints = [
    { x: centerX - width/2, y: centerY - height/2 },
    { x: centerX + width/2, y: centerY - height/2 },
    { x: centerX + width/2, y: centerY + height/2 },
    { x: centerX - width/2, y: centerY + height/2 }
  ];

  // 清理之前的绘制状态
  clearDrawingState();
  rectPoints.forEach(point => addPoint(point.x, point.y));
  await finishDrawing();
}

// ------------------------------------

// 点击画布添加点
canvas.on('mouse:down', function (opt) {
  // 检查是否有悬浮点显示，如果有则阻止失焦
  if (vertexEditor.hasHoverPoint()) {
    opt.e.preventDefault();
    opt.e.stopPropagation();
    return false;
  }
  
  // 检查是否在编辑模式下，如果是则不处理绘制点的逻辑
  const allObjects = canvas.getObjects();
  for (let obj of allObjects) {
    if (obj.type === 'polygon' && obj.edit) {
      return; // 在编辑模式下，不处理绘制新多边形的点击
    }
  }
  
  const pointer = canvas.getPointer(opt.e);
  addPoint(pointer.x, pointer.y);
});

// 监听选择变化，处理编辑模式的退出
canvas.on('selection:changed', function (e) {
  // 移除悬停点
  vertexEditor.removeHoverPoint();
  
  // 检查是否有正在编辑的多边形需要退出编辑模式
  const allObjects = canvas.getObjects();
  for (let obj of allObjects) {
    if (obj.type === 'polygon' && obj.edit && !canvas.getActiveObject()) {
      // 如果多边形正在编辑状态但没有被选中，则退出编辑模式
      togglePolygonEdit(obj);
      break;
    }
  }
});

// 监听对象取消选择事件
canvas.on('selection:cleared', function () {
  // 移除悬停点
  vertexEditor.removeHoverPoint();
  
  // 检查是否有正在编辑的多边形需要退出编辑模式
  const allObjects = canvas.getObjects();
  for (let obj of allObjects) {
    if (obj.type === 'polygon' && obj.edit) {
      // 如果多边形正在编辑状态，则退出编辑模式
      togglePolygonEdit(obj);
      break;
    }
  }
});

// 完成绘制
document.getElementById('finish').onclick = () => {
  finishDrawing();
};

// 清理画布
document.getElementById('clear').onclick = () => {
  vertexEditor.removeHoverPoint(); // 清理悬停点
  canvas.clear();
  clearDrawingState();
};

// 开启编辑点
document.getElementById('edit').onclick = () => {
  const activeObject = canvas.getActiveObject();
  if (!activeObject) return alert('请先选择一个对象');
  
  // 检查是否是多边形组合或多边形
  if (activeObject.type === 'group' && activeObject.polygon) {
    togglePolygonEdit(activeObject);
  } else if (activeObject.type === 'polygon') {
    togglePolygonEdit(activeObject);
  } else {
    alert('请选择一个多边形对象');
  }
};

// 页面加载完成后自动绘制矩形
window.addEventListener('load', function () {
  // 等待 canvas 完全初始化后再绘制
  setTimeout(() => drawAutoRectangle(), 100);
});