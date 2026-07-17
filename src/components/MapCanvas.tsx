/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import { MapPin, AlertTriangle, ShieldAlert, Trash2 } from 'lucide-react';
import { RobotMap, POI, PathTopology, RobotTelemetry, RobotStatus } from '../types';

interface MapCanvasProps {
  map: RobotMap;
  telemetry: RobotTelemetry;
  editMode: 'select' | 'draw-path' | 'obstacle';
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
  const [pathStartPoi, setPathStartPoi] = useState<string | null>(null);
  const [tempPathEnd, setTempPathEnd] = useState<{ x: number; y: number } | null>(null);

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

    if (editMode === 'obstacle') {
      // 放置临时物理障碍物 (用于测试避障)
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

    // 1. 拖拽 POI 位置 (仅在选择模式下)
    if (draggedPOI && editMode === 'select') {
      const updatedPois = map.pois.map(p => {
        if (p.id === draggedPOI) {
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

    // 3. 画线模式连接 POI
    else if (pathStartPoi && editMode === 'draw-path') {
      setTempPathEnd(coords);
    }
  };

  // 鼠标弹起事件
  const handleMouseUp = () => {
    setDraggedPOI(null);
    setRotatingPOI(null);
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
        // 创建新路径连接 (仅允许直连点对点)
        const pathExists = map.paths.some(
          p => (p.fromPoiId === pathStartPoi && p.toPoiId === poi.id) ||
               (p.fromPoiId === poi.id && p.toPoiId === pathStartPoi)
        );

        if (!pathExists) {
          const startPoi = map.pois.find(p => p.id === pathStartPoi)!;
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
          {editMode === 'select' && '编辑模式: 选择 / 拖拽调整点位或朝向'}
          {editMode === 'draw-path' && '编辑模式: 依次点击两个任务点连线，构建拓扑航道'}
          {editMode === 'obstacle' && '仿真模式: 点击画布抛设临时障碍物 (测试底盘避障停机)'}
        </div>

        <div className="flex gap-2 pointer-events-auto">
          {obstacles.length > 0 && (
            <button
              onClick={handleClearObstacles}
              className="px-3 py-1 bg-rose-950/90 text-rose-400 hover:bg-rose-900/90 border border-rose-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              清除避障阻挡物 ({obstacles.length})
            </button>
          )}
        </div>
      </div>

      {/* 警报浮层：雷达探测避障 */}
      {telemetry.obstacleDetected && (
        <div className="absolute bottom-4 left-4 z-10 animate-pulse bg-rose-950/90 text-rose-200 border border-rose-800 px-4 py-2 rounded-lg shadow-xl text-xs flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-500" />
          <div>
            <p className="font-bold">底盘避障感应介入 (雷达停机)</p>
            <p className="text-[10px] text-rose-400">检测到前部雷达反射异常，自动刹停驻留</p>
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
        {/* 1. 栅格底图 */}
        {renderGrid()}

        {/* 2. 地图仿真建筑假墙 */}
        <g id="map-structures" opacity="0.12">
          <rect x={10} y={10} width={map.width - 20} height={map.height - 20} fill="none" stroke="#3b82f6" strokeWidth={3} />
          <rect x={220} y={220} width={80} height={110} fill="#3b82f6" />
          <rect x={580} y={280} width={100} height={40} fill="#3b82f6" />
        </g>

        {/* 3. 绘制路径拓扑 (Paths) */}
        <g id="paths-topology-group">
          {map.paths.map(path => {
            const startPoi = map.pois.find(p => p.id === path.fromPoiId);
            const endPoi = map.pois.find(p => p.id === path.toPoiId);
            if (!startPoi || !endPoi) return null;

            return (
              <g key={path.id}>
                {/* 连线阴影 */}
                <line
                  x1={startPoi.x}
                  y1={startPoi.y}
                  x2={endPoi.x}
                  y2={endPoi.y}
                  stroke="#3b82f6"
                  strokeWidth="3.5"
                  opacity="0.15"
                />
                {/* 拓扑连线 */}
                <line
                  x1={startPoi.x}
                  y1={startPoi.y}
                  x2={endPoi.x}
                  y2={endPoi.y}
                  stroke="#3b82f6"
                  strokeWidth="1.5"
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

        {/* 4. 仿真物理障碍物 (Simulation Obstacles) */}
        <g id="dynamic-obstacles-group">
          {obstacles.map(obs => (
            <g key={obs.id}>
              <circle
                cx={obs.x}
                cy={obs.y}
                r={obs.radius + 6}
                fill="none"
                stroke="#f43f5e"
                strokeWidth="1"
                className="animate-ping"
                opacity="0.3"
              />
              <circle
                cx={obs.x}
                cy={obs.y}
                r={obs.radius}
                fill="url(#obstacle-pattern)"
                stroke="#f43f5e"
                strokeWidth="2"
              />
              <text
                x={obs.x}
                y={obs.y + 4}
                fill="#ffe4e6"
                fontSize="11"
                fontWeight="bold"
                textAnchor="middle"
                className="pointer-events-none select-none"
              >
                ⚠️
              </text>
              <foreignObject x={obs.x + 8} y={obs.y - 18} width="14" height="14">
                <button
                  onClick={(e) => handleRemoveObstacle(obs.id, e)}
                  className="w-3.5 h-3.5 bg-slate-900 text-rose-400 hover:text-rose-200 border border-rose-800 rounded-full flex items-center justify-center p-0 shadow cursor-pointer"
                >
                  <span className="text-[8px]">×</span>
                </button>
              </foreignObject>
            </g>
          ))}
        </g>

        {/* 5. 机器人传感器激光雷达可视化 (Lidar Scan) */}
        {showLidar && telemetry.status !== RobotStatus.ERROR && (
          <g id="robot-lidar-scanning" className="pointer-events-none">
            {telemetry.laserScan.map((scan, index) => {
              const rad = ((telemetry.yaw + scan.angle) * Math.PI) / 180;
              const laserX = telemetry.x + scan.range * Math.cos(rad);
              const laserY = telemetry.y + scan.range * Math.sin(rad);
              const hitObstacle = scan.range < 85;

              return (
                <line
                  key={`laser-${index}`}
                  x1={telemetry.x}
                  y1={telemetry.y}
                  x2={laserX}
                  y2={laserY}
                  stroke={hitObstacle ? 'rgba(244, 63, 94, 0.4)' : 'rgba(52, 211, 153, 0.12)'}
                  strokeWidth="1"
                />
              );
            })}
            <circle
              cx={telemetry.x}
              cy={telemetry.y}
              r="24"
              fill="none"
              stroke="rgba(16, 185, 129, 0.15)"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
          </g>
        )}

        {/* 6. 任务点 Beacons */}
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
                {isSelected && (
                  <circle
                    r="18"
                    fill="none"
                    stroke="#60a5fa"
                    strokeWidth="1.5"
                    className="animate-pulse"
                  />
                )}

                {isStandby ? (
                  <circle
                    r="12"
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="2"
                    strokeDasharray="3 2"
                  />
                ) : (
                  <circle
                    r="10"
                    fill="none"
                    stroke={isSelected ? '#3b82f6' : '#475569'}
                    strokeWidth="1.2"
                    opacity="0.8"
                  />
                )}

                <circle
                  r="7"
                  fill={isStandby ? '#f59e0b' : '#3b82f6'}
                  onMouseDown={(e) => {
                    if (editMode === 'select') {
                      e.stopPropagation();
                      setDraggedPOI(poi.id);
                    }
                  }}
                />

                {(editMode === 'select' || isSelected) && (
                  <g transform={`rotate(${poi.yaw})`}>
                    <line
                      x1="0"
                      y1="0"
                      x2="16"
                      y2="0"
                      stroke={isStandby ? '#f59e0b' : '#60a5fa'}
                      strokeWidth="2"
                    />
                    <polygon
                      points="16,-3 22,0 16,3"
                      fill={isStandby ? '#f59e0b' : '#60a5fa'}
                    />
                    {editMode === 'select' && (
                      <circle
                        cx="22"
                        cy="0"
                        r="4.5"
                        fill="#38bdf8"
                        stroke="#ffffff"
                        strokeWidth="1"
                        className="cursor-alias"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setRotatingPOI(poi.id);
                        }}
                        title="旋转以调节角度"
                      />
                    )}
                  </g>
                )}

                <text
                  x="0"
                  y="-16"
                  fill={isStandby ? '#fef08a' : (isSelected ? '#93c5fd' : '#94a3b8')}
                  fontSize="11"
                  fontWeight={isSelected ? 'bold' : 'normal'}
                  textAnchor="middle"
                  className="pointer-events-none font-sans drop-shadow select-none"
                >
                  {poi.name}
                </text>
              </g>
            );
          })}
        </g>

        {/* 7. 机器人实体仿真节点 */}
        {telemetry.isLocalized && (
          <g transform={`translate(${telemetry.x}, ${telemetry.y})`}>
            <circle
              r="20"
              fill="none"
              stroke={telemetry.status === RobotStatus.ERROR ? '#ef4444' : '#10b981'}
              strokeWidth="1.5"
              opacity="0.3"
              className="animate-ping"
            />
            <circle
              r="13"
              fill="rgba(15, 23, 42, 0.95)"
              stroke={telemetry.status === RobotStatus.ERROR ? '#ef4444' : '#10b981'}
              strokeWidth="2.5"
            />
            <rect x="-14" y="-5" width="3" height="10" fill="#475569" rx="0.5" />
            <rect x="11" y="-5" width="3" height="10" fill="#475569" rx="0.5" />
            <circle r="4" fill="#334155" />
            <circle r="2" fill="#10b981" />

            <g transform={`rotate(${telemetry.yaw})`}>
              <line
                x1="0"
                y1="0"
                x2="18"
                y2="0"
                stroke="#10b981"
                strokeWidth="2"
              />
              <polygon
                points="16,-3 22,0 16,3"
                fill="#10b981"
              />
            </g>

            {telemetry.currentActionText && (
              <foreignObject x="-70" y="-52" width="140" height="30" className="pointer-events-none">
                <div className="bg-slate-900/95 border border-emerald-500/50 text-emerald-400 text-[9px] py-0.5 px-1.5 rounded shadow-lg text-center font-bold truncate">
                  📢 {telemetry.currentActionText}
                </div>
              </foreignObject>
            )}
          </g>
        )}

        {/* pattern 纹理声明 */}
        <defs>
          <pattern id="obstacle-pattern" width="8" height="8" patternUnits="userSpaceOnUse">
            <line x1="0" y1="8" x2="8" y2="0" stroke="#f43f5e" strokeWidth="2.5" />
            <rect width="8" height="8" fill="#1e1b4b" opacity="0.2" />
          </pattern>
        </defs>
      </svg>

      {/* 底部信息栏 */}
      <div className="px-4 py-2 bg-slate-800 border-t border-slate-750 text-[10px] text-slate-400 flex justify-between items-center font-mono">
        <div className="flex gap-4">
          <span>栅格分辨率: 1米 = {map.gridResolution}像素</span>
          <span>定位传感器: {telemetry.isLocalized ? '🟢 RTK高精卫星定位中' : '🔴 未校准'}</span>
        </div>
        <div className="flex gap-2">
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-blue-500 rounded-sm inline-block"></span> 航线路径</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-amber-500 rounded-sm inline-block"></span> 待机充电点</span>
        </div>
      </div>
    </div>
  );
}
