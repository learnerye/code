# 录音波形组件接入说明

`component/` 目录用于把波形组件接入其他 App。它不包含演示页的按钮和布局，只提供可复用组件与 WebView 桥接页面。

## 文件说明

```text
component/
├── voice-waveform.js  可复用 Web Component
├── embed.html         原生 App / WebView 推荐加载页
└── README.md          接入说明
```

## 接入方式一：Web / H5 页面

在任意页面中引入组件脚本：

```html
<script src="./component/voice-waveform.js"></script>

<voice-waveform
  id="waveform"
  style="width: 100%; height: 120px"
  min-bar-height="12"
  max-bar-height="58"
  bar-gap="6"
></voice-waveform>
```

业务侧传入音量：

```js
const waveform = document.querySelector("#waveform");

waveform.start();
waveform.appendVolume(0.72);
waveform.reset();
waveform.stop();
```

如果传入 PCM：

```js
waveform.appendPcmData(int16Array);
```

## 接入方式二：原生 App WebView

原生 App 直接加载：

```text
component/embed.html
```

加载完成后，原生侧调用页面内的桥接对象：

```js
VoiceWaveformBridge.start();
VoiceWaveformBridge.appendVolume(0.72);
VoiceWaveformBridge.reset();
VoiceWaveformBridge.stop();
```

也可以用统一消息入口：

```js
VoiceWaveformBridge.handleMessage({
  type: "appendVolume",
  payload: 0.72,
});
```

推荐 App 原生层负责录音和音量计算，然后把归一化音量 `0.0 - 1.0` 传给 WebView。这样权限、音频会话和后台策略都由 App 控制，组件只负责展示。

## Android WebView 示例

```kotlin
webView.settings.javaScriptEnabled = true
webView.loadUrl("file:///android_asset/voice-waveform/component/embed.html")

fun startWaveform() {
    webView.evaluateJavascript("VoiceWaveformBridge.start()", null)
}

fun appendVolume(volume: Float) {
    val safeVolume = volume.coerceIn(0f, 1f)
    webView.evaluateJavascript("VoiceWaveformBridge.appendVolume($safeVolume)", null)
}

fun stopWaveform() {
    webView.evaluateJavascript("VoiceWaveformBridge.stop()", null)
}
```

Android 打包时，把整个项目或至少 `component/` 目录放到：

```text
app/src/main/assets/voice-waveform/
```

## iOS WKWebView 示例

```swift
let url = Bundle.main.url(
    forResource: "embed",
    withExtension: "html",
    subdirectory: "voice-waveform/component"
)!
webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())

func startWaveform() {
    webView.evaluateJavaScript("VoiceWaveformBridge.start()")
}

func appendVolume(_ volume: Double) {
    let safeVolume = min(1, max(0, volume))
    webView.evaluateJavaScript("VoiceWaveformBridge.appendVolume(\(safeVolume))")
}

func stopWaveform() {
    webView.evaluateJavaScript("VoiceWaveformBridge.stop()")
}
```

iOS 打包时，把 `voice-waveform/` 目录加入 App Bundle，并确保目标工程勾选了这些资源文件。

## React Native WebView 示例

```tsx
const webViewRef = useRef<WebView>(null);

function appendVolume(volume: number) {
  const safeVolume = Math.max(0, Math.min(1, volume));
  webViewRef.current?.injectJavaScript(`
    VoiceWaveformBridge.appendVolume(${safeVolume});
    true;
  `);
}

<WebView
  ref={webViewRef}
  source={{ uri: "file:///android_asset/voice-waveform/component/embed.html" }}
  javaScriptEnabled
/>
```

## API

| 方法 | 说明 |
| --- | --- |
| `start()` | 开始波形滚动 |
| `stop()` | 停止波形滚动 |
| `reset()` | 清空波形 |
| `appendVolume(volume)` | 传入 `0.0 - 1.0` 的归一化音量 |
| `appendPcmData(samples)` | 传入 PCM 采样数组，由组件内部计算音量 |
| `configure(options)` | 动态配置高度、间距、颜色等 |

`configure` 示例：

```js
VoiceWaveformBridge.configure({
  minBarHeight: 12,
  maxBarHeight: 58,
  barWidth: 7,
  barGap: 6,
  sampleInterval: 90,
  color: "#ffffff",
  background: "#000000",
});
```

## 注意事项

- App 端推荐传 `appendVolume`，不要高频传大块 PCM，性能更稳定。
- 音量更新频率建议 `50ms - 120ms` 一次。
- WebView 页面本身不申请录音权限，录音权限由宿主 App 负责。
- 组件高度由外部容器决定，内部条形高度仍限制在 `12dp - 58dp`。
