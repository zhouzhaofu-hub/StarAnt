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
  // 拦截前置校验弹层
  const [blockingErrors, setBlockingErrors] = useState<string[] | null>(null);
  const terminalEndRef = useRef<HTMLDivElement | null>(null);

  // 滚动日志到底部
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [topicLogs]);

  // 硬前置校验（必须通过以下 3 项校验方可运行）
  const handleStartTaskClick = () => {
    const errors: string[] = [];
    const taskObj = tasks.find(t => t.id === selectedTaskId);
    
    if (!taskObj) {
      alert('请先在下拉列表中选择一个待执行的导览任务序列！');
      return;
    }

    // 校验项 1：是否启用/激活了地图
    if (!map || !map.isActive) {
      errors.push('🔴 系统未启用当前地图：运行前必须有且仅有一张被设置为“启用”状态的平面环境地图。');
    }

    // 校验项 2：任务中的所有目标任务点是否均存在于启用地图中，且均有拓扑路径
    if (taskObj.poiSequence.length < 2) {
      errors.push('🔴 路径序列点数不足：执行导览任务至少需要编排 2 个或以上的标定任务点。');
    } else {
      const validation = validateNavigationTask(taskObj, map);
      if (!validation.isValid) {
        validation.errors.forEach(err => {
          errors.push(`🔴 航线拓扑断开或不合法：${err}`);
        });
      }
    }

    // 校验项 3：机器人当前是否处于空闲/就绪/可调度状态
    if (telemetry.emergencyStop) {
      errors.push('🔴 硬件阻断：底层急停锁死开关未释放，拒绝接受一切运动下发指令。');
    } else if (telemetry.status !== RobotStatus.IDLE && telemetry.status !== RobotStatus.STANDBY) {
      errors.push(`🔴 姿态冲突：机器人当前处于 [${telemetry.status}] 运行中，底盘任务队列非空，拒绝重叠调度。`);
    }

    // 如果有任何一项不通过，弹窗阻断执行
    if (errors.length > 0) {
      setBlockingErrors(errors);
      return;
    }

    // 校验通过，直接下发底盘开始自动导览
    onTriggerAction('start', selectedTaskId);
  };

  const activeTask = tasks.find(t => t.id === telemetry.activeTaskId);

  return (
    <div className="flex flex-col gap-5 h-full" id="execution-center-mvp-workspace">
      {/* 阻断警告弹窗 (Iframe 兼容、多状态硬核校验) */}
      <AnimatePresence>
        {blockingErrors && (
          <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-slate-900 border-2 border-rose-950 rounded-2xl w-full max-w-lg shadow-2xl p-6 flex flex-col gap-4 text-xs text-slate-200"
            >
              <div className="border-b border-rose-900/40 pb-3 flex items-center gap-3">
                <ShieldAlert className="w-6 h-6 text-rose-500 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-rose-400">星蚁导航系统 • 拦截前置校验失败</h3>
                  <p className="text-[10px] text-slate-400">为保障底盘和人员安全，必须通过全部 3 项硬核状态自检</p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 my-1.5 max-h-[250px] overflow-y-auto pr-1">
                {blockingErrors.map((err, idx) => (
                  <div key={idx} className="p-3 bg-rose-950/20 border border-rose-900/30 rounded-xl text-rose-350 leading-relaxed font-semibold">
                    {err}
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-800 pt-4">
                <button
                  onClick={() => setBlockingErrors(null)}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded-lg font-bold transition cursor-pointer"
                >
                  返回调整
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== 1. Sleek 3-Parameter Top Metrics Bar (三项监测数据) ==================== */}
      <div className="grid grid-cols-3 gap-4" id="essential-telemetry-three-metrics-bar">
        {/* 监测 1: 连接状态 */}
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-3.5 flex flex-col justify-between shadow-md">
          <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider block">1. 硬件连接状态</span>
          <div className="flex items-center gap-2 mt-1.5">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
            <span className="text-sm font-extrabold text-slate-100">物理连接在线</span>
          </div>
          <span className="text-[9px] text-slate-500 font-mono mt-1">ROS2 Bridge / Websocket Connected</span>
        </div>

        {/* 监测 2: 电量百分比 */}
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-3.5 flex flex-col justify-between shadow-md">
          <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider block">2. 电量百分比 (SoC)</span>
          <div className="flex items-center gap-2 mt-1.5 font-mono">
            <Battery className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="text-sm font-extrabold text-slate-100">{Math.round(telemetry.battery)}%</span>
          </div>
          <span className="text-[9px] text-slate-500 mt-1">
            {telemetry.status === RobotStatus.STANDBY ? '🔌 待机充电中' : '🔋 放电巡航中'}
          </span>
        </div>

        {/* 监测 3: 当前执行状态 */}
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-3.5 flex flex-col justify-between shadow-md">
          <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider block">3. 当前执行状态</span>
          <div className="flex items-center gap-2 mt-1.5">
            <span className={`w-2 h-2 rounded-full shrink-0 ${
              telemetry.status === RobotStatus.MOVING ? 'bg-blue-400 animate-pulse' :
              telemetry.status === RobotStatus.ACTION_PLAYING ? 'bg-indigo-400 animate-bounce' :
              telemetry.status === RobotStatus.PAUSED ? 'bg-amber-400' :
              telemetry.emergencyStop ? 'bg-rose-500' : 'bg-slate-400'
            }`}></span>
            <span className="text-sm font-extrabold text-slate-100">
              {telemetry.status === RobotStatus.MOVING ? '巡航中' :
               telemetry.status === RobotStatus.ACTION_PLAYING ? '讲解中' :
               telemetry.status === RobotStatus.PAUSED ? '已暂停' :
               telemetry.emergencyStop ? '急停锁定' :
               telemetry.status === RobotStatus.STANDBY ? '待机充电' : '空闲就绪'}
            </span>
          </div>
          <span className="text-[9px] text-slate-500 mt-1 line-clamp-1">
            {telemetry.currentActionText || '就绪，待命状态'}
          </span>
        </div>
      </div>

      {/* ==================== 2. 双栏布局：左操作，右监测 ==================== */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 flex-1">
        
        {/* 左侧操作控制面板 */}
        <div className="md:col-span-5 bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-4 shadow-md">
          <span className="text-slate-350 font-bold text-[10px] uppercase border-b border-slate-750 pb-2 flex items-center gap-1.5">
            <Radio className="w-4 h-4 text-blue-400" />
            主导览航线执行遥控器
          </span>

          {/* 任务下拉选择 */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] text-slate-400 font-bold">请选择待命导览巡航任务：</label>
            <select
              value={selectedTaskId}
              onChange={(e) => onSelectTaskId(e.target.value)}
              disabled={telemetry.status === RobotStatus.MOVING || telemetry.status === RobotStatus.ACTION_PLAYING}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-300 outline-none focus:border-blue-500 disabled:opacity-50 font-medium"
            >
              <option value="">-- 点击选择导览任务序列 --</option>
              {tasks.map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          {/* 动作播报状态背板 */}
          <div className="bg-slate-900 border border-slate-750 p-3 rounded-lg text-center flex flex-col gap-1 shadow-inner">
            <span className="text-[9px] text-slate-500 uppercase font-bold font-mono">Robot Voice / TTS Broadcaster</span>
            <p className="text-xs text-emerald-400 font-semibold line-clamp-2 min-h-[36px] flex items-center justify-center">
              📢 {telemetry.currentActionText || '传感器校准完毕，星蚁智能底盘静默守候中。'}
            </p>
          </div>

          {/* 主控制逻辑：Pause/Resume Toggle 及独立急停 */}
          <div className="flex flex-col gap-2.5 mt-auto">
            <div className="grid grid-cols-2 gap-2">
              {/* 1. 单个 Pause/Resume 切换大按键 */}
              {telemetry.status === RobotStatus.MOVING || telemetry.status === RobotStatus.ACTION_PLAYING ? (
                <button
                  onClick={() => onTriggerAction('pause')}
                  className="py-3 px-3 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow shadow-amber-500/10"
                >
                  <Pause className="w-4 h-4 fill-slate-950" />
                  ⏸️ 暂停导览
                </button>
              ) : telemetry.status === RobotStatus.PAUSED ? (
                <button
                  onClick={() => onTriggerAction('resume')}
                  className="py-3 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow shadow-emerald-500/10"
                >
                  <Play className="w-4 h-4 fill-white" />
                  ▶️ 恢复巡航
                </button>
              ) : (
                <button
                  onClick={handleStartTaskClick}
                  className="py-3 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow shadow-blue-500/10 animate-pulse"
                >
                  <Play className="w-4 h-4 fill-white" />
                  ▶️ 开始执行
                </button>
              )}

              {/* 2. 结束复位 (Stop) 按键 */}
              <button
                onClick={() => onTriggerAction('stop')}
                disabled={telemetry.status === RobotStatus.IDLE && !telemetry.activeTaskId}
                className="py-3 px-3 bg-slate-700 hover:bg-slate-650 text-slate-200 disabled:opacity-50 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Square className="w-4 h-4" />
                结束复位
              </button>
            </div>

            {/* 3. 独立且显眼的物理级红色大急停锁死按钮 (E-STOP, 无二次确认) */}
            <button
              onClick={() => onTriggerAction('stop')}
              className={`w-full py-3.5 text-xs font-black tracking-widest uppercase transition rounded-xl flex items-center justify-center gap-2 shadow-lg border cursor-pointer ${
                telemetry.emergencyStop
                  ? 'bg-blue-950 text-blue-400 border-blue-800'
                  : 'bg-rose-700 hover:bg-rose-600 text-white border-rose-500 animate-[pulse_1.8s_infinite]'
              }`}
            >
              <Power className="w-4 h-4" />
              {telemetry.emergencyStop ? '恢复并释放底座锁死' : '🚨 EMERGENCY STOP (红色极速急停)'}
            </button>
          </div>
        </div>

        {/* 右侧监测：展位航段进度与硬核日志 */}
        <div className="md:col-span-7 flex flex-col gap-4">
          
          {/* 进度跟踪 */}
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-2.5 shadow-md">
            <span className="text-slate-400 font-bold text-[10px] uppercase block">当前运行导览路线各展位进度进度条</span>
            {activeTask ? (
              <div className="flex flex-col gap-3 py-1">
                <div className="text-xs text-slate-200 font-semibold flex justify-between">
                  <span>活动航线: {activeTask.name}</span>
                  <span className="font-mono text-blue-400 font-bold">
                    状态: {telemetry.status === RobotStatus.MOVING ? '前往下一站' : '到达站位讲解'}
                  </span>
                </div>

                {/* 展点进度指示 */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-sans">
                  {activeTask.poiSequence.map((poiId, idx) => {
                    const poiObj = map.pois.find(p => p.id === poiId);
                    const isCurrent = telemetry.activePoiIndex === idx;
                    const isPassed = telemetry.activePoiIndex > idx;

                    return (
                      <div
                        key={`${poiId}-${idx}`}
                        className={`p-2.5 rounded-lg border flex flex-col gap-1 transition ${
                          isCurrent
                            ? 'bg-blue-950/40 border-blue-500/60 text-blue-300 font-bold shadow-inner'
                            : isPassed
                            ? 'bg-slate-900 border-slate-750 text-slate-500'
                            : 'bg-slate-900 border-slate-750 text-slate-600'
                        }`}
                      >
                        <div className="flex justify-between items-center text-[9px] font-mono font-bold">
                          <span>站点 #{idx + 1}</span>
                          {isPassed && <span className="text-blue-500">✓ 已达</span>}
                          {isCurrent && <span className="text-blue-400 animate-pulse">▶ 讲解中</span>}
                        </div>
                        <span className="truncate font-semibold text-xs mt-1">{poiObj ? poiObj.name : poiId}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-slate-500 text-xs font-semibold">
                目前无导览航线在执行中。请先配置并启动导览！
              </div>
            )}
          </div>

          {/* ROS2 通信实时仿真日志 */}
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-3 flex flex-col gap-2 h-[180px] shadow-inner">
            <div className="flex justify-between items-center border-b border-slate-800 pb-1.5">
              <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1.5 font-mono uppercase">
                <Terminal className="w-3.5 h-3.5 text-blue-400" />
                ROS2 Navigation & Hardware Node Feedback
              </span>
              <button
                onClick={onClearLogs}
                className="text-[9px] text-slate-500 hover:text-slate-300 font-bold border border-slate-700 px-2 py-0.5 rounded transition cursor-pointer"
              >
                清屏
              </button>
            </div>

            <div className="flex-1 overflow-y-auto font-mono text-[9px] leading-relaxed pr-1 flex flex-col gap-1">
              {topicLogs.map((log) => {
                let tagColor = 'text-blue-400';
                if (log.topic.includes('scan') || log.topic.includes('obstacle')) tagColor = 'text-rose-400';
                else if (log.topic.includes('cmd_vel')) tagColor = 'text-amber-400';
                else if (log.topic.includes('status')) tagColor = 'text-emerald-400';

                return (
                  <div key={log.id} className="text-slate-300">
                    <span className="text-slate-500 font-light">[{log.timestamp}]</span>{' '}
                    <span className={`${tagColor} font-bold`}>{log.topic}</span>:{' '}
                    <span className="text-slate-400 font-medium">{log.message}</span>
                  </div>
                );
              })}
              <div ref={terminalEndRef} />
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
