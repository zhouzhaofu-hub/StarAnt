/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ClipboardList, Keyboard, Plus, Trash2, ArrowRight, ShieldAlert, Check, HelpCircle, GripVertical } from 'lucide-react';
import { RobotMap, NavigationTask, ShortcutCommand, POI } from '../types';

interface TaskAndCommandProps {
  map: RobotMap;
  tasks: NavigationTask[];
  onUpdateTasks: (tasks: NavigationTask[]) => void;
  commands: ShortcutCommand[];
  onUpdateCommands: (commands: ShortcutCommand[]) => void;
}

export default function TaskAndCommand({
  map,
  tasks,
  onUpdateTasks,
  commands,
  onUpdateCommands
}: TaskAndCommandProps) {
  // 任务管理状态
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [newTaskName, setNewTaskName] = useState('');
  const [selectedPoiToAdd, setSelectedPoiToAdd] = useState('');
  const [taskForm, setTaskForm] = useState<Partial<NavigationTask>>({});

  // 快捷指令状态
  const [editingCmdId, setEditingCmdId] = useState<string | null>(null);
  const [newCmdName, setNewCmdName] = useState('');
  const [newCmdKey, setNewCmdKey] = useState('');
  const [selectedTaskToQueue, setSelectedTaskToQueue] = useState('');
  const [cmdForm, setCmdForm] = useState<Partial<ShortcutCommand>>({});
  const [keyCaptureActive, setKeyCaptureActive] = useState(false);

  // 1. 任务创建
  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskName.trim()) return;

    const newTask: NavigationTask = {
      id: `task-${Date.now()}`,
      name: newTaskName,
      poiSequence: map.pois.length >= 2 ? [map.pois[0].id, map.pois[1].id] : [],
      repeatCount: 1,
      speechOnMove: '正在向下一展点移动，请注意避让。',
      actionOnMove: '闪烁巡航灯圈'
    };

    onUpdateTasks([...tasks, newTask]);
    setNewTaskName('');
    setEditingTaskId(newTask.id);
    setTaskForm(newTask);
  };

  // 2. 选择编辑任务
  const handleSelectTask = (task: NavigationTask) => {
    setEditingTaskId(task.id);
    setTaskForm(task);
  };

  // 3. 修改正在编辑的任务属性
  const handleTaskFormChange = (key: keyof NavigationTask, value: any) => {
    const updated = { ...taskForm, [key]: value };
    setTaskForm(updated);

    const updatedTasks = tasks.map(t => {
      if (t.id === editingTaskId) {
        return { ...t, ...updated };
      }
      return t;
    });
    onUpdateTasks(updatedTasks);
  };

  // 4. 新增点位到任务序列中
  const handleAddPoiToSequence = () => {
    if (!selectedPoiToAdd || !editingTaskId) return;
    const currentSeq = taskForm.poiSequence || [];
    const updatedSeq = [...currentSeq, selectedPoiToAdd];
    handleTaskFormChange('poiSequence', updatedSeq);
    setSelectedPoiToAdd('');
  };

  // 5. 从任务序列中移除点位
  const handleRemovePoiFromSequence = (index: number) => {
    const currentSeq = taskForm.poiSequence || [];
    const updatedSeq = currentSeq.filter((_, i) => i !== index);
    handleTaskFormChange('poiSequence', updatedSeq);
  };

  // 6. 移动点位顺序 (上移/下移)
  const handleMovePoiInSequence = (index: number, direction: 'up' | 'down') => {
    const seq = [...(taskForm.poiSequence || [])];
    if (direction === 'up' && index > 0) {
      [seq[index], seq[index - 1]] = [seq[index - 1], seq[index]];
    } else if (direction === 'down' && index < seq.length - 1) {
      [seq[index], seq[index + 1]] = [seq[index + 1], seq[index]];
    }
    handleTaskFormChange('poiSequence', seq);
  };

  // 7. 删除任务
  const handleDeleteTask = (taskId: string) => {
    onUpdateTasks(tasks.filter(t => t.id !== taskId));
    // 同步清除绑定了此任务的快捷指令中的引用
    const updatedCmds = commands.map(cmd => ({
      ...cmd,
      taskIds: cmd.taskIds.filter(id => id !== taskId)
    }));
    onUpdateCommands(updatedCmds);

    if (editingTaskId === taskId) {
      setEditingTaskId(null);
      setTaskForm({});
    }
  };

  // 8. 创建快捷按键指令 (FC-01 / FC-02 覆盖冲突机制)
  const handleCreateCommand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCmdName.trim() || !newCmdKey.trim()) return;

    // FC-02 按键冲突处理规则：
    // 同一组合键只能绑定一个指令。新绑定发生时，旧绑定自动失效。
    const formattedKey = formatKeyCombo(newCmdKey);
    const conflictingCmd = commands.find(c => c.keyCombo.toLowerCase() === formattedKey.toLowerCase());
    
    let filteredCommands = [...commands];
    if (conflictingCmd) {
      // 移除旧绑定
      filteredCommands = filteredCommands.filter(c => c.id !== conflictingCmd.id);
      alert(`⚠️ 组合按键 [${formattedKey}] 发生冲突！原有快捷指令 [${conflictingCmd.name}] 已自动失效并覆盖。`);
    }

    const newCmd: ShortcutCommand = {
      id: `cmd-${Date.now()}`,
      name: newCmdName,
      keyCombo: formattedKey,
      taskIds: tasks.length > 0 ? [tasks[0].id] : []
    };

    onUpdateCommands([...filteredCommands, newCmd]);
    setNewCmdName('');
    setNewCmdKey('');
    setEditingCmdId(newCmd.id);
    setCmdForm(newCmd);
  };

  // 9. 按键键盘实时捕获
  const handleKeyDownCapture = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!keyCaptureActive) return;
    e.preventDefault();
    e.stopPropagation();

    const keys: string[] = [];
    if (e.ctrlKey) keys.push('Ctrl');
    if (e.shiftKey) keys.push('Shift');
    if (e.altKey) keys.push('Alt');

    // 排除 Modifier 键
    if (['Control', 'Shift', 'Alt', 'Meta'].indexOf(e.key) === -1) {
      // 转换美化
      let mainKey = e.key.toUpperCase();
      if (mainKey === ' ') mainKey = 'Space';
      keys.push(mainKey);
    }

    if (keys.length > 0) {
      const combo = keys.join('+');
      setNewCmdKey(combo);
      if (editingCmdId) {
        handleCmdFormChange('keyCombo', combo);
      }
    }
  };

  // 标准化格式
  const formatKeyCombo = (key: string): string => {
    return key.split('+').map(k => k.trim()).join('+');
  };

  // 10. 修改快捷指令属性
  const handleCmdFormChange = (key: keyof ShortcutCommand, value: any) => {
    let updated = { ...cmdForm, [key]: value };
    
    // 如果修改了 keyCombo 且发生冲突，需要执行冲突处理
    if (key === 'keyCombo') {
      const formatted = formatKeyCombo(value);
      updated.keyCombo = formatted;
      
      const conflicting = commands.find(c => c.id !== editingCmdId && c.keyCombo.toLowerCase() === formatted.toLowerCase());
      if (conflicting) {
        // 自动覆盖
        const remaining = commands.filter(c => c.id !== conflicting.id);
        const updatedCmds = remaining.map(c => {
          if (c.id === editingCmdId) return { ...c, ...updated };
          return c;
        });
        onUpdateCommands(updatedCmds);
        setCmdForm(updated);
        alert(`⚠️ 修改组合键冲突！原有绑定到 [${conflicting.name}] 的快捷键已失效覆盖。`);
        return;
      }
    }

    setCmdForm(updated);
    const updatedCmds = commands.map(c => {
      if (c.id === editingCmdId) {
        return { ...c, ...updated };
      }
      return c;
    });
    onUpdateCommands(updatedCmds);
  };

  // 11. 增加任务到指令队列中
  const handleAddTaskToCmdQueue = () => {
    if (!selectedTaskToQueue || !editingCmdId) return;
    const currentQueue = cmdForm.taskIds || [];
    const updatedQueue = [...currentQueue, selectedTaskToQueue];
    handleCmdFormChange('taskIds', updatedQueue);
    setSelectedTaskToQueue('');
  };

  // 12. 从指令队列中删除任务
  const handleRemoveTaskFromCmdQueue = (index: number) => {
    const currentQueue = cmdForm.taskIds || [];
    const updatedQueue = currentQueue.filter((_, i) => i !== index);
    handleCmdFormChange('taskIds', updatedQueue);
  };

  // 13. 删除快捷指令
  const handleDeleteCommand = (cmdId: string) => {
    onUpdateCommands(commands.filter(c => c.id !== cmdId));
    if (editingCmdId === cmdId) {
      setEditingCmdId(null);
      setCmdForm({});
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full" id="tasks-commands-configuration-panel">
      {/* ==================================== 左侧：任务序列编排库 ==================================== */}
      <div className="lg:col-span-6 bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-4 shadow-md">
        <div className="border-b border-slate-750 pb-3 flex justify-between items-center">
          <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-blue-400" />
            导览航线任务序列编排
          </h2>
          <span className="text-xs font-mono text-slate-500 font-bold">
            库容量: {tasks.length}
          </span>
        </div>

        {/* 1. 创建新任务表单 */}
        <form onSubmit={handleCreateTask} className="flex gap-2">
          <input
            type="text"
            placeholder="输入新导览任务名称..."
            value={newTaskName}
            onChange={(e) => setNewTaskName(e.target.value)}
            className="flex-1 bg-slate-900 border border-slate-750 rounded-lg px-3 py-2 text-xs text-slate-200 focus:border-blue-500 outline-none font-medium"
          />
          <button
            type="submit"
            className="px-3 py-2 bg-blue-950/40 text-blue-400 hover:bg-blue-900/30 border border-blue-850 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            创建
          </button>
        </form>

        {/* 2. 任务列表 */}
        <div className="flex flex-col gap-2 max-h-[160px] overflow-y-auto pr-1">
          {tasks.map(t => {
            const isEditing = editingTaskId === t.id;
            return (
              <div
                key={t.id}
                onClick={() => handleSelectTask(t)}
                className={`p-3 rounded-lg border cursor-pointer flex justify-between items-center transition ${
                  isEditing
                    ? 'bg-blue-950/40 border-blue-500/50 text-blue-300 font-semibold shadow-inner'
                    : 'bg-slate-900 border-slate-750 hover:border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold truncate">
                  <ClipboardList className="w-3.5 h-3.5 text-blue-550" />
                  <span className="truncate">{t.name}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[10px] text-slate-500 font-mono">
                    ({t.poiSequence.length} 个点位)
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteTask(t.id);
                    }}
                    className="p-1 hover:bg-slate-800 text-slate-500 hover:text-rose-400 rounded transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* 3. 任务高级配置与航路编排详情 */}
        <div className="flex-1 bg-slate-900 border border-slate-750 rounded-xl p-4 flex flex-col gap-3 min-h-[300px] shadow-inner">
          {editingTaskId && taskForm.id ? (
            <div className="flex flex-col gap-3 text-xs">
              <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                <span className="font-bold text-slate-200">航线配置: {taskForm.name}</span>
                <span className="text-[10px] text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20 font-bold">
                  Dijkstra拓扑导航
                </span>
              </div>

              {/* 循环执行和名称配置 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold text-[10px] uppercase">航线任务名称</label>
                  <input
                    type="text"
                    value={taskForm.name || ''}
                    onChange={(e) => handleTaskFormChange('name', e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded p-1.5 text-slate-200 font-medium focus:border-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold text-[10px] uppercase">全局循环执行次数 (0为死循环)</label>
                  <input
                    type="number"
                    value={taskForm.repeatCount ?? 1}
                    onChange={(e) => handleTaskFormChange('repeatCount', Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 rounded p-1.5 text-slate-200 focus:border-blue-500 outline-none font-mono"
                  />
                </div>
              </div>

              {/* 移动巡航广播广播与动作 (FT-03 并行机制) */}
              <div className="p-3 bg-slate-950 border border-slate-750 rounded-lg flex flex-col gap-2 shadow-inner">
                <div className="flex items-center gap-1 text-[10px] text-slate-400 font-bold uppercase">
                  <Check className="w-3.5 h-3.5 text-blue-400" />
                  FT-03 巡航阶段动作与播报并行配置
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-500 text-[9px] mb-1">巡航中广播词 (TTS)</label>
                    <input
                      type="text"
                      value={taskForm.speechOnMove || ''}
                      onChange={(e) => handleTaskFormChange('speechOnMove', e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded p-1.5 text-slate-200 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 text-[9px] mb-1">巡航肢体动作/灯效</label>
                    <input
                      type="text"
                      value={taskForm.actionOnMove || ''}
                      onChange={(e) => handleTaskFormChange('actionOnMove', e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded p-1.5 text-slate-200 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* 航点拓扑时序添加器 */}
              <div>
                <label className="block text-slate-400 mb-1 font-semibold text-[10px] uppercase">编排路径点序列 (按顺序导航)</label>
                <div className="flex gap-2 mb-2">
                  <select
                    value={selectedPoiToAdd}
                    onChange={(e) => setSelectedPoiToAdd(e.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-slate-300 outline-none focus:border-blue-500"
                  >
                    <option value="">-- 选择要添加的任务点 --</option>
                    {map.pois.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.isStandbyPoint ? '(待机原点)' : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddPoiToSequence}
                    disabled={!selectedPoiToAdd}
                    className="px-2.5 py-1.5 bg-slate-850 hover:bg-slate-750 text-blue-400 disabled:opacity-40 rounded border border-slate-700 text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                  >
                    加入队列
                  </button>
                </div>

                {/* 航点顺序展示与拖动 */}
                {(!taskForm.poiSequence || taskForm.poiSequence.length === 0) ? (
                  <div className="p-4 bg-slate-950/40 border border-slate-750 rounded-lg text-center text-slate-600">
                    本航道暂未添加任何任务点。请在上方选择点位加入。
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5 max-h-[170px] overflow-y-auto pr-1">
                    {taskForm.poiSequence.map((poiId, index) => {
                      const poiObj = map.pois.find(p => p.id === poiId);
                      const isFirst = index === 0;
                      const isLast = index === (taskForm.poiSequence?.length || 1) - 1;

                      return (
                        <div key={`${poiId}-${index}`} className="p-2 bg-slate-950 border border-slate-750 rounded flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 bg-blue-950/40 border border-blue-800/80 text-blue-400 rounded-full flex items-center justify-center text-[9px] font-bold">
                              {index + 1}
                            </span>
                            <span className="text-slate-300 font-medium">
                              {poiObj ? poiObj.name : `失效点位 [ID: ${poiId}]`}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {/* 顺序调换 */}
                            <button
                              type="button"
                              onClick={() => handleMovePoiInSequence(index, 'up')}
                              disabled={isFirst}
                              className="p-1 text-slate-500 hover:text-slate-300 hover:bg-slate-800 rounded disabled:opacity-30 cursor-pointer"
                              title="上移"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMovePoiInSequence(index, 'down')}
                              disabled={isLast}
                              className="p-1 text-slate-500 hover:text-slate-300 hover:bg-slate-800 rounded disabled:opacity-30 cursor-pointer"
                              title="下移"
                            >
                              ▼
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemovePoiFromSequence(index)}
                              className="p-1 text-slate-500 hover:text-rose-400 hover:bg-slate-800 rounded ml-2 cursor-pointer"
                              title="删除此航点"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-650">
              <ClipboardList className="w-10 h-10 text-slate-700 mb-2" />
              <p className="text-xs leading-relaxed">
                请先创建导览任务或选择现有任务列表，进行巡航多阶段（Before, Moving, After）动作编排。
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ==================================== 右侧：快捷组合按键指令库 ==================================== */}
      <div className="lg:col-span-6 bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-4 shadow-md">
        <div className="border-b border-slate-750 pb-3 flex justify-between items-center">
          <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-blue-400" />
            FC-01 物理遥控按键/键盘组合绑定
          </h2>
          <span className="text-xs font-mono text-slate-500 font-bold">
            绑定数: {commands.length}
          </span>
        </div>

        {/* 1. 创建按键指令表单 */}
        <form onSubmit={handleCreateCommand} className="flex flex-col gap-2 p-3 bg-slate-900 border border-slate-750 rounded-xl">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="快捷按键任务名称..."
              value={newCmdName}
              onChange={(e) => setNewCmdName(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 outline-none font-medium"
            />
            
            {/* 按键捕获输入 */}
            <div className="relative">
              <input
                type="text"
                placeholder={keyCaptureActive ? '正在录入按键...' : '点击这里按键录入...'}
                value={newCmdKey}
                onChange={(e) => setNewCmdKey(e.target.value)}
                onKeyDown={handleKeyDownCapture}
                onFocus={() => { setKeyCaptureActive(true); setNewCmdKey(''); }}
                onBlur={() => setKeyCaptureActive(false)}
                className={`w-full border rounded-lg px-2.5 py-1.5 text-xs text-center font-mono focus:border-blue-500 outline-none font-bold ${
                  keyCaptureActive
                    ? 'bg-blue-950/60 border-blue-500 text-blue-300 placeholder-blue-400'
                    : 'bg-slate-950 border-slate-700 text-amber-400 placeholder-slate-600'
                }`}
              />
              {keyCaptureActive && (
                <span className="absolute right-2.5 top-2.5 flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
                </span>
              )}
            </div>
          </div>
          <button
            type="submit"
            className="py-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 shadow-md shadow-blue-500/10 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            绑定全新快捷指令
          </button>
        </form>

        {/* 2. 快捷指令列表 */}
        <div className="flex flex-col gap-2 max-h-[160px] overflow-y-auto pr-1">
          {commands.map(cmd => {
            const isEditing = editingCmdId === cmd.id;
            return (
              <div
                key={cmd.id}
                onClick={() => { setEditingCmdId(cmd.id); setCmdForm(cmd); }}
                className={`p-3 rounded-lg border cursor-pointer flex justify-between items-center transition ${
                  isEditing
                    ? 'bg-blue-950/40 border-blue-500/50 text-blue-300 font-semibold shadow-inner'
                    : 'bg-slate-900 border-slate-750 hover:border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs truncate">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 bg-slate-950 border border-slate-750 text-amber-500 rounded-md shadow-sm">
                    {cmd.keyCombo}
                  </span>
                  <span className="truncate font-semibold text-slate-300">{cmd.name}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[10px] text-slate-500 font-mono">
                    (连环队列: {cmd.taskIds.length} 个)
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteCommand(cmd.id);
                    }}
                    className="p-1 hover:bg-slate-850 text-slate-500 hover:text-rose-400 rounded transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* 3. 指令详细任务队列配置 (支持多任务连环执行) */}
        <div className="flex-1 bg-slate-900 border border-slate-750 rounded-xl p-4 flex flex-col gap-3 min-h-[300px] shadow-inner">
          {editingCmdId && cmdForm.id ? (
            <div className="flex flex-col gap-3 text-xs">
              <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                <span className="font-bold text-slate-200">编辑快捷组合: {cmdForm.name}</span>
                <span className="text-[10px] text-amber-500 font-bold font-mono">
                  KEY: {cmdForm.keyCombo}
                </span>
              </div>

              {/* 冲突声明警告条 */}
              <div className="p-2 bg-amber-950/20 border border-amber-900/40 text-[10px] text-amber-400/90 rounded-lg flex gap-1.5 leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
                <span>
                  <strong>FC-02 按键冲突防护:</strong> 系统自动拦截键盘重名。若录入的按键发生重叠，上一规则将被无条件覆盖注销。
                </span>
              </div>

              {/* 任务系列配置 */}
              <div>
                <label className="block text-slate-400 mb-1 font-semibold text-[10px] uppercase">向指令队列尾部追加任务 (FIFO 顺序执行)</label>
                <div className="flex gap-2 mb-2">
                  <select
                    value={selectedTaskToQueue}
                    onChange={(e) => setSelectedTaskToQueue(e.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-slate-300 outline-none focus:border-blue-500"
                  >
                    <option value="">-- 选择可执行任务 --</option>
                    {tasks.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddTaskToCmdQueue}
                    disabled={!selectedTaskToQueue}
                    className="px-2.5 py-1.5 bg-slate-850 hover:bg-slate-750 text-blue-400 disabled:opacity-40 rounded border border-slate-700 text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                  >
                    追加至队列
                  </button>
                </div>

                {/* 按键队列展示 */}
                {(!cmdForm.taskIds || cmdForm.taskIds.length === 0) ? (
                  <div className="p-4 bg-slate-950/40 border border-slate-750 rounded-lg text-center text-slate-650">
                    该快捷键未绑定任何要执行的任务。请在上方选择任务追加。
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5 max-h-[170px] overflow-y-auto pr-1">
                    {cmdForm.taskIds.map((taskId, index) => {
                      const taskObj = tasks.find(t => t.id === taskId);
                      return (
                        <div key={`${taskId}-${index}`} className="p-2 bg-slate-950 border border-slate-750 rounded flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-blue-400 bg-blue-950/40 px-1.5 py-0.5 rounded font-bold border border-blue-900/40">
                              FIFO #{index + 1}
                            </span>
                            <span className="text-slate-300 font-semibold truncate">
                              {taskObj ? taskObj.name : `已删除任务 [ID: ${taskId}]`}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveTaskFromCmdQueue(index)}
                            className="p-1 text-slate-500 hover:text-rose-400 hover:bg-slate-850 rounded cursor-pointer"
                            title="从队列移除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-650">
              <Keyboard className="w-10 h-10 text-slate-700 mb-2" />
              <p className="text-xs leading-relaxed">
                点击上方列表选中一个快捷指令，即可编排多个任务的连环执行管道。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
