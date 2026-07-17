/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Pause, Square, Power, Radio, Battery, Gauge, Compass, AlertCircle, RefreshCw, Terminal, CheckCircle2, ShieldAlert } from 'lucide-react';
import { RobotMap, NavigationTask, RobotTelemetry, RobotStatus, ROS2TopicLog } from '../types';
import { validateNavigationTask } from '../utils/mapUtils';

interface ExecutionCenterProps {
  map: RobotMap;
  tasks: NavigationTask[];
  telemetry: RobotTelemetry;
  onTriggerAction: (action: 'localize' | 'start' | 'pause' | 'resume' | 'stop' | 'toggle-lidar', taskId?: string) => void;
  selectedTaskId: string;
  onSelectTaskId: (id: string) => void;
  topicLogs: ROS2TopicLog[];
  onClearLogs: () => void;
}

export default function ExecutionCenter({
  map,
  tasks,
  telemetry,
  onTriggerAction,
  selectedTaskId,
  onSelectTaskId,
  topicLogs,
  onClearLogs
}: ExecutionCenterProps) {
  const [showValidation, setShowValidation] = useState(false);
  const [validationChecklist, setValidationChecklist] = useState<{ label: string; passed: boolean; desc: string }[]>([]);
  const terminalEndRef = useRef<HTMLDivElement | null>(null);

  // 滚动日志到底部
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [topicLogs]);

  // 计算前置校验
  const handleStartTaskClick = () => {
    const taskObj = tasks.find(t => t.id === selectedTaskId);
    if (!taskObj) {
      alert('请先选择一个待执行任务！');
      return;
    }

    // 运行地图数学校验
    const validation = validateNavigationTask(taskObj, map);

    const checklist = [
      {
        label: '地图与拓扑路径完整性',
        passed: validation.isValid,
        desc: validation.isValid ? '点位一致，路径无安全穿仓或禁区碰撞。' : validation.errors.join('; ')
      },
      {
        label: '机器人激光定位状态',
        passed: telemetry.isLocalized,
        desc: telemetry.isLocalized ? '定位成功 (AMCL粒子收敛置信度 > 98%)' : '未定位 (必须至待机桩充电点初始化定位)'
      },
      {
        label: '急停开关 (Emergency Stop) 状态',
        passed: !telemetry.emergencyStop,
        desc: !telemetry.emergencyStop ? '急停未释放，物理断电保护解除' : '急停处于触发锁定状态，禁止运动下发！'
      },
      {
        label: '环境激光测距传感器 (LIDAR) 自检',
        passed: true,
        desc: '星动 3D 激光雷达在线，障碍感知功能正常'
      }
    ];

    setValidationChecklist(checklist);
    setShowValidation(true);
  };

  const handleConfirmExecute = () => {
    const allPassed = validationChecklist.every(c => c.passed);
    if (!allPassed) {
      alert('❌ 校验未通过！请先解除急停、启动待机点定位或调整重叠禁区。');
      return;
    }
    setShowValidation(false);
    onTriggerAction('start', selectedTaskId);
  };

  // 根据当前执行状态返回颜色主题
  const getStatusColor = () => {
    switch (telemetry.status) {
      case RobotStatus.MOVING:
        return { bg: 'bg-emerald-950/40', border: 'border-emerald-500/50', text: 'text-emerald-400', glow: 'shadow-[0_0_15px_rgba(16,185,129,0.15)]' };
      case RobotStatus.ACTION_PLAYING:
        return { bg: 'bg-blue-950/40', border: 'border-blue-500/50', text: 'text-blue-400', glow: 'shadow-[0_0_15px_rgba(59,130,246,0.15)]' };
      case RobotStatus.PAUSED:
        return { bg: 'bg-amber-950/40', border: 'border-amber-500/50', text: 'text-amber-400', glow: 'shadow-[0_0_15px_rgba(245,158,11,0.15)]' };
      case RobotStatus.ERROR:
        return { bg: 'bg-rose-950/40', border: 'border-rose-500/50', text: 'text-rose-400', glow: 'shadow-[0_0_15px_rgba(239,68,68,0.15)]' };
      case RobotStatus.STANDBY:
        return { bg: 'bg-indigo-950/40', border: 'border-indigo-500/50', text: 'text-indigo-400', glow: 'shadow-[0_0_15px_rgba(99,102,241,0.15)]' };
      default:
        return { bg: 'bg-slate-900', border: 'border-slate-800', text: 'text-slate-400', glow: '' };
    }
  };

  const activeTask = tasks.find(t => t.id === telemetry.activeTaskId);
  const statusTheme = getStatusColor();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full" id="navigation-execution-center">
      {/* 1. 左侧：遥控控制台与机器人核心状态机 */}
      <div className="lg:col-span-4 bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-4 shadow-md">
        <h2 className="text-sm font-semibold text-slate-200 border-b border-slate-700 pb-3 flex items-center gap-2">
          <Radio className="w-4 h-4 text-blue-400" />
          仿真运行控制台
        </h2>
 
        {/* 核心状态机大背板 */}
        <div className={`p-4 rounded-xl border text-center ${statusTheme.bg} ${statusTheme.border} ${statusTheme.glow} transition-all duration-300 flex flex-col gap-2`}>
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">星动机器人本体状态</span>
          <div className="flex items-center justify-center gap-2 py-2">
            <span className="relative flex h-3 w-3">
              {telemetry.status === RobotStatus.MOVING && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
              )}
              {telemetry.status === RobotStatus.ACTION_PLAYING && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
              )}
              <span className={`relative inline-flex rounded-full h-3 w-3 ${
                telemetry.status === RobotStatus.MOVING ? 'bg-blue-500' :
                telemetry.status === RobotStatus.ACTION_PLAYING ? 'bg-indigo-500' :
                telemetry.status === RobotStatus.PAUSED ? 'bg-amber-500' :
                telemetry.status === RobotStatus.ERROR ? 'bg-rose-500' : 'bg-slate-500'
              }`}></span>
            </span>
            <span className={`text-xl font-black tracking-widest ${statusTheme.text}`}>
              {telemetry.status === RobotStatus.MOVING ? '自动巡航中' :
               telemetry.status === RobotStatus.ACTION_PLAYING ? '动作/语音播放' :
               telemetry.status === RobotStatus.PAUSED ? '悬停暂停中' :
               telemetry.status === RobotStatus.ERROR ? '传感器故障/急停' :
               telemetry.status === RobotStatus.STANDBY ? '待机充电中' : '空闲待命中'}
            </span>
          </div>
 
          <p className="text-[11px] text-slate-400 px-2 line-clamp-2 min-h-[32px]">
            {telemetry.currentActionText || (telemetry.status === RobotStatus.STANDBY ? '充电桩就位，正在补充能源 (锂电池自均衡)' : '就绪。等待导览指令下发')}
          </p>
        </div>
 
        {/* 手动调试与基础底盘校准 */}
        <div className="bg-slate-900 border border-slate-750 rounded-xl p-3 flex flex-col gap-2.5 text-xs">
          <span className="text-slate-400 font-bold text-[10px] uppercase">一键定位初始化标定 (Localization)</span>
          <div className="flex gap-2">
            <button
              onClick={() => onTriggerAction('localize')}
              className="flex-1 py-2 px-3 bg-amber-950 hover:bg-amber-900 text-amber-400 hover:text-amber-300 border border-amber-800 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
              title="初始化激光雷达反射AMCL粒子，机器人定位起点强制设为待机原点"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              待机桩定位自检
            </button>
            <button
              onClick={() => onTriggerAction('toggle-lidar')}
              className={`py-2 px-3 rounded-lg text-xs font-bold border transition cursor-pointer ${
                telemetry.status === RobotStatus.ERROR ? 'opacity-40 cursor-not-allowed' : 'hover:bg-slate-800'
              } ${
                telemetry.laserScan.length > 0 ? 'bg-blue-950/30 border-blue-800 text-blue-400' : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
            >
              激光线: {telemetry.laserScan.length > 0 ? '显示' : '隐藏'}
            </button>
          </div>
        </div>
 
        {/* 主导览流程触发器 */}
        <div className="flex-1 flex flex-col gap-2.5">
          <span className="text-slate-400 font-bold text-[10px] uppercase">选择讲解导览任务</span>
          <select
            value={selectedTaskId}
            onChange={(e) => onSelectTaskId(e.target.value)}
            disabled={telemetry.status === RobotStatus.MOVING || telemetry.status === RobotStatus.ACTION_PLAYING}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-300 outline-none focus:border-blue-500 disabled:opacity-50"
          >
            <option value="">-- 选择导览任务航线 --</option>
            {tasks.map(t => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
 
          {/* 流程遥控大按钮 */}
          <div className="grid grid-cols-2 gap-2 mt-1">
            {/* 启动或暂停 */}
            {telemetry.status === RobotStatus.MOVING || telemetry.status === RobotStatus.ACTION_PLAYING ? (
              <button
                onClick={() => onTriggerAction('pause')}
                className="py-3 px-4 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Pause className="w-4 h-4 fill-slate-950" />
                暂停导览
              </button>
            ) : telemetry.status === RobotStatus.PAUSED ? (
              <button
                onClick={() => onTriggerAction('resume')}
                className="py-3 px-4 bg-blue-500 hover:bg-blue-600 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-blue-500/10"
              >
                <Play className="w-4 h-4 fill-white" />
                恢复巡航
              </button>
            ) : (
              <button
                onClick={handleStartTaskClick}
                className="py-3 px-4 bg-blue-500 hover:bg-blue-600 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-blue-500/10"
              >
                <Play className="w-4 h-4 fill-white" />
                开始执行
              </button>
            )}
 
            {/* 结束 */}
            <button
              onClick={() => onTriggerAction('stop')}
              disabled={telemetry.status === RobotStatus.IDLE}
              className="py-3 px-4 bg-slate-700 hover:bg-slate-650 text-slate-200 disabled:opacity-50 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Square className="w-4 h-4" />
              结束复位
            </button>
          </div>
 
          {/* 物理级大急停按钮 */}
          <button
            onClick={() => onTriggerAction('stop')}
            className={`w-full py-4 text-xs font-black tracking-widest uppercase transition rounded-xl flex items-center justify-center gap-2 shadow-lg border cursor-pointer ${
              telemetry.emergencyStop
                ? 'bg-blue-950 text-blue-400 border-blue-800'
                : 'bg-rose-700 hover:bg-rose-600 text-white border-rose-500 animate-pulse'
            }`}
          >
            <Power className="w-4 h-4" />
            {telemetry.emergencyStop ? '恢复 / 释放硬件急停' : '🚨 EMERGENCY STOP (急停锁死)'}
          </button>
        </div>
      </div>
 
      {/* 2. 右侧：机器人遥测面板 (Telemetry) 与轨迹状态监测 */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        {/* 四大核心传感器仪表盘 */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          {/* 位置 Pose */}
          <div className="bg-slate-800 border border-slate-700 p-3 rounded-xl flex flex-col gap-1 shadow-sm">
            <div className="text-slate-400 font-bold uppercase text-[9px] tracking-wider flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-blue-400" />
              底盘位姿 Pose (X/Y/YAW)
            </div>
            <div className="text-base font-extrabold text-slate-100 font-mono mt-1">
              {Math.round(telemetry.x)} / {Math.round(telemetry.y)}
            </div>
            <div className="text-[10px] text-slate-400 font-mono">
              航向朝向角: {Math.round(telemetry.yaw)}°
            </div>
          </div>
 
          {/* 速度 Speed */}
          <div className="bg-slate-800 border border-slate-700 p-3 rounded-xl flex flex-col gap-1 shadow-sm">
            <div className="text-slate-400 font-bold uppercase text-[9px] tracking-wider flex items-center gap-1">
              <Gauge className="w-3.5 h-3.5 text-blue-400" />
              当前航向速度
            </div>
            <div className="text-base font-extrabold text-slate-100 font-mono mt-1">
              {telemetry.speed.toFixed(2)} m/s
            </div>
            <div className="text-[10px] text-slate-400 font-mono">
              限速上限: 1.00 m/s
            </div>
          </div>
 
          {/* 电量 Battery */}
          <div className="bg-slate-800 border border-slate-700 p-3 rounded-xl flex flex-col gap-1 shadow-sm">
            <div className="text-slate-400 font-bold uppercase text-[9px] tracking-wider flex items-center gap-1">
              <Battery className="w-3.5 h-3.5 text-indigo-400" />
              电池包电量 SoC
            </div>
            <div className="text-base font-extrabold text-slate-100 font-mono mt-1 flex items-center gap-1.5">
              <div className="w-full bg-slate-900 h-2.5 rounded-full overflow-hidden border border-slate-700 max-w-[50px]">
                <div
                  className={`h-full rounded-full ${telemetry.battery > 20 ? 'bg-indigo-500' : 'bg-rose-500'}`}
                  style={{ width: `${telemetry.battery}%` }}
                ></div>
              </div>
              <span>{Math.round(telemetry.battery)}%</span>
            </div>
            <div className="text-[10px] text-slate-400 font-mono">
              智能充放: {telemetry.status === RobotStatus.STANDBY ? '正在补充 24V' : '放电中'}
            </div>
          </div>
 
          {/* 避障状态 Lidar Obstacle */}
          <div className="bg-slate-800 border border-slate-700 p-3 rounded-xl flex flex-col gap-1 shadow-sm">
            <div className="text-slate-400 font-bold uppercase text-[9px] tracking-wider flex items-center gap-1">
              <AlertCircle className={`w-3.5 h-3.5 ${telemetry.obstacleDetected ? 'text-rose-500' : 'text-slate-500'}`} />
              雷达避障状态
            </div>
            <div className={`text-base font-extrabold mt-1 ${telemetry.obstacleDetected ? 'text-rose-500' : 'text-blue-400'}`}>
              {telemetry.obstacleDetected ? '⚠️ 探测到障碍' : '🟢 航路清空'}
            </div>
            <div className="text-[10px] text-slate-400 font-mono">
              避障刹车距离: 0.8m
            </div>
          </div>
        </div>
 
        {/* 2.2 任务流程状态航路点跟踪器 */}
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-3 flex flex-col gap-2 flex-1 shadow-sm">
          <span className="text-slate-400 font-bold text-[10px] uppercase">当前导览路线各展位进度跟踪</span>
          {activeTask ? (
            <div className="flex flex-col gap-2.5 py-1">
              <div className="text-xs text-slate-200 font-semibold flex justify-between">
                <span>运行中: {activeTask.name}</span>
                <span className="font-mono text-blue-400">循环次数: {activeTask.repeatCount === 0 ? '无限循环' : `1/${activeTask.repeatCount}`}</span>
              </div>
              
              {/* 节点气泡进度图 */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-1 text-[11px]">
                {activeTask.poiSequence.map((poiId, idx) => {
                  const poiObj = map.pois.find(p => p.id === poiId);
                  const isCurrent = telemetry.activePoiIndex === idx;
                  const isPassed = telemetry.activePoiIndex > idx;
 
                  return (
                    <div
                      key={`${poiId}-${idx}`}
                      className={`p-2 rounded-lg border flex flex-col gap-1.5 transition ${
                        isCurrent
                          ? 'bg-blue-950/40 border-blue-500/60 text-blue-300 font-extrabold shadow-inner'
                          : isPassed
                          ? 'bg-slate-900 border-slate-750 text-slate-500'
                          : 'bg-slate-900 border-slate-750 text-slate-650'
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <span className="font-mono text-[9px] uppercase">展位 #{idx + 1}</span>
                        {isPassed && <span className="text-blue-500 font-bold">✓</span>}
                        {isCurrent && <span className="text-blue-400 animate-pulse font-extrabold">▶ 驻留</span>}
                      </div>
                      <span className="truncate">{poiObj ? poiObj.name : poiId}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-500 text-xs">
              暂无处于执行状态的导览任务。请在左侧选择并点击“开始执行”
            </div>
          )}
        </div>
 
        {/* 2.3 底层硬件通信模拟 - 实时 ROS2 终端控制台 (Hardware logs) */}
        <div className="bg-slate-900 border border-slate-700 rounded-xl p-3 flex flex-col gap-2 h-[190px] shadow-inner">
          <div className="flex justify-between items-center border-b border-slate-800 pb-1.5">
            <div className="text-xs font-bold text-slate-400 flex items-center gap-1.5 font-mono">
              <Terminal className="w-3.5 h-3.5 text-blue-400" />
              ROS2 / Hardware Topic logs (物理连接仿真终端)
            </div>
            <button
              onClick={onClearLogs}
              className="text-[9px] text-slate-500 hover:text-slate-300 font-bold border border-slate-750 px-1.5 py-0.5 rounded transition cursor-pointer"
            >
              清屏
            </button>
          </div>
 
          {/* 日志终端显示 */}
          <div className="flex-1 overflow-y-auto font-mono text-[10px] leading-relaxed pr-1 flex flex-col gap-1 select-text">
            {topicLogs.map((log) => {
              let tagColor = 'text-blue-400';
              if (log.topic.includes('scan') || log.topic.includes('obstacle')) tagColor = 'text-rose-400';
              else if (log.topic.includes('cmd_vel')) tagColor = 'text-blue-400';
              else if (log.topic.includes('status')) tagColor = 'text-indigo-400';
 
              return (
                <div key={log.id} className="text-slate-300">
                  <span className="text-slate-500">[{log.timestamp}]</span>{' '}
                  <span className={`${tagColor} font-bold`}>{log.topic}</span>:{' '}
                  <span className="text-slate-400">{log.message}</span>
                </div>
              );
            })}
            <div ref={terminalEndRef} />
          </div>
        </div>
      </div>
 
      {/* ==================================== 3. 任务前置自检校验弹层 Modal ==================================== */}
      <AnimatePresence>
        {showValidation && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-slate-800 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl p-5 flex flex-col gap-4 text-xs text-slate-200"
            >
              <div className="border-b border-slate-700 pb-3 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-amber-500" />
                <div>
                  <h3 className="text-sm font-bold text-slate-200">FE-01 星动底座导航前置校验机制</h3>
                  <p className="text-[10px] text-slate-400">保障工业及访客物理安全，自动对硬件进行预加载排查</p>
                </div>
              </div>
 
              {/* 检查结果列 */}
              <div className="flex flex-col gap-2.5">
                {validationChecklist.map((item, idx) => (
                  <div key={idx} className="p-3 bg-slate-900 border border-slate-750 rounded-xl flex gap-3 items-start">
                    {item.passed ? (
                      <CheckCircle2 className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <h4 className="font-bold text-slate-300">{item.label}</h4>
                      <p className="text-[10px] text-slate-500 leading-relaxed mt-0.5">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
 
              {/* 底部确认操作 */}
              <div className="flex justify-end gap-2 border-t border-slate-700 pt-3">
                <button
                  onClick={() => setShowValidation(false)}
                  className="px-4 py-2 bg-slate-700 text-slate-400 hover:text-slate-200 hover:bg-slate-650 rounded-lg font-bold transition cursor-pointer"
                >
                  取消执行
                </button>
                <button
                  onClick={handleConfirmExecute}
                  className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg font-bold transition cursor-pointer shadow-md shadow-blue-500/10"
                >
                  确认并通过前置校验 (下发底盘)
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
