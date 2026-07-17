/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Pose {
  x: number;
  y: number;
  yaw: number; // 朝向角 (角度，0-360度)
}

export interface POI {
  id: string;
  name: string;
  x: number;
  y: number;
  yaw: number;
  isStandbyPoint: boolean;
  // 点位特定的语音播报/动作配置
  speechBefore?: string; // 移动前播报
  actionBefore?: string; // 移动前动作
  speechDuring?: string; // 移动中语音
  speechAfter?: string;  // 到达后播报
  actionAfter?: string;  // 到达后动作
  delayAfter?: number;   // 到达后延时 (秒)
  
  // MVP 极简动作配置扩展
  actionType?: 'audio' | 'wait'; // 'audio' or 'wait'
  audioFile?: string;            // preset audio name
}

export interface ForbiddenZone {
  id: string;
  name: string;
  type: 'rect' | 'polygon';
  points: { x: number; y: number }[]; // 坐标点，矩形只需对角两点，多边形为顶点列表
}

export interface PathTopology {
  id: string;
  fromPoiId: string;
  toPoiId: string;
  points: { x: number; y: number }[]; // 直线或折线路径的关键点集
}

export interface RobotMap {
  id: string;
  name: string;
  isActive: boolean;
  width: number;  // 模拟地图宽度 (px)
  height: number; // 模拟地图高度 (px)
  pois: POI[];
  forbiddenZones: ForbiddenZone[];
  paths: PathTopology[];
  gridResolution: number; // 每米像素数 (e.g. 20px = 1m)
  gridData?: number[][]; // 栅格占用概率 (若有，用于避障)
}

export interface NavigationTask {
  id: string;
  name: string;
  poiSequence: string[]; // POI ID 序列
  repeatCount: number; // 循环次数，0为无限
  // 全局覆盖动作
  speechOnMove?: string;
  actionOnMove?: string;
}

export interface ShortcutCommand {
  id: string;
  name: string;
  keyCombo: string; // 如 'Ctrl+1', 'Ctrl+Shift+A'
  taskIds: string[]; // 任务队列ID集
}

export enum RobotStatus {
  IDLE = 'IDLE',
  MOVING = 'MOVING',
  PAUSED = 'PAUSED',
  ACTION_PLAYING = 'ACTION_PLAYING',
  ERROR = 'ERROR',
  STANDBY = 'STANDBY',
}

export interface RobotTelemetry {
  status: RobotStatus;
  x: number;
  y: number;
  yaw: number;
  battery: number;
  isLocalized: boolean; // 定位是否成功
  activeTaskId: string | null;
  activePoiIndex: number;
  speed: number; // 当前速度 (m/s)
  currentActionText: string; // 正在播放的语音/动作
  emergencyStop: boolean;
  obstacleDetected: boolean;
  laserScan: { angle: number; range: number }[]; // 激光雷达扫描模拟
}

export interface ROS2TopicLog {
  id: string;
  timestamp: string;
  topic: string;
  type: string;
  message: string;
}
