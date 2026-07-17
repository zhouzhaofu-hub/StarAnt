/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ClipboardList, Plus, Trash2, ArrowRight, Check, ArrowUp, ArrowDown } from 'lucide-react';
import { RobotMap, NavigationTask, POI } from '../types';

interface TaskAndCommandProps {
  map: RobotMap;
  tasks: NavigationTask[];
  onUpdateTasks: (tasks: NavigationTask[]) => void;
}

export default function TaskAndCommand({
  map,
  tasks,
  onUpdateTasks
}: TaskAndCommandProps) {
  // 任务管理状态
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [newTaskName, setNewTaskName] = useState('');
  const [taskForm, setTaskForm] = useState<Partial<NavigationTask>>({});
  
  // 用于弹窗/确认删除的 state (避免 iframe 限制的 window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // 1. 任务创建
  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskName.trim()) return;

    const newTask: NavigationTask = {
      id: `task-${Date.now()}`,
      name: newTaskName.trim(),
      poiSequence: [],
      repeatCount: 1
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

  // 3. 修改属性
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

  // 4. 勾选/取消勾选 POI 任务点
  const handleTogglePoiInSequence = (poiId: string, checked: boolean) => {
    if (!editingTaskId) return;
    const currentSeq = taskForm.poiSequence || [];
    
    let updatedSeq = [...currentSeq];
    if (checked) {
      // 勾选则追加到尾部
      updatedSeq.push(poiId);
    } else {
      // 取消勾选则全部滤除 (或只过滤第一个，极简模式下滤除所有该 ID 即可)
      updatedSeq = updatedSeq.filter(id => id !== poiId);
    }
    handleTaskFormChange('poiSequence', updatedSeq);
  };

  // 5. 调整点位在序列中的顺序 (上移/下移)
  const handleMovePoiInSequence = (index: number, direction: 'up' | 'down') => {
    const seq = [...(taskForm.poiSequence || [])];
    if (direction === 'up' && index > 0) {
      [seq[index], seq[index - 1]] = [seq[index - 1], seq[index]];
    } else if (direction === 'down' && index < seq.length - 1) {
      [seq[index], seq[index + 1]] = [seq[index + 1], seq[index]];
    }
    handleTaskFormChange('poiSequence', seq);
  };

  // 6. 确认并执行删除任务
  const handleConfirmDelete = (taskId: string) => {
    onUpdateTasks(tasks.filter(t => t.id !== taskId));
    if (editingTaskId === taskId) {
      setEditingTaskId(null);
      setTaskForm({});
    }
    setConfirmDeleteId(null);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full" id="navigation-tasks-编排-panel">
      {/* 确认删除浮层 */}
      {confirmDeleteId && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 p-5 rounded-xl max-w-sm w-full shadow-2xl flex flex-col gap-4">
            <h3 className="text-sm font-bold text-slate-100">⚠️ 二次确认删除任务</h3>
            <p className="text-xs text-slate-400">
              您确定要彻底删除该导览任务序列吗？此操作不可撤销。
            </p>
            <div className="flex justify-end gap-2.5 text-xs font-bold mt-2">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-750 text-slate-400 rounded-lg transition cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={() => handleConfirmDelete(confirmDeleteId)}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition cursor-pointer"
              >
                彻底删除
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 左侧：任务列表 */}
      <div className="lg:col-span-5 bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-4 shadow-md">
        <div className="border-b border-slate-750 pb-3 flex justify-between items-center">
          <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-blue-400" />
            导览航线任务序列库
          </h2>
          <span className="text-[10px] bg-slate-900 px-2 py-0.5 rounded border border-slate-750 text-slate-400 font-mono">
            总数: {tasks.length}
          </span>
        </div>

        {/* 1. 创建新任务 */}
        <form onSubmit={handleCreateTask} className="flex gap-2">
          <input
            type="text"
            placeholder="输入新导览任务名称 (必填)..."
            value={newTaskName}
            onChange={(e) => setNewTaskName(e.target.value)}
            className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 focus:border-blue-500 outline-none font-medium"
            required
          />
          <button
            type="submit"
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-md shadow-blue-500/10"
          >
            <Plus className="w-3.5 h-3.5" />
            创建
          </button>
        </form>

        {/* 2. 任务列表 */}
        <div className="flex flex-col gap-2 max-h-[350px] overflow-y-auto pr-1">
          {tasks.length === 0 ? (
            <div className="p-6 bg-slate-900 border border-slate-750 rounded-lg text-center text-xs text-slate-500">
              暂无已编排的任务。请在上方输入名称创建。
            </div>
          ) : (
            tasks.map(t => {
              const isEditing = editingTaskId === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => handleSelectTask(t)}
                  className={`p-3 rounded-lg border cursor-pointer flex justify-between items-center transition ${
                    isEditing
                      ? 'bg-blue-950/40 border-blue-500/50 text-blue-300 font-bold shadow-inner'
                      : 'bg-slate-900 border-slate-750 hover:border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs truncate">
                    <ClipboardList className={`w-4 h-4 ${isEditing ? 'text-blue-400' : 'text-slate-500'}`} />
                    <span className="truncate">{t.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-500 font-mono">
                      ({t.poiSequence.length} 个航点)
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteId(t.id);
                      }}
                      className="p-1 hover:bg-slate-800 text-slate-500 hover:text-rose-400 rounded transition cursor-pointer"
                      title="删除任务"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 右侧：编辑当前选择任务的 POI 顺序和全局循环数 */}
      <div className="lg:col-span-7 bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-4 shadow-md">
        {editingTaskId && taskForm.id ? (
          <div className="flex flex-col gap-4 text-xs h-full">
            <div className="flex justify-between items-center border-b border-slate-750 pb-2.5">
              <span className="font-bold text-slate-200">配置任务属性: {taskForm.name}</span>
              <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded border border-emerald-500/20 font-mono font-bold">
                待命启动
              </span>
            </div>

            {/* 名称和全局循环 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-900 p-3 rounded-xl border border-slate-750 shadow-inner">
              <div>
                <label className="block text-slate-400 mb-1 font-bold text-[10px] uppercase">航线任务名称</label>
                <input
                  type="text"
                  value={taskForm.name || ''}
                  onChange={(e) => handleTaskFormChange('name', e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-slate-200 focus:border-blue-500 outline-none font-medium text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-bold text-[10px] uppercase">全局循环次数 (0为死循环)</label>
                <input
                  type="number"
                  min={0}
                  value={taskForm.repeatCount ?? 1}
                  onChange={(e) => handleTaskFormChange('repeatCount', Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-slate-200 focus:border-blue-500 outline-none font-mono text-xs"
                />
              </div>
            </div>

            {/* 核心二选一勾选任务点和调整顺序 */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 flex-1">
              
              {/* 勾选任务点 (选择池) */}
              <div className="md:col-span-5 bg-slate-900 p-3 rounded-xl border border-slate-750 flex flex-col gap-2">
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">1. 勾选需要前往的任务点</span>
                <p className="text-[9px] text-slate-500 mb-1">按点击的先后顺序自动追加到航行路线中。</p>
                
                <div className="flex flex-col gap-1.5 overflow-y-auto max-h-[220px] pr-1">
                  {map.pois.map(p => {
                    const countInSequence = (taskForm.poiSequence || []).filter(id => id === p.id).length;
                    const isChecked = countInSequence > 0;

                    return (
                      <label
                        key={p.id}
                        className={`flex items-center justify-between p-2 rounded border cursor-pointer transition select-none ${
                          isChecked
                            ? 'bg-blue-950/20 border-blue-800/60 text-blue-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => handleTogglePoiInSequence(p.id, e.target.checked)}
                            className="rounded text-blue-500 focus:ring-blue-500 focus:ring-offset-slate-900"
                          />
                          <span className="text-xs truncate">{p.name}</span>
                        </div>
                        {countInSequence > 0 && (
                          <span className="text-[9px] bg-blue-500/20 text-blue-400 border border-blue-500/30 px-1.5 py-0.2 rounded-full font-bold">
                            ×{countInSequence}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 调整勾选顺序 (顺序列表) */}
              <div className="md:col-span-7 bg-slate-900 p-3 rounded-xl border border-slate-750 flex flex-col gap-2">
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">2. 调整勾选任务点的顺序</span>
                <p className="text-[9px] text-slate-500 mb-1">使用上下按键改变排队顺序，或点击删除。</p>

                {(!taskForm.poiSequence || taskForm.poiSequence.length === 0) ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-4 text-slate-600 border border-dashed border-slate-800 rounded">
                    尚未勾选任何任务点
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5 overflow-y-auto max-h-[220px] pr-1">
                    {taskForm.poiSequence.map((poiId, idx) => {
                      const poiObj = map.pois.find(p => p.id === poiId);
                      const isFirst = idx === 0;
                      const isLast = idx === (taskForm.poiSequence?.length || 1) - 1;

                      return (
                        <div
                          key={`${poiId}-${idx}`}
                          className="p-1.5 bg-slate-950 border border-slate-800 rounded flex items-center justify-between"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <span className="w-4.5 h-4.5 bg-blue-900/40 text-blue-400 border border-blue-800 rounded-full flex items-center justify-center text-[10px] font-black font-mono">
                              {idx + 1}
                            </span>
                            <span className="text-slate-300 font-medium truncate">
                              {poiObj ? poiObj.name : `未知标定位 [ID: ${poiId}]`}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMovePoiInSequence(idx, 'up')}
                              disabled={isFirst}
                              className="p-1 text-slate-500 hover:text-slate-350 disabled:opacity-20 cursor-pointer"
                              title="上调顺序"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMovePoiInSequence(idx, 'down')}
                              disabled={isLast}
                              className="p-1 text-slate-500 hover:text-slate-350 disabled:opacity-20 cursor-pointer"
                              title="下调顺序"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const seq = [...(taskForm.poiSequence || [])];
                                seq.splice(idx, 1);
                                handleTaskFormChange('poiSequence', seq);
                              }}
                              className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                              title="删除此航段"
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
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-12 text-slate-500 h-full">
            <ClipboardList className="w-12 h-12 text-slate-750 mb-3" />
            <p className="text-xs leading-relaxed max-w-xs">
              请先在左侧选择或者创建一个导览巡航任务序列，进行点位排序与次数属性配置。
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
