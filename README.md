# 鲸隙 Xingxi Live · 抖音 AI 虚拟主播工作室

鲸隙用 Node.js 和浏览器搭建本地虚拟直播间。观众发弹幕时，AI 主播阿鲸可以暂停故事、挑选问题、生成回复，再用语音和表情回应。你也可以单独使用弹幕队列、点歌和语音调度模块。

**Xingxi Live** is an open-source AI VTuber studio for Douyin. It connects a local WebSocket chat feed to a browser-based avatar stage, with danmaku scheduling, LLM replies and text-to-speech (TTS).

<p align="center">
  <a href="docs/images/ajing-studio.png"><img width="32%" src="docs/images/ajing-studio.png" alt="深海信箱，虚拟主播阿鲸在海底房间等待观众提问"></a>
  <a href="docs/images/ajing-singing.png"><img width="32%" src="docs/images/ajing-singing.png" alt="弹幕点歌，阿鲸手持麦克风，画面显示歌名和演唱进度"></a>
  <a href="docs/images/ajing-story.png"><img width="32%" src="docs/images/ajing-story.png" alt="深海连载，阿鲸闭眼讲述窗台上的小珠子"></a>
</p>

**历史直播间预览** · 从左到右为 [深海信箱](docs/images/ajing-studio.png)、[弹幕点歌](docs/images/ajing-singing.png)、[深海连载](docs/images/ajing-story.png)。点击图片查看原图。

> 截图来自阿鲸的历史制作环境。公开版包含工作室源码，角色模型、贴图、曲库和定制音色需自行准备。只想试试弹幕处理逻辑，可以直接运行下面的离线测试。

## 快速开始

安装 Node.js 24 和 Git。以下测试使用模拟弹幕，无需抖音账号或 API 密钥。

```sh
git clone https://github.com/dongqi01/xingxi-live.git
cd xingxi-live/prototype
npm ci
node --test tests/interaction-queue.test.mjs
npm test
```

**测试看什么？** 同一位观众连发两遍「晚上好」，队列会把它们合成一个回复候选。模型给出答复后，消息先保留，等语音播完才标记为已处理。可以从[队列测试](prototype/tests/interaction-queue.test.mjs)看完整调用过程。

## 本地启动与抖音弹幕接入

在 prototype 目录运行 `npm start`，打开 [健康检查](http://localhost:18766/api/health) 或 [工作室](http://localhost:18766/)。建议在 Windows 上运行。服务仅供本机使用，请勿把端口直接暴露到公网。

- **DeepSeek 与豆包语音**　按需把 [.env.example](prototype/.env.example) 复制到同目录的 `.env`，只填写你自己使用的服务。模型及语音请求可能把输入发送到相应服务并产生费用。可选的 [Python 语音桥](prototype/voice.py) 依赖见 [requirements.txt](prototype/requirements.txt)。
- **抖音弹幕**　[弹幕桥](prototype/lib/douyin-bridge.mjs) 默认连接本机 WebSocket 消息源 `ws://127.0.0.1:8888`，处理评论、点赞、进场、关注和礼物事件。需要自行准备获授权的消息源，启动服务器不会自动接入直播间。
- **素材范围**　公开版提供工作室源码。角色模型与贴图、直播录像、音乐、定制音色、故事正文、训练语料和内部制作工具未随附。未配置素材时，依赖它们的画面、歌舞和节目可能留空或加载失败。故事库默认留空，可用[构建脚本](tools/night-stories/build-library.mjs)接入自有内容。

## 从直播场景找到源码

| 目标 | 代码入口 |
| --- | --- |
| 调整弹幕优先级、去重和批量回复 | [互动队列](prototype/public/interaction-queue.js) · [繁忙直播间](prototype/public/busy-room.js) |
| 判断观众意图，安排回复 | [意图识别](prototype/public/viewer-intent.js) · [回复规划](prototype/lib/reply-planning.mjs) |
| 控制语音节奏与故事中断 | [语音规划](prototype/lib/speech-planner.mjs) · [故事调度](prototype/public/night-stories.js) |
| 处理点歌和连载节目 | [点歌请求](prototype/public/song-requests.js) · [深海连载](prototype/public/deep-sea-serial.js) · [夜间故事](prototype/public/night-stories.js) |
| 理解直播服务和浏览器端如何串联 | [HTTP 服务](prototype/server.mjs) · [前端入口](prototype/public/app-v04.js) · [播出画面](prototype/public/broadcast.js) |

## 贡献与授权

欢迎用模拟弹幕复现问题并[提交 Issue](https://github.com/dongqi01/xingxi-live/issues/new)，也欢迎提交 Pull Request。请附 Node.js 版本、复现步骤和相关测试。提交前检查暂存区，排除凭据、Cookie、观众标识和直播日志。

本项目自有源码采用 [MIT License](LICENSE)。截图仅作效果展示，代码许可不涵盖截图中的角色美术与其他素材。[vendor](prototype/public/vendor/) 中的 Three.js、three-vrm、three-vrm-animation 保留各自的许可证和版权声明。项目与抖音平台无官方隶属关系。
