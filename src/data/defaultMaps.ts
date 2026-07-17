/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { RobotMap, NavigationTask, ShortcutCommand } from '../types';

export const DEFAULT_MAPS: RobotMap[] = [
  {
    id: 'map-stellar-gallery',
    name: '星蚁智能未来展厅 (默认地图)',
    isActive: true,
    width: 900,
    height: 550,
    gridResolution: 20, // 20像素代表1米
    pois: [
      {
        id: 'poi-standby',
        name: 'A-待机充电桩',
        x: 100,
        y: 280,
        yaw: 0,
        isStandbyPoint: true,
        speechBefore: '正在启动星蚁导览系统，初始化传感器定位中...',
        actionBefore: '点亮环形LED绿灯',
        speechDuring: '正在前往起始待机位',
        speechAfter: '定位初始化成功，电源已接入。机器人处于待命状态。',
        actionAfter: '进入低功耗待机状态',
        delayAfter: 2
      },
      {
        id: 'poi-metaverse',
        name: 'B-元宇宙沉浸区',
        x: 320,
        y: 120,
        yaw: 45,
        isStandbyPoint: false,
        speechBefore: '各位贵宾，请跟随我前往元宇宙沉浸式体验区。',
        actionBefore: '微笑点头',
        speechDuring: '前方转弯，请注意脚下安全。',
        speechAfter: '我们已到达元宇宙区。这里展示了最新的超轻量XR头显，支持4K视网膜级显示及空间音频追踪，让虚拟世界触手可及。',
        actionAfter: '摆头环视 & 双侧灯光闪烁',
        delayAfter: 8
      },
      {
        id: 'poi-quantum',
        name: 'C-量子芯片展台',
        x: 650,
        y: 150,
        yaw: -30,
        isStandbyPoint: false,
        speechBefore: '接下来，我们将去往展厅最核心的技术地带：量子芯片展台。',
        actionBefore: '指向右前方',
        speechDuring: '正在穿过主展区，环境良好，速度设定为0.8米每秒。',
        speechAfter: '这里展示的是星蚁第三代100量子比特超导处理器。它能在特定算法下提供数万倍于传统超级计算机的浮点算力。',
        actionAfter: '投射辅助光束',
        delayAfter: 6
      },
      {
        id: 'poi-cafe',
        name: 'D-智能咖啡吧',
        x: 750,
        y: 420,
        yaw: 180,
        isStandbyPoint: false,
        speechBefore: '走了这么久，我们去机器人咖啡吧歇歇脚，品尝一杯全自动调制的拿铁吧。',
        actionBefore: '手臂做邀请手势',
        speechDuring: '蚂蚁咖啡吧支持32种精选拉花，由双臂机器人协同调制，两分钟即可出杯。',
        speechAfter: '智能咖啡吧到了。欢迎大家使用手机扫码，自主挑选喜爱的咖啡口味，稍事休息。',
        actionAfter: '播放轻音乐',
        delayAfter: 10
      },
      {
        id: 'poi-mobility',
        name: 'E-未来出行走廊',
        x: 350,
        y: 450,
        yaw: 180,
        isStandbyPoint: false,
        speechBefore: '最后一站，我们将共同探索未来智慧出行的最新成果。',
        actionBefore: '前进灯带变更为蓝色',
        speechDuring: '正在穿越未来走廊。',
        speechAfter: '这就是星蚁智能网联概念底盘，支持四轮轮毂电机独立转向，能在狭窄室内完成零公里的坦克掉头。',
        actionAfter: '原地顺时针旋转90度演示',
        delayAfter: 7
      }
    ],
    forbiddenZones: [
      {
        id: 'zone-vip-room',
        name: '贵宾休息室 (禁行)',
        type: 'rect',
        points: [
          { x: 420, y: 220 },
          { x: 560, y: 350 }
        ]
      },
      {
        id: 'zone-server',
        name: '机房配电柜 (高危禁行)',
        type: 'rect',
        points: [
          { x: 50, y: 20 },
          { x: 180, y: 120 }
        ]
      }
    ],
    paths: [
      {
        id: 'path-s-b',
        fromPoiId: 'poi-standby',
        toPoiId: 'poi-metaverse',
        points: [
          { x: 100, y: 280 },
          { x: 220, y: 200 },
          { x: 320, y: 120 }
        ]
      },
      {
        id: 'path-b-c',
        fromPoiId: 'poi-metaverse',
        toPoiId: 'poi-quantum',
        points: [
          { x: 320, y: 120 },
          { x: 480, y: 90 },
          { x: 650, y: 150 }
        ]
      },
      {
        id: 'path-c-d',
        fromPoiId: 'poi-quantum',
        toPoiId: 'poi-cafe',
        points: [
          { x: 650, y: 150 },
          { x: 700, y: 280 },
          { x: 750, y: 420 }
        ]
      },
      {
        id: 'path-d-e',
        fromPoiId: 'poi-cafe',
        toPoiId: 'poi-mobility',
        points: [
          { x: 750, y: 420 },
          { x: 550, y: 450 },
          { x: 350, y: 450 }
        ]
      },
      {
        id: 'path-e-s',
        fromPoiId: 'poi-mobility',
        toPoiId: 'poi-standby',
        points: [
          { x: 350, y: 450 },
          { x: 200, y: 380 },
          { x: 100, y: 280 }
        ]
      }
    ]
  },
  {
    id: 'map-empty-floor',
    name: '新建空白地图 (未标定)',
    isActive: false,
    width: 900,
    height: 550,
    gridResolution: 20,
    pois: [
      {
        id: 'poi-empty-standby',
        name: '待命点(原点)',
        x: 100,
        y: 100,
        yaw: 0,
        isStandbyPoint: true,
        speechAfter: '初始化成功'
      }
    ],
    forbiddenZones: [],
    paths: []
  }
];

export const DEFAULT_TASKS: NavigationTask[] = [
  {
    id: 'task-full-tour',
    name: 'A-全馆精品科普导览任务',
    poiSequence: ['poi-standby', 'poi-metaverse', 'poi-quantum', 'poi-cafe', 'poi-mobility', 'poi-standby'],
    repeatCount: 1,
    speechOnMove: '正在前往下一科普展位，请保持安全距离。',
    actionOnMove: '闪烁巡航呼吸灯'
  },
  {
    id: 'task-quick-greet',
    name: 'B-核心科研专线讲解',
    poiSequence: ['poi-standby', 'poi-metaverse', 'poi-quantum', 'poi-standby'],
    repeatCount: 1,
    speechOnMove: '正在穿过展厅中庭，请勿阻挡避障路线。',
    actionOnMove: '播放科幻雷达音效'
  },
  {
    id: 'task-cafe-delivery',
    name: 'C-咖啡吧快捷招揽任务',
    poiSequence: ['poi-standby', 'poi-cafe', 'poi-standby'],
    repeatCount: 0, // 无限循环
    speechOnMove: '蚂蚁拉花咖啡，温暖您的探索旅程！'
  }
];

export const DEFAULT_COMMANDS: ShortcutCommand[] = [
  {
    id: 'cmd-1',
    name: '触发：全馆精品科普导览',
    keyCombo: 'Ctrl+1',
    taskIds: ['task-full-tour']
  },
  {
    id: 'cmd-2',
    name: '触发：核心科研专线',
    keyCombo: 'Ctrl+2',
    taskIds: ['task-quick-greet']
  }
];
