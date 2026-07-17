/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Map, ClipboardList, Radio, Play, Shield, Terminal, Settings, RefreshCw, AlertTriangle, HelpCircle } from 'lucide-react';
import { RobotMap, POI, NavigationTask, RobotStatus, RobotTelemetry, ROS2TopicLog } from './types';
import { DEFAULT_MAPS, DEFAULT_TASKS } from './data/defaultMaps';
import { getDistance, findTopologyPath, validateNavigationTask } from './utils/mapUtils';

import MapCanvas from './components/MapCanvas';
import MapManagement from './components/MapManagement';
import TaskAndCommand from './components/TaskAndCommand';
import ExecutionCenter from './components/ExecutionCenter';

export default function App() {
  // 1. 初始化持久化状态
  const [maps, setMaps] = useState<RobotMap[]>(() => {
    const saved = localStorage.getItem('stellar_maps');
    return saved ? JSON.parse(saved) : DEFAULT_MAPS;
  });

  const [activeMapId, setActiveMapId] = useState<string>(() => {
    const saved = localStorage.getItem('stellar_active_map_id');
    return saved || 'map-stellar-gallery';
  });

  const [tasks, setTasks] = useState<NavigationTask[]>(() => {
    const saved = localStorage.getItem('stellar_tasks');
    return saved ? JSON.parse(saved) : DEFAULT_TASKS;
  });

  // 获取当前正在启用的地图
  const activeMap = maps.find(m => m.id === activeMapId) || maps[0];

  // 2. 交互状态 (Active Tabs & Edit Mode)
  const [activeTab, setActiveTab] = useState<'editor' | 'designer' | 'monitor'>('monitor');
  const [editMode, setEditMode] = useState<'select' | 'draw-path' | 'obstacle'>('select');
  const [selectedPOIId, setSelectedPOIId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string>(() => {
    return DEFAULT_TASKS[0]?.id || '';
  });
  const [obstacles, setObstacles] = useState<{ x: number; y: number; radius: number; id: string }[]>([]);
  const [showLidar, setShowLidar] = useState(true);

  // 3. 机器人底层实时遥测状态 (Telemetry)
  const [telemetry, setTelemetry] = useState<RobotTelemetry>(() => {
    const standbyPoi = activeMap?.pois.find(p => p.isStandbyPoint) || activeMap?.pois[0];
    return {
      status: RobotStatus.STANDBY,
      x: standbyPoi?.x ?? 100,
      y: standbyPoi?.y ?? 280,
      yaw: standbyPoi?.yaw ?? 0,
      battery: 100,
      isLocalized: true,
      activeTaskId: null,
      activePoiIndex: 0,
      speed: 0,
      currentActionText: '',
      emergencyStop: false,
      obstacleDetected: false,
      laserScan: []
    };
  });

  // 4. ROS2 仿真终端日志流
  const [topicLogs, setTopicLogs] = useState<ROS2TopicLog[]>([]);

  // 辅助追加日志
  const appendLog = (topic: string, type: string, message: string) => {
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}.${(now.getMilliseconds() / 100).toFixed(0)}`;
    const logItem: ROS2TopicLog = {
      id: `log-${Date.now()}-${Math.random()}`,
      timestamp: timeStr,
      topic,
      type,
      message
    };
    setTopicLogs(prev => [...prev.slice(-90), logItem]); // 限制最多存储100条
  };

  // 5. 状态同步本地持久化
  useEffect(() => {
    localStorage.setItem('stellar_maps', JSON.stringify(maps));
  }, [maps]);

  useEffect(() => {
    localStorage.setItem('stellar_active_map_id', activeMapId);
    // 切换地图时，自动重置机器人位置到新地图的待机点
    const standby = activeMap?.pois.find(p => p.isStandbyPoint) || activeMap?.pois[0];
    if (standby) {
      setTelemetry(prev => ({
        ...prev,
        status: RobotStatus.STANDBY,
        x: standby.x,
        y: standby.y,
        yaw: standby.yaw,
        activeTaskId: null,
        activePoiIndex: 0,
        speed: 0,
        currentActionText: '',
        obstacleDetected: false
      }));
      appendLog('/status', 'INFO', `地图切换成功，重定位机器人位姿至充电桩待机点: (${standby.x}, ${standby.y})`);
    }
  }, [activeMapId]);

  useEffect(() => {
    localStorage.setItem('stellar_tasks', JSON.stringify(tasks));
  }, [tasks]);

  // 6. 激光雷达扫描 2D 粒子测距仿真 (150ms 周期，比 100ms 性能更友好)
  useEffect(() => {
    const scanInterval = setInterval(() => {
      // 模拟 12 根激光束
      const beamCount = 12;
      const fov = 180; // 180度视野
      const maxRange = 120; // 模拟最远测距 (像素)
      const scans = [];
      let obstacleDetected = false;

      for (let i = 0; i < beamCount; i++) {
        const angleOffset = -fov / 2 + (fov / (beamCount - 1)) * i;
        const rad = ((telemetry.yaw + angleOffset) * Math.PI) / 180;
        let range = maxRange;

        // 探测是否碰撞了自定义的物理障碍物
        for (const obs of obstacles) {
          for (let step = 5; step < maxRange; step += 5) {
            const px = telemetry.x + step * Math.cos(rad);
            const py = telemetry.y + step * Math.sin(rad);
            const distToObs = getDistance({ x: px, y: py }, obs);
            if (distToObs <= obs.radius) {
              range = Math.min(range, step);
              break;
            }
          }
        }

        // 探测是否碰撞了地图实体假墙结构
        const wallMinX = 200, wallMaxX = 280, wallMinY = 200, wallMaxY = 320;
        for (let step = 5; step < maxRange; step += 5) {
          const px = telemetry.x + step * Math.cos(rad);
          const py = telemetry.y + step * Math.sin(rad);
          if (px >= wallMinX && px <= wallMaxX && py >= wallMinY && py <= wallMaxY) {
            range = Math.min(range, step);
            break;
          }
        }

        scans.push({ angle: angleOffset, range });

        // 碰撞安全阈值：若雷达前方正负45度范围内距离小于45像素，触发避障
        if (Math.abs(angleOffset) <= 45 && range < 45) {
          obstacleDetected = true;
        }
      }

      setTelemetry(prev => {
        if (prev.obstacleDetected !== obstacleDetected || JSON.stringify(prev.laserScan) !== JSON.stringify(scans)) {
          return { ...prev, laserScan: scans, obstacleDetected };
        }
        return prev;
      });

      // 实时日志推送雷达测距
      if (obstacleDetected && telemetry.status === RobotStatus.MOVING) {
        appendLog('/scan', 'WARN', `⚠️ 检测前方障碍距离小于1.5m！自主启动避障制动，下发低速巡航 0.05m/s`);
      }
    }, 150);

    return () => clearInterval(scanInterval);
  }, [telemetry.x, telemetry.y, telemetry.yaw, telemetry.status, obstacles]);

  // ==================================== 7. 机器人核心运动学与脚本仿真引擎 (Simulation Engine) ====================================
  const [navPath, setNavPath] = useState<{ x: number; y: number }[]>([]);
  const [currentPathNodeIdx, setCurrentPathNodeIdx] = useState(0);
  const [taskWaypointIdx, setTaskWaypointIdx] = useState(0);
  const [scriptTimer, setScriptTimer] = useState<number | null>(null);

  useEffect(() => {
    if (telemetry.status !== RobotStatus.MOVING && telemetry.status !== RobotStatus.ACTION_PLAYING && telemetry.status !== RobotStatus.STANDBY) {
      return;
    }

    const physicsInterval = setInterval(() => {
      // A. 如果处于急停锁死状态，什么都不做
      if (telemetry.emergencyStop) return;

      // B. 如果在待机充电状态，缓慢充能
      if (telemetry.status === RobotStatus.STANDBY) {
        setTelemetry(prev => {
          if (prev.battery < 100) {
            const nextBat = Math.min(100, prev.battery + 0.4);
            if (Math.round(nextBat * 10) % 50 === 0) {
              appendLog('/status', 'INFO', `⚡ 充电桩电量汇入中: SoC已充至 ${Math.round(nextBat)}%...`);
            }
            return { ...prev, battery: nextBat };
          }
          return prev;
        });
        return;
      }

      // C. 正在播放展示动作 (ACTION_PLAYING) - 脚本延时倒计时
      if (telemetry.status === RobotStatus.ACTION_PLAYING) {
        if (scriptTimer !== null) {
          if (scriptTimer > 0) {
            setScriptTimer(prev => (prev !== null ? prev - 1 : null));
          } else {
            // 讲解动作/讲解词播放完毕！切换回到 MOVING 状态前往下一站
            setScriptTimer(null);
            const activeTask = tasks.find(t => t.id === telemetry.activeTaskId);
            if (!activeTask) return;

            const nextWaypointIdx = taskWaypointIdx + 1;
            if (nextWaypointIdx >= activeTask.poiSequence.length) {
              // 所有规划节点走完，完成整个巡航序列
              appendLog('/status', 'INFO', `🏆 全航线导览任务 [${activeTask.name}] 完美执行完毕！`);
              
              if (activeTask.repeatCount === 0) {
                // 死循环任务，重新开始
                appendLog('/status', 'INFO', `任务配置为【死循环】，即将重新开始进行下一轮巡回讲解...`);
                setTaskWaypointIdx(0);
                startLegBetweenPois(activeTask.poiSequence[0], activeTask.poiSequence[1], 0);
              } else {
                // 单次任务结束，机器人自动停靠充电桩
                const standby = activeMap.pois.find(p => p.isStandbyPoint) || activeMap.pois[0];
                setTelemetry(prev => ({
                  ...prev,
                  status: RobotStatus.STANDBY,
                  speed: 0,
                  activeTaskId: null,
                  activePoiIndex: 0,
                  x: standby?.x ?? prev.x,
                  y: standby?.y ?? prev.y,
                  yaw: standby?.yaw ?? prev.yaw,
                  currentActionText: '导览完毕。星蚁机器人已完美靠拢原点充电。'
                }));
                appendLog('/status', 'INFO', `正在对齐充电桩触片，接入待机充电头进行电量养护。`);
              }
            } else {
              // 还有下一站，开始规划下一航段
              const fromPoiId = activeTask.poiSequence[taskWaypointIdx];
              const toPoiId = activeTask.poiSequence[nextWaypointIdx];
              startLegBetweenPois(fromPoiId, toPoiId, nextWaypointIdx);
            }
          }
        }
        return;
      }

      // D. 正在自动巡航 (MOVING) - 移动控制
      if (telemetry.status === RobotStatus.MOVING) {
        if (navPath.length === 0 || currentPathNodeIdx >= navPath.length) {
          // 当前拐点已跑完，进入该展位的讲解脚本阶段
          handleArrivedAtPOI();
          return;
        }

        const targetNode = navPath[currentPathNodeIdx];
        const dx = targetNode.x - telemetry.x;
        const dy = targetNode.y - telemetry.y;
        const dist = getDistance({ x: telemetry.x, y: telemetry.y }, targetNode);

        // 如果非常近了，切换至下一个拐角节点
        if (dist < 4) {
          setCurrentPathNodeIdx(prev => prev + 1);
          return;
        }

        // 计算朝向角 (0-360)
        let targetYaw = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (targetYaw < 0) targetYaw += 360;

        // 平滑插值转动
        let deltaYaw = targetYaw - telemetry.yaw;
        if (deltaYaw > 180) deltaYaw -= 360;
        if (deltaYaw < -180) deltaYaw += 360;
        const nextYaw = (telemetry.yaw + deltaYaw * 0.25 + 360) % 360;

        // 测算速度限制
        let speed = 0.8; 
        if (telemetry.obstacleDetected) {
          speed = 0.05; // 遇阻极慢或停止
        } else if (dist < 20) {
          speed = 0.45; // 慢速入站
        }

        // 进给计算
        const step = speed * 4.2; 
        const nextX = telemetry.x + step * Math.cos((nextYaw * Math.PI) / 180);
        const nextY = telemetry.y + step * Math.sin((nextYaw * Math.PI) / 180);

        // 电量衰减
        const nextBattery = Math.max(0, telemetry.battery - 0.03);

        setTelemetry(prev => ({
          ...prev,
          x: nextX,
          y: nextY,
          yaw: nextYaw,
          speed,
          battery: nextBattery
        }));

        if (Math.random() < 0.15) {
          appendLog(
            '/cmd_vel',
            'INFO',
            `📡 巡航进给 -> 线速度 v: ${speed.toFixed(2)} m/s, 角位角 ω: ${(deltaYaw * 0.05).toFixed(2)} rad/s`
          );
        }
      }
    }, 100);

    return () => clearInterval(physicsInterval);
  }, [telemetry.status, telemetry.emergencyStop, navPath, currentPathNodeIdx, taskWaypointIdx, scriptTimer, telemetry.x, telemetry.y, telemetry.yaw, telemetry.obstacleDetected, telemetry.battery]);

  // ==================================== 8. 底盘导航逻辑 ====================================

  // A. 开启特定 leg 的航线段移动
  const startLegBetweenPois = (fromId: string, toId: string, nextIdx: number) => {
    const fromPoi = activeMap.pois.find(p => p.id === fromId);
    const toPoi = activeMap.pois.find(p => p.id === toId);

    if (!fromPoi || !toPoi) {
      appendLog('/navigation', 'ERROR', `无法规划：航点点位信息异常缺失`);
      setTelemetry(prev => ({ ...prev, status: RobotStatus.ERROR }));
      return;
    }

    const pathPoints = findTopologyPath(fromPoi.id, toPoi.id, activeMap);
    if (!pathPoints) {
      appendLog('/navigation', 'ERROR', `无法连接 [${fromPoi.name}] 到 [${toPoi.name}] 的拓扑线路。`);
      setTelemetry(prev => ({ ...prev, status: RobotStatus.ERROR }));
      return;
    }

    setNavPath(pathPoints);
    setCurrentPathNodeIdx(0);
    setTaskWaypointIdx(nextIdx);

    setTelemetry(prev => ({
      ...prev,
      status: RobotStatus.MOVING,
      activePoiIndex: nextIdx,
      currentActionText: `【自动巡航】正在前往展点：[${toPoi.name}]`
    }));

    appendLog('/navigation', 'INFO', `🗺️ 路径生成：${pathPoints.length} 个轨迹节点 | 自主巡航下发中`);
  };

  // B. 精准抵达点位，播放讲解词动作
  const handleArrivedAtPOI = () => {
    const activeTask = tasks.find(t => t.id === telemetry.activeTaskId);
    if (!activeTask) return;

    const arrivedPoiId = activeTask.poiSequence[taskWaypointIdx];
    const poi = activeMap.pois.find(p => p.id === arrivedPoiId);

    if (poi) {
      // 导览讲解：支持音频和静默等待 (FT-02: 到达动作支持语音播放和停留等待)
      const isAudio = poi.actionType === 'audio' && poi.audioFile;
      const delay = 5; // 默认到达停留 5s 进行展示讲解

      setTelemetry(prev => ({
        ...prev,
        status: RobotStatus.ACTION_PLAYING,
        speed: 0,
        currentActionText: isAudio
          ? `🔊 语音播报讲解中: "${poi.audioFile}"`
          : `⏳ 静默展示讲解中 (预计停留 ${delay}s)`
      }));

      setScriptTimer(delay);

      appendLog('/status', 'INFO', `📍 精准停靠展位：[${poi.name}]。`);
      if (isAudio) {
        appendLog('/speech_service', 'INFO', `🔊 底盘音响正播放对应讲解音频: "${poi.audioFile}"`);
      } else {
        appendLog('/actuators', 'INFO', `⏳ 执行站台静默等待，展示导览模型`);
      }
    } else {
      setScriptTimer(1);
    }
  };

  // ==================================== 9. 用户交互触发控制器 ====================================
  const triggerNavigation = (action: 'localize' | 'start' | 'pause' | 'resume' | 'stop' | 'toggle-lidar', taskId?: string) => {
    switch (action) {
      case 'localize':
        // 一键高精定位对齐
        const standbyPoi = activeMap.pois.find(p => p.isStandbyPoint) || activeMap.pois[0];
        if (standbyPoi) {
          setTelemetry(prev => ({
            ...prev,
            status: RobotStatus.STANDBY,
            x: standbyPoi.x,
            y: standbyPoi.y,
            yaw: standbyPoi.yaw,
            isLocalized: true,
            speed: 0,
            obstacleDetected: false,
            currentActionText: '高精度 AMCL 重定位校正成功！'
          }));
          appendLog('/status', 'INFO', `🟢 融合定位自检成功。标定基准充电桩原点坐标: (${standbyPoi.x}, ${standbyPoi.y})`);
        }
        break;

      case 'start':
        if (!taskId) return;
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;

        appendLog('/status', 'INFO', `▶️ 终端启动导览巡航任务: [${task.name}]`);
        
        setTelemetry(prev => ({
          ...prev,
          activeTaskId: taskId,
          activePoiIndex: 0
        }));

        startLegBetweenPois(task.poiSequence[0], task.poiSequence[1], 1);
        break;

      case 'pause':
        setTelemetry(prev => ({
          ...prev,
          status: RobotStatus.PAUSED,
          speed: 0,
          currentActionText: '⚙️ 机器人原地暂停挂起'
        }));
        appendLog('/status', 'WARN', `⏸ 终端下发 PAUSE 指令。线速度刹停，讲解动作序列锁存挂起。`);
        break;

      case 'resume':
        setTelemetry(prev => ({
          ...prev,
          status: RobotStatus.MOVING,
          currentActionText: '⚙️ 机器人恢复自动巡航'
        }));
        appendLog('/status', 'INFO', `▶ 终端下发 RESUME 指令。重新唤醒动力轮毂。`);
        break;

      case 'stop':
        // 急停/停止动作 (急停开关显眼，一键触发自动刹停并结束，无二次确认)
        setTelemetry(prev => {
          const wasStop = prev.emergencyStop;
          const standby = activeMap.pois.find(p => p.isStandbyPoint) || activeMap.pois[0];
          
          if (!wasStop) {
            appendLog('/status', 'ERROR', `🚨 EMERGENCY STOP！操控板触发硬件急停锁定！航线序列强行终止，轮毂电机抱死。`);
            return {
              ...prev,
              status: RobotStatus.ERROR,
              speed: 0,
              emergencyStop: true,
              activeTaskId: null,
              activePoiIndex: 0,
              currentActionText: '⛔ 底盘锁死状态！请释放急停键以恢复正常动作。'
            };
          } else {
            appendLog('/status', 'INFO', `🟢 硬件急停已释放。安全机制已重置。机器人电机通电。`);
            return {
              ...prev,
              status: RobotStatus.IDLE,
              speed: 0,
              emergencyStop: false,
              x: standby?.x ?? prev.x,
              y: standby?.y ?? prev.y,
              activeTaskId: null,
              activePoiIndex: 0,
              currentActionText: '急停已解除。安全自检已就绪。'
            };
          }
        });
        break;

      case 'toggle-lidar':
        setShowLidar(prev => !prev);
        appendLog('/scan', 'INFO', `激光可视层切换: ${!showLidar ? '开启' : '关闭'}`);
        break;
    }
  };

  const handleMapUpdate = (updatedMap: RobotMap) => {
    const updatedMaps = maps.map(m => (m.id === updatedMap.id ? updatedMap : m));
    setMaps(updatedMaps);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans" id="stellar-navigation-root-viewport">
      {/* ==================================== 顶栏 Header ==================================== */}
      <header className="bg-slate-800/95 border-b border-slate-700 px-6 py-3.5 sticky top-0 z-40 backdrop-blur-md flex flex-wrap gap-4 justify-between items-center shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-black text-lg shadow-md shadow-blue-500/20">
            A
          </div>
          <div>
            <h1 className="text-sm font-black tracking-wider text-slate-100 uppercase flex items-center gap-1.5">
              星蚁导览系统
              <span className="text-[9px] bg-blue-500/10 text-blue-400 border border-blue-500/20 font-bold px-2 py-0.5 rounded-full">
                蚂蚁机器人实验室
              </span>
            </h1>
            <p className="text-[10px] text-slate-400 font-medium">Ant Navigation Suite • 室内高精自主移动底盘与工业监控台</p>
          </div>
        </div>

        {/* 核心工作流选项卡 */}
        <div className="flex bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs font-semibold gap-1 shadow-inner">
          <button
            onClick={() => setActiveTab('monitor')}
            className={`px-4 py-1.5 rounded-lg flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'monitor'
                ? 'bg-blue-600 text-white shadow shadow-blue-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Radio className="w-4 h-4" />
            遥测监控 & 现场运行
          </button>
          <button
            onClick={() => {
              setActiveTab('editor');
              setEditMode('select');
            }}
            className={`px-4 py-1.5 rounded-lg flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'editor'
                ? 'bg-blue-600 text-white shadow shadow-blue-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Map className="w-4 h-4" />
            地图管理 & 标定建模
          </button>
          <button
            onClick={() => setActiveTab('designer')}
            className={`px-4 py-1.5 rounded-lg flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'designer'
                ? 'bg-blue-600 text-white shadow shadow-blue-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            航线编排 & 任务管理
          </button>
        </div>

        {/* 右侧：电量与定位简报 */}
        <div className="flex items-center gap-5">
          <div className="flex items-center gap-2.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-full text-xs font-semibold">
            <div className={`w-2 h-2 rounded-full ${telemetry.emergencyStop ? 'bg-red-500' : 'bg-emerald-500 animate-pulse'}`}></div>
            <span>{telemetry.emergencyStop ? '急停断电锁定' : '硬件在线'}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-400 text-xs font-medium">电量</span>
            <div className="w-10 h-3.5 bg-slate-700 rounded relative overflow-hidden border border-slate-600">
              <div 
                className={`h-full rounded transition-all duration-300 ${telemetry.battery > 20 ? 'bg-emerald-500' : 'bg-rose-500 animate-pulse'}`}
                style={{ width: `${telemetry.battery}%` }}
              ></div>
            </div>
            <span className="text-xs font-mono font-bold text-slate-200">{Math.round(telemetry.battery)}%</span>
          </div>
        </div>
      </header>

      {/* ==================================== 工作区双栏布局 ==================================== */}
      <main className="flex-1 p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 max-w-7xl mx-auto w-full">
        
        {/* 左侧：平面雷达与拓扑路径大屏 */}
        <section className="xl:col-span-7 flex flex-col gap-4">
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-3 flex justify-between items-center text-xs font-semibold shadow-md">
            <span className="text-slate-300 flex items-center gap-2">
              🧭 现场 SLAM 点云平面拓扑航道 (高精度渲染)
            </span>
            
            {activeTab === 'editor' && (
              <div className="flex bg-slate-950 border border-slate-800 p-0.5 rounded-lg gap-1">
                <button
                  onClick={() => setEditMode('select')}
                  className={`px-3 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    editMode === 'select' ? 'bg-blue-600/15 text-blue-400 border border-blue-500/20 font-bold' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="鼠标拖动标定好的点位或旋转朝向"
                >
                  🖐️ 拖动选择
                </button>
                <button
                  onClick={() => setEditMode('draw-path')}
                  className={`px-3 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    editMode === 'draw-path' ? 'bg-blue-600/15 text-blue-400 border border-blue-500/20 font-bold' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="依次点击两个任务点进行直线连线，生成拓扑航线"
                >
                  🛣️ 连线拓扑
                </button>
              </div>
            )}

            {activeTab === 'monitor' && (
              <div className="flex bg-slate-950 border border-slate-850 p-0.5 rounded-lg gap-1">
                <button
                  onClick={() => setEditMode('select')}
                  className={`px-3 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    editMode === 'select' ? 'bg-slate-850 text-blue-400 font-bold' : 'text-slate-500 hover:text-slate-350'
                  }`}
                >
                  🎯 漫游选择
                </button>
                <button
                  onClick={() => setEditMode('obstacle')}
                  className={`px-3 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    editMode === 'obstacle' ? 'bg-rose-950/40 text-rose-400 border border-rose-900/40 font-bold' : 'text-slate-500 hover:text-rose-400'
                  }`}
                  title="点击画布抛投临时仿真障碍物，测试底盘雷达避障安全性"
                >
                  ⚠️ 抛设阻挡物
                </button>
              </div>
            )}
          </div>

          <MapCanvas
            map={activeMap}
            telemetry={telemetry}
            editMode={editMode}
            onMapUpdate={handleMapUpdate}
            onSelectPOI={(poi) => setSelectedPOIId(poi ? poi.id : null)}
            selectedPOIId={selectedPOIId}
            obstacles={obstacles}
            onObstaclesUpdate={setObstacles}
            showLidar={showLidar}
          />
        </section>

        {/* 右侧：深度交互控制与管理模块 */}
        <section className="xl:col-span-5 flex flex-col gap-4">
          {activeTab === 'monitor' && (
            <ExecutionCenter
              map={activeMap}
              tasks={tasks}
              telemetry={telemetry}
              onTriggerAction={triggerNavigation}
              selectedTaskId={selectedTaskId}
              onSelectTaskId={setSelectedTaskId}
              topicLogs={topicLogs}
              onClearLogs={() => setTopicLogs([])}
            />
          )}

          {activeTab === 'editor' && (
            <MapManagement
              maps={maps}
              activeMapId={activeMapId}
              onSetActiveMap={setActiveMapId}
              onUpdateMap={handleMapUpdate}
              onAddNewMap={(m) => {
                setMaps([...maps, m]);
                setActiveMapId(m.id);
              }}
              selectedPOI={activeMap.pois.find(p => p.id === selectedPOIId) || null}
              onSelectPOI={(poi) => setSelectedPOIId(poi ? poi.id : null)}
              telemetry={telemetry}
              onUpdateTelemetry={setTelemetry}
            />
          )}

          {activeTab === 'designer' && (
            <TaskAndCommand
              map={activeMap}
              tasks={tasks}
              onUpdateTasks={setTasks}
            />
          )}
        </section>
      </main>

      {/* ==================================== 底部信息栏 ==================================== */}
      <footer className="mt-auto bg-slate-950 border-t border-slate-850 px-6 py-4 text-center text-[10px] text-slate-500 font-mono flex flex-wrap gap-4 justify-between items-center">
        <span>© 2026 蚂蚁机器人实验室 Ant Navigation Lab. 保留所有版权。</span>
        <div className="flex gap-4">
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            ROS2 WebSocket Bridge (Port 9090): 正常连接中
          </span>
          <span>ROS2 Distro: Humble</span>
          <span>定位协议: RTK NMEA-0183</span>
        </div>
      </footer>
    </div>
  );
}
