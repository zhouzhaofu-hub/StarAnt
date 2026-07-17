/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import { Map, MapPin, Plus, Save, Download, Upload, Ban, Trash2, CheckCircle2, ShieldAlert } from 'lucide-react';
import { RobotMap, POI, ForbiddenZone } from '../types';
import { exportMapToJSON, importMapFromJSON } from '../utils/mapUtils';

interface MapManagementProps {
  maps: RobotMap[];
  activeMapId: string;
  onSetActiveMap: (id: string) => void;
  onUpdateMap: (updatedMap: RobotMap) => void;
  onAddNewMap: (newMap: RobotMap) => void;
  selectedPOI: POI | null;
  onSelectPOI: (poi: POI | null) => void;
}

export default function MapManagement({
  maps,
  activeMapId,
  onSetActiveMap,
  onUpdateMap,
  onAddNewMap,
  selectedPOI,
  onSelectPOI
}: MapManagementProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeMap = maps.find(m => m.id === activeMapId) || maps[0];
  const [poiForm, setPoiForm] = useState<Partial<POI>>({});

  // 当外部选中的POI更新时同步表单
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

    // 实时同步回全局地图状态中
    const updatedPois = activeMap.pois.map(p => {
      if (p.id === selectedPOI?.id) {
        // 如果将当前设为待机点，需先清空其他所有待机点标识
        if (key === 'isStandbyPoint' && value === true) {
          return { ...p, ...updated, isStandbyPoint: true };
        }
        return { ...p, ...updated };
      } else {
        // 其他点重置 standby
        if (key === 'isStandbyPoint' && value === true) {
          return { ...p, isStandbyPoint: false };
        }
      }
      return p;
    });

    onUpdateMap({
      ...activeMap,
      pois: updatedPois
    });
  };

  // 删除当前选中的 POI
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

  // 快捷重置为待机点
  const handleSetAsStandby = (poiId: string) => {
    const updatedPois = activeMap.pois.map(p => ({
      ...p,
      isStandbyPoint: p.id === poiId
    }));
    onUpdateMap({
      ...activeMap,
      pois: updatedPois
    });
    if (selectedPOI?.id === poiId) {
      setPoiForm(prev => ({ ...prev, isStandbyPoint: true }));
    }
  };

  // 删除禁区
  const handleDeleteZone = (zoneId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onUpdateMap({
      ...activeMap,
      forbiddenZones: activeMap.forbiddenZones.filter(z => z.id !== zoneId)
    });
  };

  // 新增一个空白地图
  const handleCreateEmptyMap = () => {
    const newId = `map-${Date.now()}`;
    const newMap: RobotMap = {
      id: newId,
      name: `新建室内地图-${maps.length + 1}`,
      isActive: false,
      width: 900,
      height: 550,
      gridResolution: 20,
      pois: [
        {
          id: `poi-standby-${Date.now()}`,
          name: '起始待机桩',
          x: 150,
          y: 250,
          yaw: 0,
          isStandbyPoint: true,
          speechBefore: '系统已成功启动，正在完成待机点标定定位。',
          speechAfter: '待机点校准完成，设备可以进入运动流程。',
          delayAfter: 3
        }
      ],
      forbiddenZones: [],
      paths: []
    };
    onAddNewMap(newMap);
  };

  // 导出 JSON 文件
  const handleExportMap = () => {
    const jsonStr = exportMapToJSON(activeMap);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeMap.name}.json`;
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
        // 修改 ID 避免与现有冲突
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
    // 重置 input 值以便重复导入同名文件
    e.target.value = '';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full" id="map-management-tab">
      {/* 隐藏的文件上传元素 */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImportFile}
        accept=".json"
        className="hidden"
      />

      {/* 左侧：地图切换与生命周期管理 */}
      <div className="lg:col-span-4 bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-4 shadow-md">
        <div className="flex items-center justify-between border-b border-slate-750 pb-3">
          <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <Map className="w-4 h-4 text-blue-400" />
            地图库全生命周期
          </h2>
          <button
            onClick={handleCreateEmptyMap}
            className="p-1 text-blue-400 hover:bg-blue-950/40 border border-blue-800 rounded transition text-xs flex items-center gap-1 font-semibold cursor-pointer"
            title="新建一张空白地图"
          >
            <Plus className="w-3.5 h-3.5" />
            新建空白
          </button>
        </div>

        {/* 激活地图选择列表 */}
        <div className="flex flex-col gap-2 max-h-[160px] overflow-y-auto pr-1">
          {maps.map(m => {
            const isActive = m.id === activeMapId;
            return (
              <div
                key={m.id}
                onClick={() => onSetActiveMap(m.id)}
                className={`p-3 rounded-lg border transition cursor-pointer flex justify-between items-center ${
                  isActive
                    ? 'bg-blue-950/40 border-blue-500/50 text-blue-350 shadow-inner'
                    : 'bg-slate-900 border-slate-750 hover:border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold truncate">
                  <Map className={`w-3.5 h-3.5 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
                  <span className="truncate">{m.name}</span>
                </div>
                {isActive && (
                  <span className="text-[10px] bg-blue-500/20 text-blue-400 border border-blue-500/30 px-2 py-0.5 rounded-full font-bold">
                    当前启用
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* 地图批量导入导出备份 */}
        <div className="grid grid-cols-2 gap-2 border-t border-slate-750 pt-3">
          <button
            onClick={handleExportMap}
            className="py-2 px-3 bg-slate-700 text-slate-200 hover:bg-slate-650 border border-slate-600 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            导出当前 `.json`
          </button>
          <button
            onClick={triggerImportFile}
            className="py-2 px-3 bg-slate-700 text-blue-400 hover:bg-slate-650 hover:text-blue-300 border border-slate-600 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            导入备份 `.json`
          </button>
        </div>

        {/* 禁区展示面板 */}
        <div className="border-t border-slate-750 pt-4 flex flex-col gap-3">
          <h3 className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
            <Ban className="w-3.5 h-3.5 text-rose-500" />
            安全禁行防区管理 ({activeMap.forbiddenZones.length})
          </h3>
          {activeMap.forbiddenZones.length === 0 ? (
            <div className="p-4 bg-slate-900 border border-slate-750 rounded-lg text-center text-[11px] text-slate-500">
              暂未绘制禁区。请在顶部切换为“绘制禁区模式”并在地图上拖拽生成。
            </div>
          ) : (
            <div className="flex flex-col gap-2 max-h-[160px] overflow-y-auto pr-1">
              {activeMap.forbiddenZones.map(zone => (
                <div key={zone.id} className="p-2 bg-slate-900 border border-slate-750/80 rounded-lg flex justify-between items-center text-xs">
                  <div className="flex items-center gap-1.5 text-slate-300 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                    <span>{zone.name}</span>
                  </div>
                  <button
                    onClick={(e) => handleDeleteZone(zone.id, e)}
                    className="p-1 hover:bg-slate-800 text-slate-500 hover:text-rose-400 rounded transition cursor-pointer"
                    title="删除此禁区"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 右侧：高精任务点 (POI) 标定与播报配置 */}
      <div className="lg:col-span-8 bg-slate-800 border border-slate-700 rounded-xl p-4 flex flex-col gap-4 shadow-md">
        <h2 className="text-sm font-semibold text-slate-200 border-b border-slate-750 pb-3 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-400" />
            任务点 (POI) 属性标定及语音编排
          </span>
          <span className="text-xs text-slate-400 font-normal">
            共 {activeMap.pois.length} 个点位已标定
          </span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* 任务点列表 */}
          <div className="md:col-span-4 flex flex-col gap-2 max-h-[360px] overflow-y-auto pr-1">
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
                    className={`p-2.5 rounded-lg border text-xs cursor-pointer flex justify-between items-center transition ${
                      isSelected
                        ? 'bg-blue-950/40 border-blue-500/50 text-blue-300 font-bold shadow-inner'
                        : 'bg-slate-900 border-slate-750 hover:border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <MapPin className={`w-3.5 h-3.5 ${p.isStandbyPoint ? 'text-amber-500' : 'text-slate-500'}`} />
                      <span className="truncate">{p.name}</span>
                    </div>
                    {p.isStandbyPoint && (
                      <span className="text-[9px] font-bold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                        待机
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* 表单编辑面板 */}
          <div className="md:col-span-8 bg-slate-900 border border-slate-750 rounded-xl p-4 flex flex-col gap-3 min-h-[300px] shadow-inner">
            {selectedPOI ? (
              <div className="flex flex-col gap-3.5 text-xs">
                {/* 顶部标题与快速动作 */}
                <div className="flex justify-between items-center border-b border-slate-750 pb-2.5">
                  <span className="font-bold text-slate-200">编辑：{poiForm.name}</span>
                  <div className="flex gap-2">
                    {!poiForm.isStandbyPoint && (
                      <button
                        onClick={() => handlePoiFormChange('isStandbyPoint', true)}
                        className="px-2 py-1 bg-amber-950/80 text-amber-400 hover:bg-amber-900 border border-amber-800 rounded transition text-[10px] font-bold cursor-pointer"
                      >
                        标记为全局待机点
                      </button>
                    )}
                    <button
                      onClick={() => handleDeletePOI(selectedPOI.id)}
                      className="p-1 hover:bg-rose-950 text-rose-400 hover:text-rose-200 border border-transparent hover:border-rose-800 rounded transition cursor-pointer"
                      title="删除此任务点"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 坐标与Yaw朝向角 */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold text-[10px] uppercase">X 轴脉冲坐标 (px)</label>
                    <input
                      type="number"
                      value={poiForm.x || 0}
                      onChange={(e) => handlePoiFormChange('x', Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-700 rounded p-1.5 text-slate-200 font-mono focus:border-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold text-[10px] uppercase">Y 轴脉冲坐标 (px)</label>
                    <input
                      type="number"
                      value={poiForm.y || 0}
                      onChange={(e) => handlePoiFormChange('y', Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-700 rounded p-1.5 text-slate-200 font-mono focus:border-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold text-[10px] uppercase">YAW 驻停角 (0-360°)</label>
                    <input
                      type="number"
                      value={poiForm.yaw || 0}
                      onChange={(e) => handlePoiFormChange('yaw', Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-700 rounded p-1.5 text-slate-200 font-mono focus:border-blue-500 outline-none"
                    />
                  </div>
                </div>

                {/* 点位名称 */}
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold text-[10px] uppercase">展示位/任务点名称</label>
                  <input
                    type="text"
                    value={poiForm.name || ''}
                    onChange={(e) => handlePoiFormChange('name', e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-slate-200 focus:border-blue-500 outline-none font-medium"
                    placeholder="例如: C-量子芯片展区"
                  />
                </div>

                {/* 前置/后置业务行为流配置 */}
                <div className="border-t border-slate-750 pt-3">
                  <h4 className="text-[11px] font-bold text-slate-300 mb-2.5 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-400" />
                    机器人动作序列与讲解词 (播报脚本)
                  </h4>
                  <div className="flex flex-col gap-3">
                    {/* 到达播报 */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-slate-400 mb-1 text-[10px]">到达点位后讲解词 (TTS)</label>
                        <textarea
                          rows={2}
                          value={poiForm.speechAfter || ''}
                          onChange={(e) => handlePoiFormChange('speechAfter', e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-slate-200 focus:border-blue-500 outline-none resize-none"
                          placeholder="例如: 这里是XX展台，展示的是..."
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1 text-[10px]">到达后演示动作/手势</label>
                        <input
                          type="text"
                          value={poiForm.actionAfter || ''}
                          onChange={(e) => handlePoiFormChange('actionAfter', e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-slate-200 focus:border-blue-500 outline-none"
                          placeholder="例如: 举手邀请 / 原地旋转"
                        />
                      </div>
                    </div>

                    {/* 移动前播报 */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-slate-400 mb-1 text-[10px]">启动移动前预警词</label>
                        <input
                          type="text"
                          value={poiForm.speechBefore || ''}
                          onChange={(e) => handlePoiFormChange('speechBefore', e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-slate-200 focus:border-blue-500 outline-none"
                          placeholder="例如: 正在出发，请前方人员避让..."
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1 text-[10px]">到达后驻留展示时间 (秒)</label>
                        <input
                          type="number"
                          value={poiForm.delayAfter || 0}
                          onChange={(e) => handlePoiFormChange('delayAfter', Number(e.target.value))}
                          className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-slate-200 focus:border-blue-500 outline-none"
                          placeholder="延时驻留"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
                <MapPin className="w-10 h-10 text-slate-600 mb-2 animate-bounce" />
                <p className="text-xs text-slate-400 font-medium leading-relaxed">
                  请点击左侧列表，或在地图上双击、右键选中一个 POI，即可在此处标定机器人高精位姿，编排语音播报和肢体动作序列。
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
