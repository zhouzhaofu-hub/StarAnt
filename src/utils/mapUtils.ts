/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { RobotMap, POI, ForbiddenZone, PathTopology, NavigationTask } from '../types';

// 计算欧几里得距离
export function getDistance(p1: { x: number; y: number }, p2: { x: number; y: number }): number {
  return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
}

// 检查点是否在矩形禁区内 (支持缓冲半径)
export function isPointInForbiddenZone(
  x: number,
  y: number,
  zone: ForbiddenZone,
  buffer: number = 10
): boolean {
  if (zone.type === 'rect' && zone.points.length >= 2) {
    const p1 = zone.points[0];
    const p2 = zone.points[1];
    const minX = Math.min(p1.x, p2.x) - buffer;
    const maxX = Math.max(p1.x, p2.x) + buffer;
    const minY = Math.min(p1.y, p2.y) - buffer;
    const maxY = Math.max(p1.y, p2.y) + buffer;
    return x >= minX && x <= maxX && y >= minY && y <= maxY;
  }
  // 如果是多边形，使用射线投射法 (Ray-Casting Algorithm)
  if (zone.type === 'polygon' && zone.points.length >= 3) {
    let inside = false;
    for (let i = 0, j = zone.points.length - 1; i < zone.points.length; j = i++) {
      const xi = zone.points[i].x, yi = zone.points[i].y;
      const xj = zone.points[j].x, yj = zone.points[j].y;
      
      const intersect = ((yi > y) !== (yj > y))
          && (x < (xj - xi) * (y - yi) / (yj - yi + 0.00001) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }
  return false;
}

// 检查线段是否与禁区相交 (通过高密度采样实现，非常鲁棒，对点云和复杂禁区同样适用)
export function isSegmentColliding(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  zone: ForbiddenZone,
  buffer: number = 8
): boolean {
  const steps = Math.max(10, Math.floor(getDistance(p1, p2) / 5)); // 每5像素采样一次
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const sx = p1.x + (p2.x - p1.x) * t;
    const sy = p1.y + (p2.y - p1.y) * t;
    if (isPointInForbiddenZone(sx, sy, zone, buffer)) {
      return true;
    }
  }
  return false;
}

// 基于图论 (BFS) 在 POI 拓扑图中寻找 A点 到 B点 的路径点序列
export function findTopologyPath(
  startPoiId: string,
  endPoiId: string,
  map: RobotMap
): { x: number; y: number }[] | null {
  if (startPoiId === endPoiId) {
    const poi = map.pois.find(p => p.id === startPoiId);
    return poi ? [{ x: poi.x, y: poi.y }] : null;
  }

  // 构建邻接表
  // 拓扑路径是双向的 (无向图)
  const adjacencyList: { [key: string]: { toPoiId: string; path: PathTopology; reverse: boolean }[] } = {};
  
  // 初始化所有POI节点
  map.pois.forEach(p => {
    adjacencyList[p.id] = [];
  });

  // 填入路径边
  map.paths.forEach(p => {
    if (adjacencyList[p.fromPoiId] && adjacencyList[p.toPoiId]) {
      adjacencyList[p.fromPoiId].push({ toPoiId: p.toPoiId, path: p, reverse: false });
      adjacencyList[p.toPoiId].push({ toPoiId: p.fromPoiId, path: p, reverse: true });
    }
  });

  // 广度优先搜索最短路径
  const queue: string[] = [startPoiId];
  const visited = new Set<string>([startPoiId]);
  const parentMap: { [key: string]: { fromPoiId: string; path: PathTopology; reverse: boolean } } = {};

  let found = false;
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === endPoiId) {
      found = true;
      break;
    }

    const neighbors = adjacencyList[current] || [];
    for (const edge of neighbors) {
      if (!visited.has(edge.toPoiId)) {
        visited.add(edge.toPoiId);
        parentMap[edge.toPoiId] = { fromPoiId: current, path: edge.path, reverse: edge.reverse };
        queue.push(edge.toPoiId);
      }
    }
  }

  if (!found) {
    return null; // 两点之间没有通路
  }

  // 回溯路径，还原高精度坐标点集
  const fullPoints: { x: number; y: number }[] = [];
  let curr = endPoiId;
  const pathSegments: { path: PathTopology; reverse: boolean }[] = [];

  while (curr !== startPoiId) {
    const parentEdge = parentMap[curr];
    pathSegments.unshift({ path: parentEdge.path, reverse: parentEdge.reverse });
    curr = parentEdge.fromPoiId;
  }

  // 拼接所有的细分轨迹点，消除衔接点重复
  for (let i = 0; i < pathSegments.length; i++) {
    const { path, reverse } = pathSegments[i];
    const pointsToAppend = [...path.points];
    if (reverse) {
      pointsToAppend.reverse();
    }
    
    if (i === 0) {
      fullPoints.push(...pointsToAppend);
    } else {
      // 避免重复加入连接POI坐标
      fullPoints.push(...pointsToAppend.slice(1));
    }
  }

  return fullPoints;
}

// 校验特定导航任务的有效性
export interface ValidationResult {
  isValid: boolean;
  errors: string[];
}

export function validateNavigationTask(
  task: NavigationTask,
  map: RobotMap
): ValidationResult {
  const errors: string[] = [];
  
  if (!task.poiSequence || task.poiSequence.length < 2) {
    errors.push('任务至少包含2个或以上的任务点序列。');
    return { isValid: false, errors };
  }

  // 1. 检查所有 POI 是否存在于当前地图中
  const missingPois: string[] = [];
  task.poiSequence.forEach(poiId => {
    const exists = map.pois.some(p => p.id === poiId);
    if (!exists) {
      const matchByName = map.pois.find(p => p.name === poiId); // 支持跨地图同名匹配
      if (!matchByName) {
        errors.push(`任务点 [ID/名称: ${poiId}] 在当前激活的地图中不存在。`);
      }
    }
  });

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  // 2. 检查相邻 POI 之间是否连通 (是否有拓扑路径)
  for (let i = 0; i < task.poiSequence.length - 1; i++) {
    const currentId = task.poiSequence[i];
    const nextId = task.poiSequence[i + 1];
    
    // 如果是跨地图同名匹配，找到当前地图的对应 ID
    const actualCurrentId = map.pois.find(p => p.id === currentId || p.name === currentId)?.id || currentId;
    const actualNextId = map.pois.find(p => p.id === nextId || p.name === nextId)?.id || nextId;

    const route = findTopologyPath(actualCurrentId, actualNextId, map);
    if (!route) {
      const p1 = map.pois.find(p => p.id === actualCurrentId);
      const p2 = map.pois.find(p => p.id === actualNextId);
      errors.push(`点位 [${p1?.name || actualCurrentId}] 与 [${p2?.name || actualNextId}] 之间未连接拓扑路径，无法规划路线。`);
    } else {
      // 3. 检查规划的线段路径是否穿过禁区
      for (let j = 0; j < route.length - 1; j++) {
        const segStart = route[j];
        const segEnd = route[j + 1];
        
        for (const zone of map.forbiddenZones || []) {
          if (isSegmentColliding(segStart, segEnd, zone)) {
            errors.push(`规划路径段 (坐标: ${Math.round(segStart.x)},${Math.round(segStart.y)} -> ${Math.round(segEnd.x)},${Math.round(segEnd.y)}) 穿过了安全禁区 [${zone.name}]！请重新配置路径或调整禁区。`);
          }
        }
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

// 导出地图 JSON
export function exportMapToJSON(map: RobotMap): string {
  return JSON.stringify(map, null, 2);
}

// 导入地图 JSON
export function importMapFromJSON(jsonStr: string): RobotMap {
  const parsed = JSON.parse(jsonStr);
  if (!parsed.id || !parsed.name || !Array.isArray(parsed.pois) || !Array.isArray(parsed.paths)) {
    throw new Error('地图文件格式不合法，缺少必需的拓扑属性 (id, name, pois, paths)。');
  }
  return parsed as RobotMap;
}
