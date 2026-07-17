/**
 * @license
 * SPDX-License-Identifier: Apache-2.5
 */

import React, { useRef, useState } from 'react';
import { Map, MapPin, Plus, Download, Upload, Trash2, CheckCircle2, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, RotateCcw, RotateCw } from 'lucide-react';
import { RobotMap, POI, RobotTelemetry, RobotStatus } from '../types';
import { exportMapToJSON, importMapFromJSON } from '../utils/mapUtils';
import { PRESET_AUDIOS } from '../data/defaultMaps';

interface MapManagementProps {
  maps: RobotMap[];
  activeMapId: string;
  onSetActiveMap: (id: string) => void;
  onUpdateMap: (updatedMap: RobotMap) => void;
  onAddNewMap: (newMap: RobotMap) => void;
  selectedPOI: POI | null;
  onSelectPOI: (poi: POI | null) => void;
  telemetry: RobotTelemetry;
  onUpdateTelemetry: React.Dispatch<React.SetStateAction<RobotTelemetry>>;
}

export default function MapManagement({
  maps,
  activeMapId,
  onSetActiveMap,
  onUpdateMap,
  onAddNewMap,
  selectedPOI,
  onSelectPOI,
  telemetry,
  onUpdateTelemetry
}: MapManagementProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeMap = maps.find(m => m.id === activeMapId) || maps[0];
  
  const [newMapName, setNewMapName] = useState('');
  const [poiForm, setPoiForm] = useState<Partial<POI>>({});
  const [newPoiRecordedName, setNewPoiRecordedName] = useState('');

  // 同步表单
  React.useEffect(() => {
    if (selectedPOI) {
      setPoiForm(selectedPOI);
    } else {
      setPoiForm({});
    }
  }, [selectedPOI]);

  // 修改 POI 表单数据
  const handlePoiFormChange = (key: keyof POI, value: any) => {
    const updated = { ...poiForm, [key]: value };
    setPoiForm(updated);

    const updatedPois = activeMap.pois.map(p => {
      if (p.id === selectedPOI?.id) {
        return { ...p, ...updated };
      }
      return p;
    });

    onUpdateMap({
      ...activeMap,
      pois: updatedPois
    });
  };

  // 删除 POI
  const handleDeletePOI = (poiId: string) => {
    const updatedPois = activeMap.pois.filter(p => p.id !== poiId);
    // 同时删除与此 POI 相连的所有路径
    const updatedPaths = activeMap.paths.filter(
      p => p.fromPoiId !== poiId && p.toPoiId !== poiId
    );

    onUpdateMap({
      ...activeMap,
      pois: updatedPois,
      paths: updatedPaths
    });
    onSelectPOI(null);
  };

  // 新建空白地图
  const handleCreateEmptyMap = () => {
    if (!newMapName.trim()) return;
    const newId = `map-${Date.now()}`;
    const newMap: RobotMap = {
      id: newId,
      name: newMapName.trim(),
      isActive: false,
      width: 900,
      height: 550,
      gridResolution: 20,
      pois: [
        {
          id: `poi-standby-${Date.now()}`,
          name: '待机起始点',
          x: 150,
          y: 250,
          yaw: 0,
          isStandbyPoint: true,
          actionType: 'wait',
          delayAfter: 3,
          speechAfter: '定位初始化成功。机器人处于待命状态。'
        }
      ],
      forbiddenZones: [],
      paths: []
    };
    onAddNewMap(newMap);
    setNewMapName('');
  };

  // 导出 JSON/MAP 文件
  const handleExportMap = () => {
    const jsonStr = exportMapToJSON(activeMap);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeMap.name}.map`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // 触发选择导入文件
  const triggerImportFile = () => {
    fileInputRef.current?.click();
  };

  // 处理导入文件
  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const jsonStr = event.target?.result as string;
        const imported = importMapFromJSON(jsonStr);
        imported.id = `map-imported-${Date.now()}`;
        imported.name = `导入: ${imported.name}`;
        imported.isActive = false;
        
        onAddNewMap(imported);
        alert('🎉 地图文件导入并解析成功，已加入地图列表中！');
      } catch (err: any) {
        alert(`❌ 导入失败: ${err.message}`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // 遥控机器人底盘微动 (以实现打点标定)
  const handleRemoteControlMove = (dx: number, dy: number, dYaw: number) => {
    onUpdateTelemetry(prev => {
      const nextX = Math.max(10, Math.min(activeMap.width - 10, prev.x + dx));
      const nextY = Math.max(10, Math.min(activeMap.height - 10, prev.y + dy));
      const nextYaw = (prev.yaw + dYaw + 360) % 360;
      return {
        ...prev,
        x: nextX,
        y: nextY,
        yaw: nextYaw,
        status: RobotStatus.IDLE,
        currentActionText: `手控微动: 坐标(${Math.round(nextX)}, ${Math.round(nextY)}), 朝向 ${Math.round(nextYaw)}°`
      };
    });
  };

  // 录入当前位置为任务点
  const handleRecordCurrentLocation = () => {
    if (!newPoiRecordedName.trim()) {
      alert('请输入任务点展示名称！');
      return;
    }

    const newPoi: POI = {
      id: `poi-${Date.now()}`,
      name: newPoiRecordedName.trim(),
      x: Math.round(telemetry.x),
      y: Math.round(telemetry.y),
      yaw: Math.round(telemetry.yaw),
      isStandbyPoint: false,
      actionType: 'audio',
      audioFile: PRESET_AUDIOS[0]?.file || '',
      delayAfter: 5,
      speechAfter: `我们已经成功到达${newPoiRecordedName.trim()}。`
    };

    onUpdateMap({
      ...activeMap,
      pois: [...activeMap.pois, newPoi]
    });

    setNewPoiRecordedName('');
    alert(`📍 成功录入任务点 [${newPoi.name}]！(X: ${newPoi.x}, Y: ${newPoi.y}, Yaw: ${newPoi.yaw}°)`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full" id="map-management-tab">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImportFile}
        accept=".map,.json"
        className="hidden"
      />

      {/* 左侧：地图切换与生命周期管理 */}
      <div className="lg:col-span-4 bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-4 shadow-md">
        <div className="border-b border-slate-750 pb-3">
          <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <Map className="w-4 h-4 text-blue-400" />
            室内地图环境库
          </h2>
        </div>

        {/* 仅需输入地图名称创建地图 */}
        <div className="flex flex-col gap-2 bg-slate-900 border border-slate-750 rounded-lg p-2.5">
          <label className="text-[10px] text-slate-400 font-bold uppercase">新建一张空白地图</label>
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="输入新地图名称..."
              value={newMapName}
              onChange={(e) => setNewMapName(e.target.value)}
              className="flex-1 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 focus:border-blue-500 outline-none font-medium"
            />
            <button
              onClick={handleCreateEmptyMap}
              disabled={!newMapName.trim()}
              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded text-xs font-bold transition flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              创建
            </button>
          </div>
        </div>

        {/* 启用/切换地图选择列表 */}
        <div className="flex flex-col gap-2">
          <label className="text-[10px] text-slate-400 font-bold uppercase">启用平面环境地图</label>
          <div className="flex flex-col gap-2 max-h-[160px] overflow-y-auto pr-1">
            {maps.map(m => {
              const isActive = m.id === activeMapId;
              return (
                <div
                  key={m.id}
                  onClick={() => onSetActiveMap(m.id)}
                  className={`p-3 rounded-lg border transition cursor-pointer flex justify-between items-center ${
                    isActive
                      ? 'bg-blue-950/40 border-blue-500/50 text-blue-350 shadow-inner font-semibold'
                      : 'bg-slate-900 border-slate-750 hover:border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs truncate">
                    <Map className={`w-3.5 h-3.5 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
                    <span className="truncate">{m.name}</span>
                  </div>
                  {isActive ? (
                    <span className="text-[9px] bg-blue-500/20 text-blue-400 border border-blue-500/30 px-2 py-0.5 rounded-full font-bold">
                      当前启用
                    </span>
                  ) : (
                    <span className="text-[9px] text-slate-500 hover:text-slate-300 font-medium">
                      启用
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 地图批量导入导出备份 */}
        <div className="grid grid-cols-2 gap-2 border-t border-slate-750 pt-3">
          <button
            onClick={handleExportMap}
            className="py-1.5 px-2 bg-slate-700 text-slate-200 hover:bg-slate-650 border border-slate-600 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer"
            title="导出当前高精地图数据"
          >
            <Download className="w-3.5 h-3.5" />
            导出地图 `.map`
          </button>
          <button
            onClick={triggerImportFile}
            className="py-1.5 px-2 bg-slate-700 text-blue-400 hover:bg-slate-650 hover:text-blue-300 border border-slate-600 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer"
            title="导入已有环境数据"
          >
            <Upload className="w-3.5 h-3.5" />
            导入地图 `.map`
          </button>
        </div>
      </div>

      {/* 右侧：高精任务点 (POI) 标定与播报配置 */}
      <div className="lg:col-span-8 bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-4 shadow-md">
        <h2 className="text-sm font-semibold text-slate-200 border-b border-slate-750 pb-3 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-400" />
            地图任务点标定与极简动作编排
          </span>
          <span className="text-xs text-slate-400 font-normal">
            共 {activeMap.pois.length} 个标定任务点
          </span>
        </h2>

        {/* 遥控打点器 / 手动微动遥控器 (摇杆) */}
        <div className="bg-slate-900 border border-slate-750 rounded-xl p-3 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-amber-500 font-bold uppercase tracking-wider">🎯 第一步: 底盘摇杆标定工具 (摇杆打点避免坐标偏移)</span>
            <p className="text-[10px] text-slate-400">遥控当前机器人移动至物理点位后，一键记录坐标。</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            {/* 摇杆按键键盘 */}
            <div className="md:col-span-5 flex flex-col items-center gap-1">
              <div className="text-[9px] text-slate-400 font-mono mb-1">物理运动微调 (5px/15°)</div>
              <div className="grid grid-cols-3 gap-1.5 w-36">
                <button
                  type="button"
                  onClick={() => handleRemoteControlMove(-5, -5, 0)}
                  className="p-1.5 bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-400 rounded transition cursor-pointer"
                  title="左上"
                >
                  ↖️
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoteControlMove(0, -10, 0)}
                  className="p-1.5 bg-blue-950/40 hover:bg-blue-900/40 border border-blue-800 text-blue-400 rounded font-bold transition cursor-pointer flex justify-center"
                  title="前进"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoteControlMove(5, -5, 0)}
                  className="p-1.5 bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-400 rounded transition cursor-pointer"
                  title="右上"
                >
                  ↗️
                </button>

                <button
                  type="button"
                  onClick={() => handleRemoteControlMove(-10, 0, 0)}
                  className="p-1.5 bg-blue-950/40 hover:bg-blue-900/40 border border-blue-800 text-blue-400 rounded font-bold transition cursor-pointer flex justify-center"
                  title="向左"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <div className="flex flex-col gap-1 items-center justify-center font-mono text-[9px] text-slate-500 border border-slate-800 bg-slate-950 rounded">
                  <span>ANT</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoteControlMove(10, 0, 0)}
                  className="p-1.5 bg-blue-950/40 hover:bg-blue-900/40 border border-blue-800 text-blue-400 rounded font-bold transition cursor-pointer flex justify-center"
                  title="向右"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleRemoteControlMove(-5, 5, 0)}
                  className="p-1.5 bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-400 rounded transition cursor-pointer"
                  title="左下"
                >
                  ↙️
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoteControlMove(0, 10, 0)}
                  className="p-1.5 bg-blue-950/40 hover:bg-blue-900/40 border border-blue-800 text-blue-400 rounded font-bold transition cursor-pointer flex justify-center"
                  title="后退"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoteControlMove(5, 5, 0)}
                  className="p-1.5 bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-400 rounded transition cursor-pointer"
                  title="右下"
                >
                  ↘️
                </button>
              </div>

              {/* 旋转底盘控制 */}
              <div className="flex gap-2 mt-1.5">
                <button
                  type="button"
                  onClick={() => handleRemoteControlMove(0, 0, -15)}
                  className="px-2 py-1 bg-slate-800 hover:bg-slate-750 border border-slate-700 text-amber-500 rounded text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                  title="逆时针旋转15度"
                >
                  <RotateCcw className="w-3 h-3" />
                  自旋L
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoteControlMove(0, 0, 15)}
                  className="px-2 py-1 bg-slate-800 hover:bg-slate-750 border border-slate-700 text-amber-500 rounded text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                  title="顺时针旋转15度"
                >
                  <RotateCw className="w-3 h-3" />
                  自旋R
                </button>
              </div>
            </div>

            {/* 记录当前位置表单 */}
            <div className="md:col-span-7 flex flex-col gap-2.5 bg-slate-950 p-3 rounded-lg border border-slate-800">
              <span className="text-[10px] text-slate-400 font-bold uppercase">当前姿态数据 (Real-time Odom)</span>
              <div className="grid grid-cols-3 gap-2 text-[11px] font-mono text-slate-300">
                <div className="bg-slate-900 px-2 py-1.5 rounded border border-slate-800">X: {Math.round(telemetry.x)}px</div>
                <div className="bg-slate-900 px-2 py-1.5 rounded border border-slate-800">Y: {Math.round(telemetry.y)}px</div>
                <div className="bg-slate-900 px-2 py-1.5 rounded border border-slate-800">Yaw: {Math.round(telemetry.yaw)}°</div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] text-slate-400">输入任务点名称后，一键记录该位置</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="输入新任务点名称 (例: 芯片展区)..."
                    value={newPoiRecordedName}
                    onChange={(e) => setNewPoiRecordedName(e.target.value)}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 outline-none font-medium"
                  />
                  <button
                    onClick={handleRecordCurrentLocation}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-md shadow-emerald-500/10"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    记录坐标
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* 任务点列表 */}
          <div className="md:col-span-4 flex flex-col gap-1.5 max-h-[300px] overflow-y-auto pr-1">
            <span className="text-[10px] text-slate-400 font-bold uppercase mb-1 block">已选标定点列表</span>
            {activeMap.pois.length === 0 ? (
              <div className="p-4 bg-slate-900 border border-slate-750 rounded-lg text-center text-xs text-slate-500">
                本图暂无点位。
              </div>
            ) : (
              activeMap.pois.map(p => {
                const isSelected = selectedPOI?.id === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => onSelectPOI(p)}
                    className={`p-2 rounded-lg border text-xs cursor-pointer flex justify-between items-center transition ${
                      isSelected
                        ? 'bg-blue-950/40 border-blue-500/50 text-blue-300 font-bold shadow-inner'
                        : 'bg-slate-900 border-slate-750 hover:border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <MapPin className={`w-3.5 h-3.5 ${p.isStandbyPoint ? 'text-amber-500' : 'text-blue-500'}`} />
                      <span className="truncate">{p.name}</span>
                    </div>
                    {p.isStandbyPoint && (
                      <span className="text-[9px] font-bold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                        待机桩
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* 表单编辑面板：极度简化的动作配置 */}
          <div className="md:col-span-8 bg-slate-900 border border-slate-750 rounded-xl p-4 flex flex-col gap-3 min-h-[300px] shadow-inner text-xs">
            {selectedPOI ? (
              <div className="flex flex-col gap-3.5 text-xs">
                {/* 标题 */}
                <div className="flex justify-between items-center border-b border-slate-750 pb-2.5">
                  <span className="font-bold text-slate-200">编辑任务点：{poiForm.name}</span>
                  <button
                    onClick={() => handleDeletePOI(selectedPOI.id)}
                    className="p-1 hover:bg-rose-950 text-rose-400 hover:text-rose-200 border border-transparent hover:border-rose-800 rounded transition cursor-pointer"
                    title="直接删除此任务点"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* 坐标与Yaw朝向角 */}
                <div className="grid grid-cols-3 gap-2 font-mono">
                  <div>
                    <label className="block text-slate-500 mb-1 text-[9px] uppercase">X 坐标 (px)</label>
                    <input
                      type="number"
                      value={poiForm.x || 0}
                      onChange={(e) => handlePoiFormChange('x', Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-700 rounded p-1 text-slate-200 text-center outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1 text-[9px] uppercase">Y 坐标 (px)</label>
                    <input
                      type="number"
                      value={poiForm.y || 0}
                      onChange={(e) => handlePoiFormChange('y', Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-700 rounded p-1 text-slate-200 text-center outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1 text-[9px] uppercase">Yaw (0-360°)</label>
                    <input
                      type="number"
                      value={poiForm.yaw || 0}
                      onChange={(e) => handlePoiFormChange('yaw', Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-700 rounded p-1 text-slate-200 text-center outline-none"
                    />
                  </div>
                </div>

                {/* 点位名称 */}
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold text-[10px] uppercase">任务展示位名称</label>
                  <input
                    type="text"
                    value={poiForm.name || ''}
                    onChange={(e) => handlePoiFormChange('name', e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-slate-200 focus:border-blue-500 outline-none font-medium"
                    placeholder="例: C-量子芯片展区"
                  />
                </div>

                {/* 极简动作配置：仅支持“到达后”动作 */}
                <div className="border-t border-slate-750 pt-3 flex flex-col gap-3">
                  <h4 className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-400" />
                    “到达任务点后”执行动作 (仅可配置一项)
                  </h4>

                  {/* 动作类型单选切换 */}
                  <div className="flex gap-4 p-2 bg-slate-950 rounded border border-slate-750">
                    <label className="flex items-center gap-1.5 text-slate-350 cursor-pointer font-semibold">
                      <input
                        type="radio"
                        name="actionType"
                        value="audio"
                        checked={poiForm.actionType === 'audio' || !poiForm.actionType}
                        onChange={() => {
                          handlePoiFormChange('actionType', 'audio');
                          // 自动设置第一个 preset audio
                          if (!poiForm.audioFile) {
                            handlePoiFormChange('audioFile', PRESET_AUDIOS[0].file);
                          }
                        }}
                        className="text-blue-500 bg-slate-950 border-slate-700"
                      />
                      ① 播放指定语音文件 (Audio)
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-350 cursor-pointer font-semibold">
                      <input
                        type="radio"
                        name="actionType"
                        value="wait"
                        checked={poiForm.actionType === 'wait'}
                        onChange={() => {
                          handlePoiFormChange('actionType', 'wait');
                          if (!poiForm.delayAfter) {
                            handlePoiFormChange('delayAfter', 5);
                          }
                        }}
                        className="text-blue-500 bg-slate-950 border-slate-700"
                      />
                      ② 原地安全静默等待 (Wait)
                    </label>
                  </div>

                  {/* 条件渲染具体的配置选项 */}
                  {(poiForm.actionType === 'audio' || !poiForm.actionType) ? (
                    <div className="flex flex-col gap-2 p-2.5 bg-slate-950/60 rounded border border-slate-800">
                      <label className="block text-slate-400 text-[10px] mb-1">选择预设讲解语音文件 (.mp3 / 下拉选择)</label>
                      <select
                        value={poiForm.audioFile || ''}
                        onChange={(e) => {
                          const file = e.target.value;
                          handlePoiFormChange('audioFile', file);
                          // 自动同步一个到达后播报的文本以便可视化
                          const matchedLabel = PRESET_AUDIOS.find(a => a.file === file)?.label || '';
                          handlePoiFormChange('speechAfter', `播放音频: ${matchedLabel}`);
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-300 outline-none focus:border-blue-500"
                      >
                        <option value="">-- 选择预设音频讲解文件 --</option>
                        {PRESET_AUDIOS.map(audio => (
                          <option key={audio.file} value={audio.file}>
                            {audio.label}
                          </option>
                        ))}
                      </select>
                      <div className="text-[10px] text-slate-500 mt-1">
                        机器人到达该展示位后，底盘将自动定姿旋转对齐，并启动声卡硬件解码播放所选语音。
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2 p-2.5 bg-slate-950/60 rounded border border-slate-800">
                      <label className="block text-slate-400 text-[10px] mb-1">原地静默驻留时间 (1-60秒)</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={poiForm.delayAfter || 5}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            handlePoiFormChange('delayAfter', val);
                            handlePoiFormChange('speechAfter', `原地静默等待 ${val} 秒`);
                          }}
                          className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-slate-200 outline-none font-mono text-center w-20"
                        />
                        <span className="text-slate-400">秒</span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-1">
                        机器人到达该站位后，原地挂起停留，讲解员可进行线下人工解说，时间到达后将自动移向下一目标。
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500">
                <MapPin className="w-10 h-10 text-slate-750 mb-2" />
                <p className="text-xs leading-relaxed max-w-xs">
                  请在左侧选择已标定任务点。可以通过摇杆移动机器人并点击“记录坐标”来完美创建新任务点。
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
