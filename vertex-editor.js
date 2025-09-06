// 顶点编辑器模块
// 负责处理多边形顶点的添加、悬浮点显示等功能

class VertexEditor {
  constructor(canvas) {
    this.canvas = canvas;
    this.hoverPoint = null;
  }

  // 计算点到线段的最短距离和最近点
  getClosestPointOnLine(point, lineStart, lineEnd) {
    const dx = lineEnd.x - lineStart.x;
    const dy = lineEnd.y - lineStart.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    
    if (length === 0) return lineStart;
    
    const t = Math.max(0, Math.min(1, ((point.x - lineStart.x) * dx + (point.y - lineStart.y) * dy) / (length * length)));
    
    return {
      x: lineStart.x + t * dx,
      y: lineStart.y + t * dy,
      t: t
    };
  }

  // 检查鼠标是否在多边形边缘附近
  checkMouseOnEdge(mouse, polygon) {
    const threshold = 6; // 进一步减小阈值
    const points = polygon.points;
    
    for (let i = 0; i < points.length; i++) {
      const currentPoint = points[i];
      const nextPoint = points[(i + 1) % points.length];
      
      // 将多边形坐标转换为画布坐标
      const currentCanvas = fabric.util.transformPoint(
        { x: currentPoint.x - polygon.pathOffset.x, y: currentPoint.y - polygon.pathOffset.y },
        polygon.calcTransformMatrix()
      );
      const nextCanvas = fabric.util.transformPoint(
        { x: nextPoint.x - polygon.pathOffset.x, y: nextPoint.y - polygon.pathOffset.y },
        polygon.calcTransformMatrix()
      );
      
      const closestPoint = this.getClosestPointOnLine(mouse, currentCanvas, nextCanvas);
      const distance = Math.sqrt(
        Math.pow(mouse.x - closestPoint.x, 2) + 
        Math.pow(mouse.y - closestPoint.y, 2)
      );
      
      // 更严格的条件：距离要小，且要在线段的中间部分
      if (distance <= threshold && closestPoint.t > 0.2 && closestPoint.t < 0.8) {
        // 额外检查：确保鼠标位置相对接近多边形的中心区域
        // 计算多边形的边界框
        const boundingRect = polygon.getBoundingRect();
        const isInBoundingArea = mouse.x >= boundingRect.left - threshold && 
                                mouse.x <= boundingRect.left + boundingRect.width + threshold &&
                                mouse.y >= boundingRect.top - threshold && 
                                mouse.y <= boundingRect.top + boundingRect.height + threshold;
        
        if (!isInBoundingArea) {
          continue;
        }
        
        // 将画布坐标转换回多边形本地坐标
        const localPoint = fabric.util.transformPoint(
          closestPoint,
          fabric.util.invertTransform(polygon.calcTransformMatrix())
        );
        
        return {
          edgeIndex: i,
          insertIndex: i + 1,
          canvasPoint: closestPoint,
          localPoint: {
            x: localPoint.x + polygon.pathOffset.x,
            y: localPoint.y + polygon.pathOffset.y
          }
        };
      }
    }
    
    return null;
  }

  // 显示悬停点
  showHoverPoint(point) {
    this.removeHoverPoint();
    
    this.hoverPoint = new fabric.Circle({
      left: point.x - 6,
      top: point.y - 6,
      radius: 6,
      fill: 'rgba(255, 255, 255, 0.9)',
      stroke: 'rgba(255, 0, 0, 0.8)',
      strokeWidth: 3,
      selectable: false,
      evented: false,
      excludeFromExport: true,
      shadow: {
        color: 'rgba(255, 0, 0, 0.5)',
        blur: 5,
        offsetX: 0,
        offsetY: 0
      }
    });
    
    this.canvas.add(this.hoverPoint);
    // 确保悬浮点在最顶层，使用fabric.js的最高层级方法
    this.canvas.bringToFront(this.hoverPoint);
    // 强制重新渲染以确保层级正确
    setTimeout(() => {
      if (this.hoverPoint) {
        this.canvas.bringToFront(this.hoverPoint);
        this.canvas.requestRenderAll();
      }
    }, 0);
    this.canvas.requestRenderAll();
  }

  // 移除悬停点
  removeHoverPoint() {
    if (this.hoverPoint) {
      this.canvas.remove(this.hoverPoint);
      this.hoverPoint = null;
      this.canvas.requestRenderAll();
    }
  }

  // 在指定位置插入新顶点
  insertVertexAtPosition(polygon, insertIndex, localPoint, polygonPositionHandler, anchorWrapper, actionHandler) {
    // 在指定位置插入新点
    polygon.points.splice(insertIndex, 0, localPoint);
    
    // 重新创建所有控制点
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
    
    this.canvas.requestRenderAll();
  }

  // 为多边形添加顶点编辑功能
  enableVertexEditing(polygon, polygonPositionHandler, anchorWrapper, actionHandler) {
    // 添加鼠标移动事件监听器，用于显示悬停点
    polygon.mouseMoveHandler = (opt) => {
      if (!polygon.edit) return;
      
      const pointer = this.canvas.getPointer(opt.e);
      const edgeInfo = this.checkMouseOnEdge(pointer, polygon);
      
      if (edgeInfo) {
        this.showHoverPoint(edgeInfo.canvasPoint);
        this.canvas.defaultCursor = 'copy';
        // 确保悬浮点保持在最顶层
        if (this.hoverPoint) {
          this.canvas.bringToFront(this.hoverPoint);
        }
      } else {
        this.removeHoverPoint();
        this.canvas.defaultCursor = 'default';
      }
    };
    
    // 添加鼠标点击事件监听器，用于插入新顶点
    polygon.mouseDownHandler = (opt) => {
      if (!polygon.edit) return;
      
      const pointer = this.canvas.getPointer(opt.e);
      const edgeInfo = this.checkMouseOnEdge(pointer, polygon);
      
      if (edgeInfo) {
        // 阻止所有默认行为和事件冒泡
        opt.e.preventDefault();
        opt.e.stopPropagation();
        opt.e.stopImmediatePropagation();
        
        // 插入新顶点
        this.insertVertexAtPosition(polygon, edgeInfo.insertIndex, edgeInfo.localPoint, polygonPositionHandler, anchorWrapper, actionHandler);
        
        // 移除悬停点
        this.removeHoverPoint();
        
        // 重新设置活动对象以更新控制点显示
        this.canvas.setActiveObject(polygon);
        
        // 阻止fabric.js的默认选择行为
        return false;
      }
    };
    
    // 绑定事件
    this.canvas.on('mouse:move', polygon.mouseMoveHandler);
    this.canvas.on('mouse:down', polygon.mouseDownHandler);
  }

  // 禁用顶点编辑功能
  disableVertexEditing(polygon) {
    // 移除悬停点和事件监听器
    this.removeHoverPoint();
    if (polygon.mouseMoveHandler) {
      this.canvas.off('mouse:move', polygon.mouseMoveHandler);
    }
    if (polygon.mouseDownHandler) {
      this.canvas.off('mouse:down', polygon.mouseDownHandler);
    }
  }

  // 检查是否有悬浮点显示
  hasHoverPoint() {
    return this.hoverPoint !== null;
  }

  // 为画布添加全局事件保护，防止意外失焦
  setupGlobalEventProtection() {
    // 在mouse:down之前添加一个更早的事件处理
    this.canvas.on('mouse:down:before', (opt) => {
      // 如果有悬浮点显示，说明用户想要添加顶点，阻止选择变化
      if (this.hoverPoint) {
        const pointer = this.canvas.getPointer(opt.e);
        
        // 检查是否有正在编辑的多边形
        const allObjects = this.canvas.getObjects();
        for (let obj of allObjects) {
          if (obj.type === 'polygon' && obj.edit) {
            const edgeInfo = this.checkMouseOnEdge(pointer, obj);
            if (edgeInfo) {
              // 阻止选择变化
              opt.e.preventDefault();
              opt.e.stopPropagation();
              return false;
            }
          }
        }
      }
    });
  }
}

// 导出模块
window.VertexEditor = VertexEditor;
