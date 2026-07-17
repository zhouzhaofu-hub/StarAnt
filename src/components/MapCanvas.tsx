/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MapPin, Ban, RotateCw, AlertTriangle, Eye, Trash2, ShieldAlert } from 'lucide-react';
import { RobotMap, POI, ForbiddenZone, PathTopology, RobotTelemetry, RobotStatus } from '../types';
import { getDistance, isPointInForbiddenZone, isSegmentColliding } from '../utils/mapUtils';

interface MapCanvasProps {
  map: RobotMap;
  telemetry: RobotTelemetry;
  editMode: 'select' | 'add-poi' | 'draw-path' | 'forbidden' | 'obstacle';
  onMapUpdate: (updatedMap: RobotMap) => void;
  onSelectPOI: (poi: POI | null) => void;
  selectedPOIId: string | null;
  obstacles: { x: number; y: number; radius: number; id: string }[];
  onObstaclesUpdate: (obs: { x: number; y: number; radius: number; id: string }[]) => void;
  showLidar: boolean;
}

export default function MapCanvas({
  map,
  telemetry,
  editMode,
  onMapUpdate,
  onSelectPOI,
  selectedPOIId,
  obstacles,
  onObstaclesUpdate,
  showLidar
}: MapCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggedPOI, setDraggedPOI] = useState<string | null>(null);
  const [rotatingPOI, setRotatingPOI] = useState<string | null>(null);
  const [draggedZone, setDraggedZone] = useState<{ id: string; pointIndex: number } | null>(null);
  const [pathStartPoi, setPathStartPoi] = useState<string | null>(null);
  const [tempPathEnd, setTempPathEnd] = useState<{ x: number; y: number } | null>(null);
  const [tempZoneStart, setTempZoneStart] = useState<{ x: number; y: number } | null>(null);
  const [tempZoneCurrent, setTempZoneCurrent] = useState<{ x: number; y: number } | null>(null);

  // 获取SVG局部坐标
  const getSVGCoords = (e: React.MouseEvent<SVGSVGElement>): { x: number; y: number } => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = map.width / rect.width;
    const scaleY = map.height / rect.height;
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY)
    };
  };

  // 鼠标按下事件
  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    const coords = getSVGCoords(e);

    if (editMode === 'add-poi') {
      // 触发新增 POI
      const newPoiId = `poi-${Date.now()}`;
      const isFirst = map.pois.length === 0;
      const newPoi: POI = {
        id: newPoiId,
        name: isFirst ? 'A-起始待机点' : `任务点-${map.pois.length + 1}`,
        x: coords.x,
        y: coords.y,
        yaw: 0,
        isStandbyPoint: isFirst,
        speechBefore: '跟随我，正在前往下一个目标。',
        speechAfter: '我们已经到达预定展示位。',
        delayAfter: 5
      };

      const updatedMap = {
        ...map,
        pois: [...map.pois, newPoi]
      };
      onMapUpdate(updatedMap);
      onSelectPOI(newPoi);
    } else if (editMode === 'forbidden') {
      // 新建禁区
      setTempZoneStart(coords);
      setTempZoneCurrent(coords);
    } else if (editMode === 'obstacle') {
      // 放置临时物理障碍物
      const newObs = {
        id: `obs-${Date.now()}`,
        x: coords.x,
        y: coords.y,
        radius: 18
      };
      onObstaclesUpdate([...obstacles, newObs]);
    }
  };

  // 鼠标移动事件
  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const coords = getSVGCoords(e);

    // 1. 拖拽 POI 位置
    if (draggedPOI && editMode === 'select') {
      const updatedPois = map.pois.map(p => {
        if (p.id === draggedPOI) {
          // 如果移动了待机点，且有其他连线需要更新
          return { ...p, x: coords.x, y: coords.y };
        }
        return p;
      });

      // 同步更新与其相连的路径起止点
      const updatedPaths = map.paths.map(path => {
        let updatedPoints = [...path.points];
        if (path.fromPoiId === draggedPOI) {
          updatedPoints[0] = { x: coords.x, y: coords.y };
        }
        if (path.toPoiId === draggedPOI) {
          updatedPoints[updatedPoints.length - 1] = { x: coords.x, y: coords.y };
        }
        return { ...path, points: updatedPoints };
      });

      onMapUpdate({ ...map, pois: updatedPois, paths: updatedPaths });
    }

    // 2. 旋转 POI 朝向
    else if (rotatingPOI && editMode === 'select') {
      const poi = map.pois.find(p => p.id === rotatingPOI);
      if (poi) {
        const dx = coords.x - poi.x;
        const dy = coords.y - poi.y;
        let angle = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
        if (angle < 0) angle += 360;

        const updatedPois = map.pois.map(p => {
          if (p.id === rotatingPOI) {
            return { ...p, yaw: angle };
          }
          return p;
        });
        onMapUpdate({ ...map, pois: updatedPois });
      }
    }

    // 3. 拖拽禁区顶点
    else if (draggedZone && editMode === 'select') {
      const { id, pointIndex } = draggedZone;
      const updatedZones = map.forbiddenZones.map(z => {
        if (z.id === id) {
          const newPoints = [...z.points];
          newPoints[pointIndex] = coords;
          return { ...z, points: newPoints };
        }
        return z;
      });
      onMapUpdate({ ...map, forbiddenZones: updatedZones });
    }

    // 4. 画线模式连接 POI
    else if (pathStartPoi && editMode === 'draw-path') {
      setTempPathEnd(coords);
    }

    // 5. 绘制临时矩形禁区
    else if (tempZoneStart && editMode === 'forbidden') {
      setTempZoneCurrent(coords);
    }
  };

  // 鼠标弹起事件
  const handleMouseUp = () => {
    setDraggedPOI(null);
    setRotatingPOI(null);
    setDraggedZone(null);

    // 完成禁区绘制
    if (tempZoneStart && tempZoneCurrent && editMode === 'forbidden') {
      // 距离太小不创建
      const dist = getDistance(tempZoneStart, tempZoneCurrent);
      if (dist > 15) {
        const newZone: ForbiddenZone = {
          id: `zone-${Date.now()}`,
          name: `安全禁区-${map.forbiddenZones.length + 1}`,
          type: 'rect',
          points: [
            { x: tempZoneStart.x, y: tempZoneStart.y },
            { x: tempZoneCurrent.x, y: tempZoneCurrent.y }
          ]
        };
        onMapUpdate({
          ...map,
          forbiddenZones: [...map.forbiddenZones, newZone]
        });
      }
      setTempZoneStart(null);
      setTempZoneCurrent(null);
    }

    // 清理画线临时状态
    setTempPathEnd(null);
  };

  // 点位点击
  const handlePoiClick = (poi: POI, e: React.MouseEvent) => {
    e.stopPropagation();
    onSelectPOI(poi);

    if (editMode === 'draw-path') {
      if (!pathStartPoi) {
        setPathStartPoi(poi.id);
      } else if (pathStartPoi !== poi.id) {
        // 创建新路径连接
        const pathExists = map.paths.some(
          p => (p.fromPoiId === pathStartPoi && p.toPoiId === poi.id) ||
               (p.fromPoiId === poi.id && p.toPoiId === pathStartPoi)
        );

        if (!pathExists) {
          const startPoi = map.pois.find(p => p.id === pathStartPoi)!;
          // 生成包含中折线的关键点列表 (默认直连)
          const newPath: PathTopology = {
            id: `path-${Date.now()}`,
            fromPoiId: pathStartPoi,
            toPoiId: poi.id,
            points: [
              { x: startPoi.x, y: startPoi.y },
              { x: poi.x, y: poi.y }
            ]
          };

          onMapUpdate({
            ...map,
            paths: [...map.paths, newPath]
          });
        }
        setPathStartPoi(null);
      }
    }
  };

  // 删除禁区
  const handleDeleteZone = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onMapUpdate({
      ...map,
      forbiddenZones: map.forbiddenZones.filter(z => z.id !== id)
    });
  };

  // 清空障碍物
  const handleClearObstacles = () => {
    onObstaclesUpdate([]);
  };

  // 移除单独障碍物
  const handleRemoveObstacle = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onObstaclesUpdate(obstacles.filter(o => o.id !== id));
  };

  // 渲染网格背景
  const renderGrid = () => {
    const lines = [];
    const step = 25; // 25像素一格
    for (let x = 0; x < map.width; x += step) {
      lines.push(<line key={`x-${x}`} x1={x} y1={0} x2={x} y2={map.height} stroke="rgba(148, 163, 184, 0.05)" strokeWidth="1" />);
    }
    for (let y = 0; y < map.height; y += step) {
      lines.push(<line key={`y-${y}`} x1={0} y1={y} x2={map.width} y2={y} stroke="rgba(148, 163, 184, 0.05)" strokeWidth="1" />);
    }
    return <g id="grid-background">{lines}</g>;
  };

  return (
    <div className="relative w-full overflow-hidden bg-[#0b0f19] border border-slate-700 rounded-xl shadow-2xl select-none" id="stellar-map-viewport">
      {/* 顶部工具状态指示 */}
      <div className="absolute top-3 left-4 right-4 z-10 flex flex-wrap gap-2 justify-between items-center pointer-events-none">
        <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-800/95 backdrop-blur-md rounded-full border border-slate-700 shadow-lg text-xs font-medium text-blue-400">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
          </span>
          {editMode === 'select' && '编辑模式: 选择 / 拖拽点位'}
          {editMode === 'add-poi' && '编辑模式: 单击地图放置新任务点'}
          {editMode === 'draw-path' && '编辑模式: 依次点击两个点位连线拓扑'}
          {editMode === 'forbidden' && '编辑模式: 按下并拖拽绘制多边形禁区'}
          {editMode === 'obstacle' && '仿真模式: 点击放置物理障碍物 (测试自动避障)'}
        </div>

        <div className="flex gap-2 pointer-events-auto">
          {obstacles.length > 0 && (
            <button
              onClick={handleClearObstacles}
              className="px-3 py-1 bg-rose-950/90 text-rose-400 hover:bg-rose-900/90 border border-rose-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow"
            >
              <Trash2 className="w-3.5 h-3.5" />
              清除测试障碍物 ({obstacles.length})
            </button>
          )}
        </div>
      </div>

      {/* 警报浮层：雷达探测避障 */}
      {telemetry.obstacleDetected && (
        <div className="absolute bottom-4 left-4 z-10 animate-pulse bg-rose-950/90 text-rose-200 border border-rose-800 px-4 py-2 rounded-lg shadow-xl text-xs flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-500" />
          <div>
            <p className="font-bold">LIDAR 激光避障介入</p>
            <p className="text-[10px] text-rose-400">检测到前方 0.8 米处有障碍物，自主刹停避让</p>
          </div>
        </div>
      )}

      {/* 地图核心画布 */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${map.width} ${map.height}`}
        className="w-full h-auto cursor-crosshair aspect-[900/550]"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        id="navigation-map-canvas"
      >
        {/* 1. 科技风格栅格系统 */}
        {renderGrid()}

        {/* 2. 地图建筑物理边界墙体示意 */}
        <g id="map-structures" opacity="0.18">
          <rect x={10} y={10} width={map.width - 20} height={map.height - 20} fill="none" stroke="#3b82f6" strokeWidth={3} />
          {/* 中间假墙柱体 */}
          <rect x={200} y={200} width={80} height={120} fill="#3b82f6" />
          <rect x={600} y={250} width={100} height={40} fill="#3b82f6" />
        </g>

        {/* 3. 绘制禁区 (Forbidden Zones) */}
        <g id="forbidden-zones-group">
          {map.forbiddenZones.map(zone => {
            if (zone.type === 'rect' && zone.points.length >= 2) {
              const x = Math.min(zone.points[0].x, zone.points[1].x);
              const y = Math.min(zone.points[0].y, zone.points[1].y);
              const w = Math.abs(zone.points[0].x - zone.points[1].x);
              const h = Math.abs(zone.points[0].y - zone.points[1].y);

              return (
                <g key={zone.id}>
                  {/* 半透明红底 */}
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill="url(#forbidden-pattern)"
                    stroke="#ef4444"
                    strokeWidth="1.5"
                    strokeDasharray="4 2"
                    className="transition hover:fill-rose-500/20"
                  />
                  {/* 禁区名称 */}
                  <text
                    x={x + w / 2}
                    y={y + h / 2 + 4}
                    fill="#fecdd3"
                    fontSize="10"
                    fontWeight="bold"
                    textAnchor="middle"
                    className="pointer-events-none select-none drop-shadow"
                  >
                    🚫 {zone.name}
                  </text>
                  {/* 右上角删除按钮 */}
                  {editMode === 'select' && (
                    <foreignObject x={x + w - 18} y={y + 2} width="16" height="16">
                      <button
                        onClick={(e) => handleDeleteZone(zone.id, e)}
                        className="w-4 h-4 bg-rose-600 hover:bg-rose-700 text-white rounded-full flex items-center justify-center p-0 border border-rose-400 transition"
                        title="删除禁区"
                      >
                        <span className="text-[9px] font-bold leading-none">×</span>
                      </button>
                    </foreignObject>
                  )}
                </g>
              );
            }
            return null;
          })}
        </g>

        {/* 3.5 临时绘制的禁区 */}
        {tempZoneStart && tempZoneCurrent && (
          <rect
            x={Math.min(tempZoneStart.x, tempZoneCurrent.x)}
            y={Math.min(tempZoneStart.y, tempZoneCurrent.y)}
            width={Math.abs(tempZoneStart.x - tempZoneCurrent.x)}
            height={Math.abs(tempZoneStart.y - tempZoneCurrent.y)}
            fill="rgba(239, 68, 68, 0.2)"
            stroke="#ef4444"
            strokeWidth="1"
            strokeDasharray="4 2"
          />
        )}

        {/* 4. 绘制路径拓扑拓扑关系 (Paths) */}
        <g id="paths-topology-group">
          {map.paths.map(path => {
            const startPoi = map.pois.find(p => p.id === path.fromPoiId);
            const endPoi = map.pois.find(p => p.id === path.toPoiId);
            if (!startPoi || !endPoi) return null;

            // 检查该段路径是否和禁区发生碰撞，如果碰撞则爆红
            let isColliding = false;
            for (const zone of map.forbiddenZones) {
              if (isSegmentColliding(startPoi, endPoi, zone)) {
                isColliding = true;
                break;
              }
            }

            return (
              <g key={path.id}>
                {/* 连线背景阴影 */}
                <line
                  x1={startPoi.x}
                  y1={startPoi.y}
                  x2={endPoi.x}
                  y2={endPoi.y}
                  stroke={isColliding ? '#ef4444' : '#3b82f6'}
                  strokeWidth="4"
                  opacity="0.15"
                />
                {/* 拓扑路线 */}
                <line
                  x1={startPoi.x}
                  y1={startPoi.y}
                  x2={endPoi.x}
                  y2={endPoi.y}
                  stroke={isColliding ? '#ef4444' : '#60a5fa'}
                  strokeWidth="1.5"
                  strokeDasharray={isColliding ? '4 4' : 'none'}
                  className={isColliding ? 'animate-[pulse_1.5s_infinite]' : ''}
                />
              </g>
            );
          })}

          {/* 绘制临时的划线连接 */}
          {pathStartPoi && tempPathEnd && (
            <line
              x1={map.pois.find(p => p.id === pathStartPoi)?.x || 0}
              y1={map.pois.find(p => p.id === pathStartPoi)?.y || 0}
              x2={tempPathEnd.x}
              y2={tempPathEnd.y}
              stroke="#60a5fa"
              strokeWidth="1.5"
              strokeDasharray="5 5"
            />
          )}
        </g>

        {/* 5. 模拟物理障碍物 (Simulation Obstacles) */}
        <g id="dynamic-obstacles-group">
          {obstacles.map(obs => (
            <g key={obs.id}>
              {/* 危险警告脉冲环 */}
              <circle
                cx={obs.x}
                cy={obs.y}
                r={obs.radius + 6}
                fill="none"
                stroke="#f43f5e"
                strokeWidth="1"
                className="animate-ping"
                opacity="0.4"
              />
              {/* 障碍物核心 */}
              <circle
                cx={obs.x}
                cy={obs.y}
                r={obs.radius}
                fill="url(#obstacle-pattern)"
                stroke="#f43f5e"
                strokeWidth="2"
              />
              {/* 障碍物符号 */}
              <text
                x={obs.x}
                y={obs.y + 4}
                fill="#ffe4e6"
                fontSize="12"
                fontWeight="bold"
                textAnchor="middle"
                className="pointer-events-none select-none"
              >
                ⚠️
              </text>
              {/* 删除障碍物微按钮 */}
              <foreignObject x={obs.x + 8} y={obs.y - 18} width="14" height="14">
                <button
                  onClick={(e) => handleRemoveObstacle(obs.id, e)}
                  className="w-3.5 h-3.5 bg-slate-900 text-rose-400 hover:text-rose-200 border border-rose-800 rounded-full flex items-center justify-center p-0 shadow"
                >
                  <span className="text-[8px]">×</span>
                </button>
              </foreignObject>
            </g>
          ))}
        </g>

        {/* 6. 机器人传感器激光雷达可视化 (Lidar Range & Scan) */}
        {showLidar && telemetry.status !== RobotStatus.ERROR && (
          <g id="robot-lidar-scanning" className="pointer-events-none">
            {/* 激光雷达反射线束 */}
            {telemetry.laserScan.map((scan, index) => {
              const rad = ((telemetry.yaw + scan.angle) * Math.PI) / 180;
              const laserX = telemetry.x + scan.range * Math.cos(rad);
              const laserY = telemetry.y + scan.range * Math.sin(rad);
              const hitObstacle = scan.range < 85; // 激光打断指示

              return (
                <line
                  key={`laser-${index}`}
                  x1={telemetry.x}
                  y1={telemetry.y}
                  x2={laserX}
                  y2={laserY}
                  stroke={hitObstacle ? 'rgba(244, 63, 94, 0.4)' : 'rgba(52, 211, 153, 0.15)'}
                  strokeWidth="1"
                />
              );
            })}

            {/* 激光头传感器旋转指示环 */}
            <circle
              cx={telemetry.x}
              cy={telemetry.y}
              r="28"
              fill="none"
              stroke="rgba(16, 185, 129, 0.15)"
              strokeWidth="1.5"
              strokeDasharray="4 6"
              className="animate-[spin_6s_linear_infinite]"
            />
          </g>
        )}

        {/* 7. 绘制任务点 Beacon 按钮 (POI Beacons) */}
        <g id="poi-beacons-group">
          {map.pois.map(poi => {
            const isSelected = selectedPOIId === poi.id;
            const isStandby = poi.isStandbyPoint;

            return (
              <g
                key={poi.id}
                transform={`translate(${poi.x}, ${poi.y})`}
                onClick={(e) => handlePoiClick(poi, e)}
                className="cursor-pointer"
              >
                {/* 选中状态发光外圈 */}
                {isSelected && (
                  <circle
                    r="20"
                    fill="none"
                    stroke="#60a5fa"
                    strokeWidth="1.5"
                    className="animate-pulse"
                  />
                )}

                {/* 待机点特定环形 */}
                {isStandby ? (
                  <circle
                    r="14"
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="2.5"
                    strokeDasharray="4 2"
                    className="animate-[spin_20s_linear_infinite]"
                  />
                ) : (
                  <circle
                    r="12"
                    fill="none"
                    stroke={isSelected ? '#3b82f6' : '#475569'}
                    strokeWidth="1.5"
                    opacity="0.7"
                  />
                )}

                {/* 点位核心珠 */}
                <circle
                  r="8"
                  fill={isStandby ? '#f59e0b' : (isSelected ? '#3b82f6' : '#3b82f6')}
                  className="transition hover:scale-125"
                  onMouseDown={(e) => {
                    if (editMode === 'select') {
                      e.stopPropagation();
                      setDraggedPOI(poi.id);
                    }
                  }}
                />

                {/* 方向角 Yaw 箭头指针 (仅选择模式下或选中时显示) */}
                {(editMode === 'select' || isSelected) && (
                  <g transform={`rotate(${poi.yaw})`}>
                    {/* 指向箭头 */}
                    <line
                      x1="0"
                      y1="0"
                      x2="18"
                      y2="0"
                      stroke={isStandby ? '#f59e0b' : '#60a5fa'}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <polygon
                      points="18,-4 25,0 18,4"
                      fill={isStandby ? '#f59e0b' : '#60a5fa'}
                    />

                    {/* 旋转操纵滑柄 */}
                    {editMode === 'select' && (
                      <circle
                        cx="25"
                        cy="0"
                        r="5"
                        fill="#38bdf8"
                        stroke="#ffffff"
                        strokeWidth="1"
                        className="cursor-alias hover:scale-125 transition"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setRotatingPOI(poi.id);
                        }}
                        title="拖拽改变机器人在该点位的驻停朝向"
                      />
                    )}
                  </g>
                )}

                {/* 任务点标签文字 */}
                <text
                  x="0"
                  y="-18"
                  fill={isStandby ? '#fef08a' : (isSelected ? '#93c5fd' : '#94a3b8')}
                  fontSize="11"
                  fontWeight={isSelected ? 'bold' : 'normal'}
                  textAnchor="middle"
                  className="pointer-events-none font-sans drop-shadow-md select-none bg-slate-900"
                >
                  {poi.name}
                </text>
              </g>
            );
          })}
        </g>

        {/* 8. 机器人实体仿真节点 (The Autonomous Robot) */}
        {telemetry.isLocalized && (
          <g transform={`translate(${telemetry.x}, ${telemetry.y})`}>
            {/* 定位成功绿色发光呼吸晕 */}
            <circle
              r="24"
              fill="none"
              stroke={telemetry.status === RobotStatus.ERROR ? '#ef4444' : '#3b82f6'}
              strokeWidth="1.5"
              opacity="0.3"
              className="animate-ping"
            />

            {/* 机器人底盘投影 */}
            <circle
              r="15"
              fill="rgba(15, 23, 42, 0.9)"
              stroke={telemetry.status === RobotStatus.ERROR ? '#ef4444' : '#3b82f6'}
              strokeWidth="2.5"
              className="drop-shadow-lg"
            />

            {/* 双轨迹车轮模型 (加深拟真度) */}
            <rect x="-17" y="-6" width="4" height="12" fill="#475569" rx="1" />
            <rect x="13" y="-6" width="4" height="12" fill="#475569" rx="1" />

            {/* 机器人雷达转轴中心 */}
            <circle r="5" fill="#334155" />
            <circle r="2.5" fill="#3b82f6" />

            {/* 机器人本体朝向 Yaw 延长探针线 */}
            <g transform={`rotate(${telemetry.yaw})`}>
              <line
                x1="0"
                y1="0"
                x2="22"
                y2="0"
                stroke="#3b82f6"
                strokeWidth="2"
                strokeDasharray="2 2"
              />
              <polygon
                points="20,-3 26,0 20,3"
                fill="#3b82f6"
              />
            </g>

            {/* 机器人上方交互播报微缩泡泡 */}
            {telemetry.currentActionText && (
              <foreignObject x="-75" y="-55" width="150" height="32" className="pointer-events-none">
                <div className="bg-slate-900/95 border border-blue-500/50 text-blue-300 text-[9px] py-1 px-1.5 rounded shadow-lg text-center font-medium truncate">
                  📢 {telemetry.currentActionText}
                </div>
              </foreignObject>
            )}
          </g>
        )}

        {/* 声明公用SVG纹理滤镜 */}
        <defs>
          {/* 斜线红黄相间 禁区警告图案 */}
          <pattern id="forbidden-pattern" width="10" height="10" patternUnits="userSpaceOnUse">
            <line x1="0" y1="10" x2="10" y2="0" stroke="rgba(239, 68, 68, 0.25)" strokeWidth="3" />
            <rect width="10" height="10" fill="rgba(244, 63, 94, 0.08)" />
          </pattern>

          {/* 障碍物黑黄斜纹警告图案 */}
          <pattern id="obstacle-pattern" width="8" height="8" patternUnits="userSpaceOnUse">
            <line x1="0" y1="8" x2="8" y2="0" stroke="#f43f5e" strokeWidth="2.5" />
            <rect width="8" height="8" fill="#1e1b4b" />
          </pattern>
        </defs>
      </svg>

      {/* 底部坐标标尺尺标信息 */}
      <div className="px-4 py-2 bg-slate-800 border-t border-slate-750 text-[10px] text-slate-400 flex justify-between items-center font-mono">
        <div className="flex gap-4">
          <span>分辨率: 1米 = {map.gridResolution}像素</span>
          <span>最大速度限制: 1.0 m/s</span>
          <span>定位状态: {telemetry.isLocalized ? '🟢 完美定位中 (待命点校准)' : '🔴 未校准 (请至待机点进行定位初始化)'}</span>
        </div>
        <div className="flex gap-2">
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-blue-500 rounded-sm inline-block"></span> 任务路径</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-rose-500 rounded-sm inline-block"></span> 安全禁区</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-amber-500 rounded-sm inline-block"></span> 待机点</span>
        </div>
      </div>
    </div>
  );
}
