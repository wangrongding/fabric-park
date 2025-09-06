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

  // 删除默认的顶部旋转控制点
  delete fabric.Object.prototype.controls.mtr;
  
  // 自定义右上角按钮为旋转功能
  fabric.Object.prototype.controls.tr = new fabric.Control({
    x: 0.5,
    y: -0.5,
    offsetY: 0,
    offsetX: 0,
    cursorStyle: 'pointer',
    mouseUpHandler: function(eventData, transform) {
      const target = transform.target;
      // 每次旋转90度
      const currentAngle = target.angle || 0;
      const newAngle = (currentAngle + 90) % 360;
      
      // 获取对象中心点
      const centerPoint = target.getCenterPoint();
      
      // 以中心点为基准旋转
      target.rotate(newAngle);
      
      // 确保对象中心点保持不变
      target.setPositionByOrigin(centerPoint, 'center', 'center');
      
      canvas.requestRenderAll();
      return true;
    },
    render: function(ctx, left, top, styleOverride, fabricObject) {
      const size = 24;
      const xPos = left - size / 2;
      const yPos = top - size / 2;
      
      // 绘制旋转图标背景圆形
      ctx.save();
      ctx.fillStyle = '#2c6cff';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(left, top, size / 2, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      
      // 绘制旋转箭头SVG路径
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      
      // 旋转箭头路径
      const centerX = left;
      const centerY = top;
      const radius = 6;
      
      // 绘制圆弧箭头
      ctx.arc(centerX, centerY, radius, -Math.PI * 0.8, Math.PI * 0.2);
      ctx.stroke();
      
      // 绘制箭头头部
      const arrowX = centerX + radius * Math.cos(Math.PI * 0.2);
      const arrowY = centerY + radius * Math.sin(Math.PI * 0.2);
      
      ctx.beginPath();
      ctx.moveTo(arrowX, arrowY);
      ctx.lineTo(arrowX - 4, arrowY - 2);
      ctx.lineTo(arrowX - 2, arrowY + 4);
      ctx.closePath();
      ctx.fill();
      
      ctx.restore();
    }
  });
  return canvas;
}

const canvas = initCanvas();

// 创建顶点编辑器实例
const vertexEditor = new VertexEditor(canvas);

// 创建多边形编辑器实例
const polygonEditor = new PolygonEditor(canvas, vertexEditor);

// 设置全局事件保护
vertexEditor.setupGlobalEventProtection();

let drawingPoints = [];
let tempCircles = [];
let tempLines = [];
let drawing = true;

// 创建箭头SVG对象（到时候改成你自己的 svg 即可）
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

// 将函数暴露到全局，供多边形编辑器使用
window.createArrowSVG = createArrowSVG;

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

  // 使用多边形编辑器绑定编辑事件
  polygonEditor.bindEditEvents(group);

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
  if (polygonEditor.hasPolygonInEdit()) {
    return; // 在编辑模式下，不处理绘制新多边形的点击
  }
  
  const pointer = canvas.getPointer(opt.e);
  addPoint(pointer.x, pointer.y);
});

// 监听选择变化，处理编辑模式的退出
canvas.on('selection:changed', function (e) {
  // 移除悬停点
  vertexEditor.removeHoverPoint();
  
  // 检查是否有正在编辑的多边形需要退出编辑模式
  const editingPolygon = polygonEditor.getEditingPolygon();
  if (editingPolygon && !canvas.getActiveObject()) {
    // 如果多边形正在编辑状态但没有被选中，则退出编辑模式
    polygonEditor.toggleEditMode(editingPolygon, createArrowSVG);
  }
});

// 监听对象取消选择事件
canvas.on('selection:cleared', function () {
  // 移除悬停点
  vertexEditor.removeHoverPoint();
  
  // 检查是否有正在编辑的多边形需要退出编辑模式
  polygonEditor.exitAllEditModes(createArrowSVG);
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
    polygonEditor.toggleEditMode(activeObject, createArrowSVG);
  } else if (activeObject.type === 'polygon') {
    polygonEditor.toggleEditMode(activeObject, createArrowSVG);
  } else {
    alert('请选择一个多边形对象');
  }
};

// 页面加载完成后自动绘制矩形
window.addEventListener('load', function () {
  // 等待 canvas 完全初始化后再绘制
  setTimeout(() => drawAutoRectangle(), 100);
});