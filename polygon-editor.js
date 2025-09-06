// 多边形编辑器模块
// 负责处理多边形的编辑模式切换、顶点控制等功能

class PolygonEditor {
  constructor(canvas, vertexEditor) {
    this.canvas = canvas;
    this.vertexEditor = vertexEditor;
  }

  // 获取多边形控制点位置
  polygonPositionHandler(dim, finalMatrix, fabricObject) {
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
  getObjectSizeWithStroke(object) {
    const stroke = new fabric.Point(
      object.strokeUniform ? 1 / object.scaleX : 1,
      object.strokeUniform ? 1 / object.scaleY : 1
    ).multiply(object.strokeWidth);
    return new fabric.Point(object.width + stroke.x, object.height + stroke.y);
  }

  // 处理控制点拖拽动作
  actionHandler(eventData, transform, x, y) {
    const polygon = transform.target;
    const currentControl = polygon.controls[polygon.__corner];

    // 如果控制点不存在（可能已被删除），直接返回
    if (!currentControl) return true;

    const mouseLocalPosition = polygon.toLocalPoint(new fabric.Point(x, y), 'center', 'center');
    const polygonBaseSize = this.getObjectSizeWithStroke(polygon);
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
      this.recreateControls(polygon);

      // 清除当前激活的控制点，因为它已经被删除了
      polygon.__corner = null;

    } else {
      // 正常更新点位置
      polygon.points[currentIndex] = finalPointPosition;
    }

    return true;
  }

  // 锚点包装器，保持对象位置稳定
  anchorWrapper(anchorIndex, fn) {
    return (eventData, transform, x, y) => {
      const fabricObject = transform.target;
      const absolutePoint = fabric.util.transformPoint({
        x: (fabricObject.points[anchorIndex].x - fabricObject.pathOffset.x),
        y: (fabricObject.points[anchorIndex].y - fabricObject.pathOffset.y),
      }, fabricObject.calcTransformMatrix());
      const actionPerformed = fn(eventData, transform, x, y);
      const newDim = fabricObject._setPositionDimensions({});
      const polygonBaseSize = this.getObjectSizeWithStroke(fabricObject);
      const newX = (fabricObject.points[anchorIndex].x - fabricObject.pathOffset.x) / polygonBaseSize.x;
      const newY = (fabricObject.points[anchorIndex].y - fabricObject.pathOffset.y) / polygonBaseSize.y;
      fabricObject.setPositionByOrigin(absolutePoint, newX + 0.5, newY + 0.5);
      return actionPerformed;
    };
  }

  // 重新创建多边形的控制点
  recreateControls(polygon) {
    const lastControl = polygon.points.length - 1;
    polygon.controls = {};

    for (let i = 0; i < polygon.points.length; i++) {
      polygon.controls['p' + i] = new fabric.Control({
        positionHandler: this.polygonPositionHandler,
        actionHandler: this.anchorWrapper(i > 0 ? i - 1 : lastControl, this.actionHandler.bind(this)),
        actionName: 'modifyPolygon',
        pointIndex: i
      });
    }
  }

  // 进入编辑模式
  enterEditMode(group) {
    const objects = group.getObjects();
    const poly = objects.find(obj => obj.type === 'polygon');
    
    if (!poly) return null;
    
    // 解组，这会自动保持对象的正确位置
    this.canvas.remove(group);
    group.destroy();
    
    // 重新添加多边形，fabric.js会自动处理位置变换
    this.canvas.add(poly);
    
    // 设置编辑样式和控制点
    const lastControl = poly.points.length - 1;
    poly.cornerStyle = 'circle';
    poly.cornerColor = 'rgba(255,0,0,0.8)';
    poly.controls = poly.points.reduce((acc, point, index) => {
      acc['p' + index] = new fabric.Control({
        positionHandler: this.polygonPositionHandler,
        actionHandler: this.anchorWrapper(index > 0 ? index - 1 : lastControl, this.actionHandler.bind(this)),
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
    this.vertexEditor.enableVertexEditing(poly, this);
    
    this.canvas.setActiveObject(poly);
    this.canvas.requestRenderAll();
    
    return poly;
  }

  // 退出编辑模式
  async exitEditMode(poly, createArrowSVG) {
    // 使用顶点编辑器禁用编辑功能
    this.vertexEditor.disableVertexEditing(poly);
    
    // 恢复正常样式
    poly.cornerColor = 'blue';
    poly.cornerStyle = 'rect';
    poly.controls = fabric.Object.prototype.controls;
    poly.hasBorders = true;
    poly.edit = false;
    
    // 移除多边形
    this.canvas.remove(poly);
    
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
    
    // 重新绑定编辑事件
    this.bindEditEvents(newGroup);
    
    this.canvas.add(newGroup);
    this.canvas.setActiveObject(newGroup);
    
    // 清理引用
    delete poly.originalGroup;
    
    this.canvas.requestRenderAll();
    
    return newGroup;
  }

  // 切换多边形编辑模式
  async toggleEditMode(groupOrPoly, createArrowSVG) {
    // 如果传入的是多边形对象，说明是要退出编辑模式
    if (groupOrPoly.type === 'polygon' && groupOrPoly.edit) {
      return await this.exitEditMode(groupOrPoly, createArrowSVG);
    }
    
    // 否则是组合对象，进入编辑模式
    return this.enterEditMode(groupOrPoly);
  }

  // 为组合对象绑定编辑事件
  bindEditEvents(group) {
    // 添加双击事件来切换编辑模式
    group.on('mousedblclick', () => {
      this.toggleEditMode(group, window.createArrowSVG);
    });

    // 添加失焦事件，自动关闭编辑模式
    group.on('deselected', () => {
      if (group.edit) this.toggleEditMode(group, window.createArrowSVG);
    });
  }

  // 检查是否有多边形正在编辑
  hasPolygonInEdit() {
    const allObjects = this.canvas.getObjects();
    return allObjects.some(obj => obj.type === 'polygon' && obj.edit);
  }

  // 获取正在编辑的多边形
  getEditingPolygon() {
    const allObjects = this.canvas.getObjects();
    return allObjects.find(obj => obj.type === 'polygon' && obj.edit);
  }

  // 退出所有编辑模式
  async exitAllEditModes(createArrowSVG) {
    const allObjects = this.canvas.getObjects();
    for (let obj of allObjects) {
      if (obj.type === 'polygon' && obj.edit) {
        await this.exitEditMode(obj, createArrowSVG);
        break;
      }
    }
  }
}

// 导出模块
window.PolygonEditor = PolygonEditor;
