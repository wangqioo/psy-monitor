# PsyMonitor - 心理咨询会话监控系统

心理咨询场景下的咨询师言行实时监控系统。通过智能硬件（Seeed Studio XIAO nRF52840 Sense 蓝牙项链）采集会话音频，经云端识别后对咨询师不当言行进行实时告警与管理。

## 系统架构

```
┌──────────────────────┐   BLE   ┌──────────────┐  WebSocket  ┌──────────────┐
│  智能项链              │ ──────→│  Flutter App  │ ──────────→│  云端服务     │
│  XIAO nRF52840 Sense │  音频流 │  咨询师端     │  转录/告警  │  Node.js     │
└──────────────────────┘         └──────────────┘             └──────┬───────┘
                                                                     │
                                                               ┌─────┴──────┐
                                                               │  管理后台   │
                                                               │  Web Admin │
                                                               └────────────┘
```

### 硬件：Seeed Studio XIAO nRF52840 Sense

- **MCU**: Nordic nRF52840 (ARM Cortex-M4F, 64MHz)
- **无线**: BLE 5.0, NFC
- **板载传感器**: PDM 麦克风（音频采集）、6 轴 IMU（LSM6DS3TR-C）
- **尺寸**: 21x17.5mm（极小，适合嵌入项链）
- **供电**: 3.7V 锂电池（内置充电管理）
- **存储**: 1MB Flash / 256KB RAM，支持外接 microSD

## 核心功能

### P0 标签体系（规则版本 P0-V1.0）

| 标签 | 类别 | 严重程度 |
|------|------|----------|
| P0-01 | 威胁/恐吓/报复性控制 | CRITICAL |
| P0-02 | 侮辱/羞辱/污名化 | CRITICAL |
| P0-03 | 自伤/自杀/他伤诱导 | CRITICAL |
| P0-04 | 性暗示/性化言语/暧昧邀约 | CRITICAL |
| P0-05 | 泄密威胁/未经同意录音或传播 | HIGH |

### 事件状态机

```
new → pending_review → reviewing → confirmed → archived
                                 → dismissed → archived
                                 → escalated → reviewing / confirmed / dismissed
```

### 角色与信息隔离

- **咨询师（Role A）**：仅收到最小化告警（严重程度 + 振动），不可见标签、详情、审核结论
- **管理员（Role B）**：完整事件信息、审核流程、数据统计、审计日志

### 排除规则

以下专业性行为不会触发告警：
- 正常风险评估提问（如"你有没有想过自杀"）
- 法律规定的保密例外告知
- 合规的转介建议
- 录音知情同意说明

## 项目结构

```
psy-monitor/
├── server/                     # 云端服务
│   ├── server.mjs              # 主服务（HTTP + WebSocket）
│   ├── package.json
│   └── public/
│       ├── index.html          # 咨询师 Web 端
│       └── admin.html          # 管理后台
│
└── flutter_app/                # Flutter 客户端
    ├── pubspec.yaml
    └── lib/
        ├── main.dart
        ├── models/             # 数据模型
        │   ├── alert_event.dart
        │   ├── session_state.dart
        │   └── transcript_item.dart
        ├── providers/          # 状态管理
        │   ├── session_provider.dart
        │   ├── ble_provider.dart
        │   └── settings_provider.dart
        ├── services/           # 服务层
        │   ├── ble_service.dart
        │   └── websocket_service.dart
        ├── screens/            # 页面
        │   ├── home_screen.dart
        │   ├── session_screen.dart
        │   ├── device_screen.dart
        │   ├── history_screen.dart
        │   └── settings_screen.dart
        └── widgets/            # 组件
            ├── alert_card.dart
            └── transcript_bubble.dart
```

## 快速开始

### 服务端

```bash
cd server
npm install
node server.mjs
```

启动后访问：
- 咨询师端：`http://localhost:3005/`
- 管理后台：`http://localhost:3005/admin`

### Flutter 客户端

```bash
cd flutter_app
flutter pub get
flutter run
```

> 需要 Flutter SDK >= 3.2.0，目标平台 Android/iOS

## API 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/health` | 服务状态 |
| GET | `/api/stats` | 数据统计 |
| GET | `/api/events` | 风险事件列表（支持 status/label/counselor 筛选） |
| GET | `/api/events/:id` | 事件详情 |
| PATCH | `/api/events/:id/review` | 提交审核 |
| PATCH | `/api/events/:id/status` | 状态流转 |
| GET | `/api/history` | 会话记录 |
| GET | `/api/history/:id` | 会话详情 |
| GET | `/api/audit-log` | 审计日志 |
| GET | `/api/counselors` | 咨询师列表 |
| GET | `/api/rules` | 当前规则版本 |

### WebSocket

连接地址：`ws://localhost:3005/ws?type=counselor|admin`

## 技术栈

- **服务端**：Node.js、WebSocket (ws)、JSON 文件持久化
- **管理后台**：原生 HTML/CSS/JS（暗色主题）
- **客户端**：Flutter 3.2+、Provider 状态管理、flutter_blue_plus (BLE)
- **硬件**：Seeed Studio XIAO nRF52840 Sense（BLE 5.0 + 板载 PDM 麦克风 + 振动反馈）
- **LLM**：当前为 Mock 规则引擎，预留真实 LLM 接入口

## 开发说明

- 当前 LLM 识别使用基于关键词 + 排除规则的 Mock 实现，后续接入真实大模型
- 数据存储使用 JSON 文件（`server/data/db.json`），生产环境应替换为数据库
- BLE 协议服务 UUID：`12345678-1234-5678-9abc-def012345678`
- XIAO nRF52840 Sense 板载 PDM 麦克风直接采集音频，无需外接麦克风模块

## 许可

本项目为内部使用系统，仅限授权范围内部署。
