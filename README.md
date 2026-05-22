# 录音音量波形组件

这是一个可在手机浏览器运行、也可添加到手机桌面作为独立应用使用的录音音量波形组件实现。组件接收实时录音音量或 PCM 数据，将音量映射成 `12dp - 58dp` 的竖向圆角条，并按时间从右向左平滑滚动，动画参考 iPhone「语音备忘录」。

## 运行方式

由于浏览器录音能力需要安全上下文，请使用本地服务打开页面：

```bash
python -m http.server 5173
```

然后访问：

```text
http://localhost:5173
```

在手机上预览时，让手机和电脑处于同一局域网，并访问电脑的局域网 IP 地址加端口，例如：

```text
http://192.168.1.10:5173
```

如果手机浏览器因为非 HTTPS 限制无法打开麦克风，可以点击页面中的示例按钮查看同样的波形动画。电脑本机访问 `localhost` 时通常可以直接使用麦克风。

## 安装到手机桌面

项目已实现 PWA 能力，包含 `manifest.webmanifest`、`sw.js` 和桌面图标。

- Android Chrome：打开页面后，如果浏览器满足安装条件，页面会显示「+」按钮，点击即可安装到桌面；也可以在浏览器菜单中选择“添加到主屏幕”。
- iPhone Safari：打开页面后，点击分享按钮，再选择“添加到主屏幕”。安装后会以独立应用窗口启动。
- 安装后页面会缓存核心文件，后续可以从手机桌面直接打开。

注意：真实录音仍依赖浏览器或 WebView 的麦克风权限。生产环境建议使用 HTTPS 部署。

## 文件结构

```text
.
├── index.html   页面结构和控制按钮
├── styles.css   移动端样式和波形容器
├── app.js       波形组件、录音输入和示例数据源
├── sw.js        PWA 离线缓存
├── manifest.webmanifest
├── component/
│   ├── voice-waveform.js 可复用组件
│   ├── embed.html        App WebView 接入页
│   └── README.md         App 接入说明
├── icons/
│   ├── icon.svg
│   ├── icon-192.png
│   └── icon-512.png 桌面图标
└── README.md    项目说明
```

## 页面操作

- 「开始录音」：请求麦克风权限，并使用真实录音音量驱动波形。
- 「~」：使用模拟音量数据驱动波形，方便无麦克风权限时验收动画。
- 「+」：浏览器支持安装时，将应用安装到手机桌面。
- 「↺」：清空当前波形并回到初始状态。

## 已实现能力

- 实时接收麦克风录音音量。
- 支持外部传入归一化音量：`appendVolume(volume)`。
- 支持外部传入 PCM 数据：`appendPcmData(buffer)`。
- 波形条高度固定映射在 `12dp - 58dp`。
- 相邻波形条间隔为 `6dp`。
- 最新波形从右侧出现，历史波形向左连续移动。
- 使用指数平滑降低录音音量抖动。
- 支持开始、停止、重置和示例数据。
- 支持 PWA 安装到手机桌面，独立窗口运行。
- 支持 Service Worker 缓存核心文件。
- Canvas 按设备像素比适配高清屏。
- 页面适配手机安全区域和窄屏宽度。

## 核心组件接口

组件类在 `app.js` 中实现，并挂载到 `window.VoiceWaveform`，可以被业务代码复用。
当前页面创建的实例也挂载在 `window.voiceWaveform`，便于调试和验收。

```js
const waveform = new VoiceWaveform(canvas, {
  minBarHeight: 12,
  maxBarHeight: 58,
  barWidth: 7,
  barGap: 6,
  sampleInterval: 90,
});

waveform.start();
waveform.appendVolume(0.8);
waveform.appendPcmData(shortArray);
waveform.stop();
waveform.reset();
```

## 接入 App 端

如果已有原生 App，推荐不要加载完整演示页，而是加载专用桥接页：

```text
component/embed.html
```

App 端需要做两件事：

1. WebView 开启 JavaScript。
2. App 申请并透传麦克风权限。

推荐由原生录音层计算音量，然后把归一化音量值传给组件：

```js
VoiceWaveformBridge.start();
VoiceWaveformBridge.appendVolume(0.72);
```

如果 App 侧传入 PCM 数据，则调用：

```js
VoiceWaveformBridge.appendPcmData(shortArray);
```

详细 Android、iOS、React Native 接入示例见：

```text
component/README.md
```

## 实现思路

录音输入使用 Web Audio API 获取麦克风数据，并用 RMS 计算当前音量：

```text
rms = sqrt(sum(sample * sample) / sampleCount)
db = 20 * log10(rms)
normalized = clamp((db + 55) / 55, 0, 1)
```

音量高度映射：

```text
height = 12 + normalized * (58 - 12)
```

动画分为两层：

- `requestAnimationFrame` 每帧移动已有波形条。
- 每 `90ms` 生成一个新的音量条。

移动速度根据条宽和间距计算：

```text
speed = (barWidth + barGap) / sampleInterval
deltaX = speed * frameDeltaTime
```

这样波形不是一格一格跳动，而是持续从右向左流动。

## 平滑策略

录音音量容易抖动，组件内部会对展示音量做平滑处理：

```text
if currentVolume > previousVolume:
    factor = 0.45
else:
    factor = 0.25
```

音量上升时响应更快，音量下降时回落更柔和。

## 验收点

- 打开页面后可以看到默认低高度波形。
- 点击「开始录音」并授权后，声音越大，波形条越高。
- 波形条从右侧生成，并持续向左移动。
- 波形高度不会低于 `12dp`，不会高于 `58dp`。
- 点击「重置」后波形清空并回到初始状态。
- 无法授权麦克风时，可用示例按钮验证动画效果。
