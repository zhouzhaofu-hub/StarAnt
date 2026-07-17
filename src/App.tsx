/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Map, ClipboardList, Radio, Play, Shield, Terminal, Settings, RefreshCw, AlertTriangle, HelpCircle } from 'lucide-react';
import { RobotMap, POI, ForbiddenZone, NavigationTask, ShortcutCommand, RobotStatus, RobotTelemetry, ROS2TopicLog } from './types';
import { DEFAULT_MAPS, DEFAULT_TASKS, DEFAULT_COMMANDS } from './data/defaultMaps';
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

  const [commands, setCommands] = useState<ShortcutCommand[]>(() => {
    const saved = localStorage.getItem('stellar_commands');
    return saved ? JSON.parse(saved) : DEFAULT_COMMANDS;
  });

  // 获取当前正在启用的地图
  const activeMap = maps.find(m => m.id === activeMapId) || maps[0];

  // 2. 交互状态
  const [activeTab, setActiveTab] = useState<'editor' | 'designer' | 'monitor'>('monitor');
  const [editMode, setEditMode] = useState<'select' | 'add-poi' | 'draw-path' | 'forbidden' | 'obstacle'>('select');
  const [selectedPOIId, setSelectedPOIId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string>(() => {
    return DEFAULT_TASKS[0]?.id || '';
  });
  const [obstacles, setObstacles] = useState<{ x: number; y: number; radius: number; id: string }[]>([]);
  const [showLidar, setShowLidar] = useState(true);

  // 3. 机器人底层实时遥测状态 (Telemetry)
  const [telemetry, setTelemetry] = useState<RobotTelemetry>(() => {
    const standbyPoi = activeMap.pois.find(p => p.isStandbyPoint) || activeMap.pois[0];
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
    const standby = activeMap.pois.find(p => p.isStandbyPoint) || activeMap.pois[0];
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

  useEffect(() => {
    localStorage.setItem('stellar_commands', JSON.stringify(commands));
  }, [commands]);

  // 6. 捕获全局快捷键 (FC-01 / FC-02)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // 避免在输入框中触发快捷键
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') {
        return;
      }

      const keys: string[] = [];
      if (e.ctrlKey) keys.push('Ctrl');
      if (e.shiftKey) keys.push('Shift');
      if (e.altKey) keys.push('Alt');
      
      if (['Control', 'Shift', 'Alt', 'Meta'].indexOf(e.key) === -1) {
        let mainKey = e.key.toUpperCase();
        if (mainKey === ' ') mainKey = 'Space';
        keys.push(mainKey);
      }

      if (keys.length > 0) {
        const pressedCombo = keys.join('+');
        // 匹配已注册的快捷指令
        const matchedCmd = commands.find(c => c.keyCombo.toLowerCase() === pressedCombo.toLowerCase());
        if (matchedCmd) {
          e.preventDefault();
          appendLog('/input', 'INFO', `📥 捕获物理组合热键 [${pressedCombo}]，准备唤醒任务队列...`);
          
          if (matchedCmd.taskIds.length === 0) {
            appendLog('/input', 'WARN', `组合键 [${pressedCombo}] 下暂无关联的任务，请先添加配置！`);
            return;
          }

          // 触发首个绑定的任务
          const targetTaskId = matchedCmd.taskIds[0];
          const taskObj = tasks.find(t => t.id === targetTaskId);
          if (taskObj) {
            setSelectedTaskId(targetTaskId);
            setActiveTab('monitor');
            
            // 自动运行前置自检校验
            const check = validateNavigationTask(taskObj, activeMap);
            if (check.isValid && telemetry.isLocalized && !telemetry.emergencyStop) {
              appendLog('/input', 'INFO', `自检校验通过，开始快捷执行: [${taskObj.name}]`);
              triggerNavigation('start', targetTaskId);
            } else {
              appendLog('/input', 'ERROR', `前置自检失败！无法执行热键任务。错误: ${check.errors.join('; ')}`);
              alert(`❌ 热键触发失败！请在“监控运行”界面查看前置校验条件。`);
            }
          }
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [commands, tasks, activeMap, telemetry]);

  // 7. 激光雷达扫描 2D 粒子测距仿真 (100ms周期)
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
          // 射线上采样 20 个点测距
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
        // 中间大柱子墙体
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

        // 碰撞安全阈值：若雷达前方正负45度范围内距离小于45像素 (约2米)，触发避障
        if (Math.abs(angleOffset) <= 45 && range < 45) {
          obstacleDetected = true;
        }
      }

      setTelemetry(prev => {
        // 如果有变化则更新
        if (prev.obstacleDetected !== obstacleDetected || JSON.stringify(prev.laserScan) !== JSON.stringify(scans)) {
          return { ...prev, laserScan: scans, obstacleDetected };
        }
        return prev;
      });

      // 实时日志推送雷达测距
      if (obstacleDetected && telemetry.status === RobotStatus.MOVING) {
        appendLog('/scan', 'WARN', `⚠️ 检测前方障碍距离小于1.5m！自主启动避障制动，下发低速巡航 0.1m/s`);
      }
    }, 200);

    return () => clearInterval(scanInterval);
  }, [telemetry.x, telemetry.y, telemetry.yaw, telemetry.status, obstacles]);

  // ==================================== 8. 机器人核心运动学与脚本仿真引擎 (Simulation Engine) ====================================
  // 运动控制中间变量 (非持久化)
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
            const nextBat = Math.min(100, prev.battery + 0.5);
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
            // 讲解动作结束！切换回到 MOVING 状态前往下一站
            setScriptTimer(null);
            const activeTask = tasks.find(t => t.id === telemetry.activeTaskId);
            if (!activeTask) return;

            const nextWaypointIdx = taskWaypointIdx + 1;
            if (nextWaypointIdx >= activeTask.poiSequence.length) {
              // 所有规划节点走完，完成整个任务
              appendLog('/status', 'INFO', `🏆 全航线任务 [${activeTask.name}] 完美执行完毕！`);
              
              if (activeTask.repeatCount === 0) {
                // 死循环任务，回到充电桩重新跑
                appendLog('/status', 'INFO', `循环配置为【无限】，即将进行下一轮次导览任务...`);
                setTaskWaypointIdx(0);
                startLegBetweenPois(activeTask.poiSequence[0], activeTask.poiSequence[1], 0);
              } else {
                // 单次任务结束，复位到待命充电状态
                setTelemetry(prev => ({
                  ...prev,
                  status: RobotStatus.STANDBY,
                  speed: 0,
                  activeTaskId: null,
                  activePoiIndex: 0,
                  currentActionText: '导览完毕，机器人进入低功耗待命充电状态'
                }));
                appendLog('/status', 'INFO', `正在接入待机充电桩桩头，启动锂电池自适应均衡养护。`);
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

      // D. 正在自动巡航巡航 (MOVING) - 底盘平滑控制算法
      if (telemetry.status === RobotStatus.MOVING) {
        if (navPath.length === 0 || currentPathNodeIdx >= navPath.length) {
          // 当前段路网已到底，进入该展位的讲解脚本阶段
          handleArrivedAtPOI();
          return;
        }

        const targetNode = navPath[currentPathNodeIdx];
        const dx = targetNode.x - telemetry.x;
        const dy = targetNode.y - telemetry.y;
        const dist = getDistance({ x: telemetry.x, y: telemetry.y }, targetNode);

        // 如果距离当前临时拐角点很近了，跳向下一个路网节点
        if (dist < 4) {
          setCurrentPathNodeIdx(prev => prev + 1);
          return;
        }

        // 计算航向角 Yaw (0-360)
        let targetYaw = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (targetYaw < 0) targetYaw += 360;

        // 模拟舵机平滑转角 (Steering Interpolation)
        let deltaYaw = targetYaw - telemetry.yaw;
        if (deltaYaw > 180) deltaYaw -= 360;
        if (deltaYaw < -180) deltaYaw += 360;
        const nextYaw = (telemetry.yaw + deltaYaw * 0.25 + 360) % 360;

        // 根据安全避障，动态缩放车速
        let speed = 0.8; // 正常巡航 0.8 m/s
        if (telemetry.obstacleDetected) {
          speed = 0.05; // 发现障碍，极速刹车制动
        } else if (dist < 20) {
          speed = 0.4; // 靠近拐角/站台，提前平滑减速
        }

        // 位置累加，分辨率折算：每像素相当于0.05米
        // 速度是 m/s，乘以 100ms周期 = 步进距离
        // 步进距离 = speed * 10 * 0.1s / 0.05
        const step = speed * 4; 
        const nextX = telemetry.x + step * Math.cos((nextYaw * Math.PI) / 180);
        const nextY = telemetry.y + step * Math.sin((nextYaw * Math.PI) / 180);

        // 缓慢消耗电量
        const nextBattery = Math.max(0, telemetry.battery - 0.04);

        setTelemetry(prev => ({
          ...prev,
          x: nextX,
          y: nextY,
          yaw: nextYaw,
          speed,
          battery: nextBattery
        }));

        // 实时硬件串口日志下发
        if (Math.random() < 0.2) {
          appendLog(
            '/cmd_vel',
            'INFO',
            `📡 下发底盘指令 -> 线速度 v: ${speed.toFixed(2)} m/s, 角速度 ω: ${(deltaYaw * 0.05).toFixed(2)} rad/s`
          );
          appendLog(
            '/odom',
            'INFO',
            `🛰️ 传感器航位推算实时位姿 -> x: ${Math.round(nextX)}, y: ${Math.round(nextY)}, yaw: ${Math.round(nextYaw)}°`
          );
        }
      }
    }, 100);

    return () => clearInterval(physicsInterval);
  }, [telemetry.status, telemetry.emergencyStop, navPath, currentPathNodeIdx, taskWaypointIdx, scriptTimer, telemetry.x, telemetry.y, telemetry.yaw, telemetry.obstacleDetected, telemetry.battery]);

  // ==================================== 9. 底盘规划执行流程逻辑 ====================================

  // A. 开启特定 leg 的路径规划
  const startLegBetweenPois = (fromId: string, toId: string, nextIdx: number) => {
    // 跨地图同名点位校验
    const fromPoi = activeMap.pois.find(p => p.id === fromId || p.name === fromId);
    const toPoi = activeMap.pois.find(p => p.id === toId || p.name === toId);

    if (!fromPoi || !toPoi) {
      appendLog('/navigation', 'ERROR', `无法开始规划：点位 [${fromId}] 或 [${toId}] 缺失`);
      setTelemetry(prev => ({ ...prev, status: RobotStatus.ERROR }));
      return;
    }

    const pathPoints = findTopologyPath(fromPoi.id, toPoi.id, activeMap);
    if (!pathPoints) {
      appendLog('/navigation', 'ERROR', `拓扑图断开！无法连接 [${fromPoi.name}] 到 [${toPoi.name}] 的可用路径。`);
      setTelemetry(prev => ({ ...prev, status: RobotStatus.ERROR }));
      return;
    }

    setNavPath(pathPoints);
    setCurrentPathNodeIdx(0);
    setTaskWaypointIdx(nextIdx);

    // 播放该段移动前的预警词/动作 (FT-03)
    const voiceMsg = fromPoi.speechBefore || '出发前往下一展位';
    const actionMsg = fromPoi.actionBefore || '闪烁氛围灯';

    setTelemetry(prev => ({
      ...prev,
      status: RobotStatus.MOVING,
      activePoiIndex: nextIdx,
      currentActionText: `【指令下发】 ${voiceMsg} | 执行动作: ${actionMsg}`
    }));

    appendLog('/navigation', 'INFO', `🗺️ A*网格规划成功。下一段路径长: ${pathPoints.length} 关键点 | 预计耗时: ${Math.round(pathPoints.length / 2)}秒`);
    appendLog('/speech_service', 'INFO', `🔊 播报TTS移动警告: "${voiceMsg}"`);
    appendLog('/actuators', 'INFO', `💡 执行辅助动作: "${actionMsg}"`);
  };

  // B. 到达目标 POI
  const handleArrivedAtPOI = () => {
    const activeTask = tasks.find(t => t.id === telemetry.activeTaskId);
    if (!activeTask) return;

    const arrivedPoiId = activeTask.poiSequence[taskWaypointIdx];
    const poi = activeMap.pois.find(p => p.id === arrivedPoiId || p.name === arrivedPoiId);

    if (poi) {
      const speech = poi.speechAfter || '各位贵宾，我们已经到达展台。';
      const action = poi.actionAfter || '点头微笑致意';
      const delay = poi.delayAfter || 4; // 默认停留4秒

      setTelemetry(prev => ({
        ...prev,
        status: RobotStatus.ACTION_PLAYING,
        speed: 0,
        currentActionText: `📢 ${speech} [进行动作: ${action}]`
      }));

      // 设置脚本驻留秒数计时器
      setScriptTimer(delay);

      appendLog('/status', 'INFO', `📍 顺利精准抵达 [${poi.name}]。驻留讲解计时启动: ${delay}秒`);
      appendLog('/speech_service', 'INFO', `🔊 正在向访客播报对应展区讲解词: "${speech}"`);
      appendLog('/actuators', 'INFO', `🤖 执行编排肢体手势动作: "${action}"`);
    } else {
      // 容错：直接跳过
      setScriptTimer(1);
    }
  };

  // ==================================== 10. 用户交互指令控制面板 (Triggers) ====================================
  const triggerNavigation = (action: 'localize' | 'start' | 'pause' | 'resume' | 'stop' | 'toggle-lidar', taskId?: string) => {
    switch (action) {
      case 'localize':
        // 手动粒子重定位标定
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
            currentActionText: '物理定位重置标定成功！'
          }));
          appendLog('/status', 'INFO', `🟢 激光点云扫描与局部网格对齐自检成功。粒子收敛AMCL重定位就绪。当前标定坐标: (${standbyPoi.x}, ${standbyPoi.y})`);
        }
        break;

      case 'start':
        if (!taskId) return;
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;

        appendLog('/status', 'INFO', `▶️ 操控终端下发全局大任务导览指令: [${task.name}]`);
        
        // 检查首段
        if (task.poiSequence.length < 2) {
          appendLog('/status', 'ERROR', `无法开始：任务序列的有效点位不足 2 个。`);
          return;
        }

        setTelemetry(prev => ({
          ...prev,
          activeTaskId: taskId,
          activePoiIndex: 0
        }));

        startLegBetweenPois(task.poiSequence[0], task.poiSequence[1], 1);
        break;

      case 'pause':
        // 暂停巡航
        setTelemetry(prev => ({
          ...prev,
          status: RobotStatus.PAUSED,
          speed: 0,
          currentActionText: '⚙️ 终端指令: 巡航动作已挂起暂停'
        }));
        appendLog('/status', 'WARN', `⏸ 操控终端下发 PAUSE 挂起指令。底盘制动停转，动作序列中止。`);
        break;

      case 'resume':
        // 恢复巡航
        setTelemetry(prev => ({
          ...prev,
          status: RobotStatus.MOVING,
          currentActionText: '⚙️ 终端指令: 导览恢复继续巡航'
        }));
        appendLog('/status', 'INFO', `▶ 操控终端下发 RESUME 恢复指令。重新唤醒动力底盘。`);
        break;

      case 'stop':
        // 急停/结束
        setTelemetry(prev => {
          const wasStop = prev.emergencyStop;
          const standby = activeMap.pois.find(p => p.isStandbyPoint) || activeMap.pois[0];
          
          if (!wasStop) {
            // 触发物理硬急停锁死
            appendLog('/status', 'ERROR', `🚨 EMERGENCY STOP！操控板触发物理级急停！强切断电，电机抱死。`);
            return {
              ...prev,
              status: RobotStatus.ERROR,
              speed: 0,
              emergencyStop: true,
              currentActionText: '⛔ 物理急停锁死状态！电控底座断电，解除急停前将锁死所有功能。'
            };
          } else {
            // 释放急停，安全复位
            appendLog('/status', 'INFO', `🟢 急停开关释放恢复。机器人电机已通电，就绪。`);
            return {
              ...prev,
              status: RobotStatus.IDLE,
              speed: 0,
              emergencyStop: false,
              x: standby?.x ?? prev.x,
              y: standby?.y ?? prev.y,
              currentActionText: '急停已解除。安全自检已复位。'
            };
          }
        });
        break;

      case 'toggle-lidar':
        setShowLidar(prev => !prev);
        appendLog('/scan', 'INFO', `激光可视层切换: ${!showLidar ? '显示' : '隐藏'}`);
        break;
    }
  };

  // 11. 地图及POIs自定义更新同步
  const handleMapUpdate = (updatedMap: RobotMap) => {
    const updatedMaps = maps.map(m => (m.id === updatedMap.id ? updatedMap : m));
    setMaps(updatedMaps);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans" id="stellar-navigation-root-viewport">
      {/* ==================================== 顶部高逼格导航 Bar ==================================== */}
      <header className="bg-slate-800/90 border-b border-slate-700 px-6 py-3.5 sticky top-0 z-40 backdrop-blur-md flex flex-wrap gap-4 justify-between items-center shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center text-white font-black text-lg shadow-md shadow-blue-500/20">
            S
          </div>
          <div>
            <h1 className="text-sm font-black tracking-wider text-slate-100 uppercase flex items-center gap-1.5">
              星动导览系统
              <span className="text-[9px] bg-blue-500/10 text-blue-400 border border-blue-500/20 font-bold px-2 py-0.5 rounded-full">
                v1.0
              </span>
            </h1>
            <p className="text-[10px] text-slate-400 font-medium font-sans">Stellar Navigation Engine • 室内高精 SLAM 地图建模与硬件监控台</p>
          </div>
        </div>

        {/* 顶部主工作台选项卡组 */}
        <div className="flex bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs font-semibold gap-1 shadow-inner">
          <button
            onClick={() => setActiveTab('monitor')}
            className={`px-4 py-1.5 rounded-lg flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'monitor'
                ? 'bg-blue-500 text-white shadow-md font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Radio className="w-4 h-4" />
            遥测监控 & 现场运行
          </button>
          <button
            onClick={() => setActiveTab('editor')}
            className={`px-4 py-1.5 rounded-lg flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'editor'
                ? 'bg-blue-500 text-white shadow-md font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Map className="w-4 h-4" />
            室内地图 ＆ 禁区建模
          </button>
          <button
            onClick={() => setActiveTab('designer')}
            className={`px-4 py-1.5 rounded-lg flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'designer'
                ? 'bg-blue-500 text-white shadow-md font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            航线编排 & 热键映射
          </button>
        </div>

        {/* 顶部右侧：遥测简易状态指示 (Sleek Theme Requirement) */}
        <div className="flex items-center gap-5">
          <div className="flex items-center gap-2.5 bg-green-500/10 text-green-400 border border-green-500/20 px-3 py-1.5 rounded-full text-xs font-semibold">
            <div className={`w-2 h-2 rounded-full ${telemetry.emergencyStop ? 'bg-red-500' : 'bg-green-500 animate-pulse'}`}></div>
            <span>机器人状态：{telemetry.emergencyStop ? '急停锁定' : '在线'}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-400 text-xs font-medium">电量</span>
            <div className="w-10 h-4 bg-slate-700 rounded-sm relative overflow-hidden border border-slate-600">
              <div 
                className={`h-full rounded-sm transition-all duration-300 ${telemetry.battery > 20 ? 'bg-green-500' : 'bg-red-500 animate-pulse'}`}
                style={{ width: `${telemetry.battery}%` }}
              ></div>
            </div>
            <span className="text-xs font-mono font-bold text-slate-200">{Math.round(telemetry.battery)}%</span>
          </div>
        </div>
      </header>

      {/* ==================================== 主体工作区 (双栏布局) ==================================== */}
      <main className="flex-1 p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 max-w-7xl mx-auto w-full">
        {/* 左/上侧：全功能交互式 SVG 高清地图大屏 (2/3 宽度) */}
        <section className="xl:col-span-8 flex flex-col gap-4">
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-3 flex justify-between items-center text-xs font-semibold shadow-md">
            <span className="text-slate-300 flex items-center gap-2">
              🧭 现场 SLAM 平面点云拓扑图 (SVG 高分辨率可视层)
            </span>
            
            {/* 仅在地图管理页时，展示多样的画图画点状态栏 */}
            {activeTab === 'editor' && (
              <div className="flex bg-slate-950 border border-slate-800 p-0.5 rounded-lg gap-1">
                <button
                  onClick={() => setEditMode('select')}
                  className={`px-2.5 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    editMode === 'select' ? 'bg-blue-500/15 text-blue-400 border border-blue-500/20 font-bold' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="鼠标拖拽移动点位或调整朝向角"
                >
                  🖐️ 拖拽选择
                </button>
                <button
                  onClick={() => setEditMode('add-poi')}
                  className={`px-2.5 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    editMode === 'add-poi' ? 'bg-blue-500/15 text-blue-400 border border-blue-500/20 font-bold' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="在地图上单击直接创建新的高精度导航点"
                >
                  📍 标定POI点
                </button>
                <button
                  onClick={() => setEditMode('draw-path')}
                  className={`px-2.5 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    editMode === 'draw-path' ? 'bg-blue-500/15 text-blue-400 border border-blue-500/20 font-bold' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="依次选择两个导航点连线，构建拓扑航道"
                >
                  🛣️ 连线拓扑
                </button>
                <button
                  onClick={() => setEditMode('forbidden')}
                  className={`px-2.5 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    editMode === 'forbidden' ? 'bg-blue-500/15 text-blue-400 border border-blue-500/20 font-bold' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="拉取安全警戒区域，机器人将自动避开"
                >
                  🚫 绘制禁区
                </button>
              </div>
            )}

            {/* 仅在监控大页展示：障碍物放置器 */}
            {activeTab === 'monitor' && (
              <div className="flex bg-slate-950 border border-slate-850 p-0.5 rounded-lg gap-1">
                <button
                  onClick={() => setEditMode('select')}
                  className={`px-3 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    editMode === 'select' ? 'bg-slate-850 text-blue-400 font-bold' : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  🎯 漫游选择
                </button>
                <button
                  onClick={() => setEditMode('obstacle')}
                  className={`px-3 py-1 rounded-md text-[11px] cursor-pointer transition ${
                    editMode === 'obstacle' ? 'bg-red-950/40 text-red-400 border border-red-900/40 font-bold' : 'text-slate-500 hover:text-red-400'
                  }`}
                  title="点击可在航道中随处设置测试路障，验证机器人刹停避障安全性"
                >
                  ⚠️ 抛设障碍物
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

        {/* 右/下侧：深度管理交互卡片区域 (1/3 宽度) */}
        <section className="xl:col-span-4 flex flex-col gap-4">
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
            />
          )}

          {activeTab === 'designer' && (
            <TaskAndCommand
              map={activeMap}
              tasks={tasks}
              onUpdateTasks={setTasks}
              commands={commands}
              onUpdateCommands={setCommands}
            />
          )}
        </section>
      </main>

      {/* ==================================== 全屏底线：硬件层桥接预留声明 ==================================== */}
      <footer className="mt-auto bg-slate-950 border-t border-slate-850 px-6 py-4 text-center text-[10px] text-slate-500 font-mono flex flex-wrap gap-4 justify-between items-center">
        <span>© 2026 星动机器人实验室 Stellar Navigation Lab. 保留所有版权。</span>
        <div className="flex gap-4">
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></span>
            ROS2 WebSocket Bridge: 预留适配 (Port 9090)
          </span>
          <span>ROS2 Distro: Humble / Iron</span>
          <span>定位芯片协议: NMEA-0183 RTK</span>
        </div>
      </footer>
    </div>
  );
}
