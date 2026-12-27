# 鲸隙 Xingxi Live · 抖音 AI 虚拟主播工作室

把直播间的弹幕交给虚拟主播阿鲸。鲸隙负责挑选要回的消息、安排语音和表情，并在观众发言时让正在讲的故事暂停。

**Xingxi Live** is a local AI VTuber studio for Douyin live chat. It includes a Node.js server, browser-based stage controls, a danmaku queue, speech planning and a local chat bridge.

## 先试弹幕队列

需要 Node.js 24。以下命令使用模拟消息，不需要直播账号、API 密钥或付费服务。

```sh
git clone https://github.com/dongqi01/xingxi-live.git
cd xingxi-live/prototype
npm ci
node --test tests/interaction-queue.test.mjs
npm test
```

例如，同一位观众连发两遍「晚上好」，队列会把它们合成一个回复候选。模型给出答复后，消息先保留，等语音播完才标记为已处理。可以从[队列测试](prototype/tests/interaction-queue.test.mjs)看完整调用过程。

## 启动本地服务

在 prototype 目录运行 `npm start`，打开 [健康检查](http://localhost:18766/api/health) 或 [工作室](http://localhost:18766/)。建议在 Windows 上运行。服务仅供本机使用，请勿把端口直接暴露到公网。

- **模型和语音**　按需把 [.env.example](prototype/.env.example) 复制到同目录的 `.env`，只填写你自己使用的服务。模型及语音请求可能把输入发送到相应服务并产生费用。可选的 [Python 语音桥](prototype/voice.py) 依赖见 [requirements.txt](prototype/requirements.txt)。
- **抖音弹幕**　[弹幕桥](prototype/lib/douyin-bridge.mjs) 对接本地消息源。需要自行准备获授权的消息源，启动服务器不会自动接入直播间。
- **素材范围**　公开版提供工作室源码。角色模型与贴图、直播录像、音乐、定制音色、故事正文、训练语料和内部制作工具未随附。未配置素材时，依赖它们的画面、歌舞和节目可能留空或加载失败。故事库默认留空，可用[构建脚本](tools/night-stories/build-library.mjs)接入自有内容。

## 从哪里改起

| 目标 | 代码入口 |
| --- | --- |
| 调整弹幕优先级、去重和批量回复 | [互动队列](prototype/public/interaction-queue.js) · [繁忙直播间](prototype/public/busy-room.js) |
| 判断观众意图，安排回复 | [意图识别](prototype/public/viewer-intent.js) · [回复规划](prototype/lib/reply-planning.mjs) |
| 控制语音节奏与故事中断 | [语音规划](prototype/lib/speech-planner.mjs) · [故事调度](prototype/public/night-stories.js) |
| 理解直播服务和浏览器端如何串联 | [HTTP 服务](prototype/server.mjs) · [前端入口](prototype/public/app-v04.js) · [播出画面](prototype/public/broadcast.js) |

## 贡献与授权

欢迎提交可用模拟输入复现的 Issue 和 Pull Request。请附 Node.js 版本、复现步骤和相关测试。提交前检查暂存区，排除凭据、Cookie、观众标识和直播日志。

本项目自有源码采用 [MIT License](LICENSE)。[vendor](prototype/public/vendor/) 中的 Three.js、three-vrm、three-vrm-animation 保留各自的许可证和版权声明。项目与抖音平台无官方隶属关系。
