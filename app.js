class VoiceWaveform {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.minBarHeight = options.minBarHeight ?? 12;
    this.maxBarHeight = options.maxBarHeight ?? 58;
    this.barWidth = options.barWidth ?? 7;
    this.barGap = options.barGap ?? 6;
    this.sampleInterval = options.sampleInterval ?? 90;
    this.color = options.color ?? "#ffffff";
    this.background = options.background ?? "#000000";
    this.onVolumeChange = options.onVolumeChange ?? null;

    this.bars = [];
    this.running = false;
    this.lastFrameTime = 0;
    this.lastSampleTime = 0;
    this.targetVolume = 0;
    this.displayVolume = 0;
    this.animationId = 0;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.handleWindowResize = () => this.resize();

    if ("ResizeObserver" in window) {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas);
    } else {
      this.resizeObserver = null;
      window.addEventListener("resize", this.handleWindowResize);
    }
    this.resize();
    this.draw();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastFrameTime = performance.now();
    this.lastSampleTime = this.lastFrameTime;
    this.animationId = requestAnimationFrame((time) => this.tick(time));
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.animationId);
    this.draw();
  }

  reset() {
    this.bars = [];
    this.targetVolume = 0;
    this.displayVolume = 0;
    this.lastSampleTime = performance.now();
    this.draw();
    this.emitVolume();
  }

  destroy() {
    this.stop();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    } else {
      window.removeEventListener("resize", this.handleWindowResize);
    }
  }

  appendVolume(volume) {
    const normalized = this.clamp(Number.isFinite(volume) ? volume : 0, 0, 1);
    this.targetVolume = normalized;
    this.emitVolume();
  }

  appendPcmData(buffer) {
    if (!buffer || buffer.length === 0) {
      this.appendVolume(0);
      return;
    }

    let sumSquares = 0;
    for (let i = 0; i < buffer.length; i += 1) {
      const sample = buffer[i] / 32768;
      sumSquares += sample * sample;
    }

    const rms = Math.sqrt(sumSquares / buffer.length);
    const db = 20 * Math.log10(Math.max(rms, 0.000001));
    this.appendVolume(this.clamp((db + 60) / 60, 0, 1));
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.draw();
  }

  tick(time) {
    if (!this.running) return;

    const frameDelta = Math.min(time - this.lastFrameTime, 48);
    this.lastFrameTime = time;

    const step = this.barWidth + this.barGap;
    const speed = step / this.sampleInterval;
    const deltaX = speed * frameDelta;

    for (const bar of this.bars) {
      bar.x -= deltaX;
    }

    this.bars = this.bars.filter((bar) => bar.x + this.barWidth > -this.barGap);

    while (time - this.lastSampleTime >= this.sampleInterval) {
      this.lastSampleTime += this.sampleInterval;
      this.pushBar();
    }

    this.draw();
    this.animationId = requestAnimationFrame((nextTime) => this.tick(nextTime));
  }

  pushBar() {
    const factor = this.targetVolume > this.displayVolume ? 0.45 : 0.25;
    this.displayVolume += (this.targetVolume - this.displayVolume) * factor;

    const height = this.mapVolumeToHeight(this.displayVolume);
    const lastBar = this.bars[this.bars.length - 1];
    const x = lastBar ? Math.max(this.width, lastBar.x + this.barWidth + this.barGap) : this.width;

    this.bars.push({ x, height });
    this.emitVolume();
  }

  mapVolumeToHeight(volume) {
    const normalized = this.clamp(volume, 0, 1);
    return this.minBarHeight + normalized * (this.maxBarHeight - this.minBarHeight);
  }

  draw() {
    const { ctx } = this;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = this.background;
    ctx.fillRect(0, 0, this.width, this.height);

    const centerY = this.height / 2;
    ctx.fillStyle = this.color;

    for (const bar of this.bars) {
      const roundedHeight = Math.max(this.minBarHeight, bar.height);
      const top = centerY - roundedHeight / 2;
      this.roundRect(ctx, bar.x, top, this.barWidth, roundedHeight, this.barWidth / 2);
      ctx.fill();
    }

    if (this.bars.length === 0) {
      this.drawIdleBars(centerY);
    }
  }

  drawIdleBars(centerY) {
    const total = Math.ceil(this.width / (this.barWidth + this.barGap)) + 2;
    const startX = this.width - total * (this.barWidth + this.barGap);
    this.ctx.globalAlpha = 0.42;

    for (let i = 0; i < total; i += 1) {
      const x = startX + i * (this.barWidth + this.barGap);
      const top = centerY - this.minBarHeight / 2;
      this.roundRect(this.ctx, x, top, this.barWidth, this.minBarHeight, this.barWidth / 2);
      this.ctx.fill();
    }

    this.ctx.globalAlpha = 1;
  }

  roundRect(ctx, x, y, width, height, radius) {
    const safeRadius = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + safeRadius, y);
    ctx.lineTo(x + width - safeRadius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
    ctx.lineTo(x + width, y + height - safeRadius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
    ctx.lineTo(x + safeRadius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
    ctx.lineTo(x, y + safeRadius);
    ctx.quadraticCurveTo(x, y, x + safeRadius, y);
    ctx.closePath();
  }

  emitVolume() {
    if (typeof this.onVolumeChange === "function") {
      this.onVolumeChange(this.displayVolume || this.targetVolume);
    }
  }

  clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }
}

class RecorderVolumeSource {
  constructor(waveform, options = {}) {
    this.waveform = waveform;
    this.onStateChange = options.onStateChange ?? null;
    this.audioContext = null;
    this.analyser = null;
    this.source = null;
    this.stream = null;
    this.samples = null;
    this.frameId = 0;
    this.running = false;
  }

  async start() {
    if (this.running) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("当前浏览器不支持录音输入");
    }

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    this.audioContext = new AudioContextClass();
    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = 1024;
    this.samples = new Float32Array(this.analyser.fftSize);
    this.source = this.audioContext.createMediaStreamSource(this.stream);
    this.source.connect(this.analyser);

    this.running = true;
    this.waveform.start();
    this.read();
    this.notify("recording");
  }

  async stop() {
    if (!this.running && !this.stream) {
      this.notify("idle");
      return;
    }

    this.running = false;
    cancelAnimationFrame(this.frameId);

    if (this.source) {
      this.source.disconnect();
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
    }

    if (this.audioContext) {
      await this.audioContext.close();
    }

    this.audioContext = null;
    this.analyser = null;
    this.source = null;
    this.stream = null;
    this.samples = null;
    this.waveform.stop();
    this.notify("idle");
  }

  read() {
    if (!this.running || !this.analyser || !this.samples) return;

    this.analyser.getFloatTimeDomainData(this.samples);

    let sumSquares = 0;
    for (let i = 0; i < this.samples.length; i += 1) {
      sumSquares += this.samples[i] * this.samples[i];
    }

    const rms = Math.sqrt(sumSquares / this.samples.length);
    const db = 20 * Math.log10(Math.max(rms, 0.000001));
    const normalized = Math.min(1, Math.max(0, (db + 55) / 55));
    this.waveform.appendVolume(normalized);

    this.frameId = requestAnimationFrame(() => this.read());
  }

  notify(state) {
    if (typeof this.onStateChange === "function") {
      this.onStateChange(state);
    }
  }
}

class DemoVolumeSource {
  constructor(waveform) {
    this.waveform = waveform;
    this.timerId = 0;
    this.time = 0;
    this.running = false;
    this.previousWaveformRunning = false;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.previousWaveformRunning = this.waveform.running;
    this.time = 0;
    this.waveform.start();
    this.pushDemoVolume();
    this.timerId = window.setInterval(() => {
      this.pushDemoVolume();
    }, 70);
  }

  stop() {
    this.running = false;
    window.clearInterval(this.timerId);
    if (!this.previousWaveformRunning) {
      this.waveform.stop();
    }
  }

  pushDemoVolume() {
    this.time += 1;
    const voiceShape =
      Math.abs(Math.sin(this.time * 0.42)) * 0.58 +
      Math.abs(Math.sin(this.time * 0.11 + 1.7)) * 0.32;
    const pauses = this.time % 19 > 14 ? 0.12 : 1;
    const volume = Math.min(1, voiceShape * pauses + Math.random() * 0.08);
    this.waveform.appendVolume(volume);
  }
}

const canvas = document.querySelector("#waveformCanvas");
const recordButton = document.querySelector("#recordButton");
const recordButtonText = document.querySelector("#recordButtonText");
const demoButton = document.querySelector("#demoButton");
const installButton = document.querySelector("#installButton");
const resetButton = document.querySelector("#resetButton");
const recordDot = document.querySelector("#recordDot");
const statusText = document.querySelector("#statusText");
const meterFill = document.querySelector("#meterFill");
let deferredInstallPrompt = null;

if (window.location.protocol === "file:") {
  statusText.textContent = "本地预览";
}

const waveform = new VoiceWaveform(canvas, {
  minBarHeight: 12,
  maxBarHeight: 58,
  barWidth: 7,
  barGap: 6,
  sampleInterval: 90,
  onVolumeChange(volume) {
    meterFill.style.width = `${Math.round(Math.min(1, Math.max(0, volume)) * 100)}%`;
  },
});

const recorder = new RecorderVolumeSource(waveform, {
  onStateChange(state) {
    setRecordingUi(state === "recording");
  },
});

const demo = new DemoVolumeSource(waveform);
let demoRunning = false;

function setRecordingUi(isRecording) {
  recordButton.classList.toggle("is-recording", isRecording);
  recordButton.setAttribute("aria-pressed", String(isRecording));
  recordDot.classList.toggle("is-active", isRecording);
  recordButtonText.textContent = isRecording ? "停止录音" : "开始录音";
  statusText.textContent = isRecording ? "录音中" : "已停止";
}

function setDemoUi(isRunning) {
  demoRunning = isRunning;
  demoButton.classList.toggle("is-active", isRunning);
  recordDot.classList.toggle("is-active", isRunning);
  statusText.textContent = isRunning ? "示例数据" : "已停止";
}

recordButton.addEventListener("click", async () => {
  try {
    if (demoRunning) {
      demo.stop();
      setDemoUi(false);
    }

    if (recorder.running) {
      await recorder.stop();
      return;
    }

    statusText.textContent = "等待授权";
    await recorder.start();
  } catch (error) {
    setRecordingUi(false);
    statusText.textContent = error.message || "无法启动录音";
  }
});

demoButton.addEventListener("click", async () => {
  if (recorder.running) {
    await recorder.stop();
  }

  if (demoRunning) {
    demo.stop();
    setDemoUi(false);
    return;
  }

  demo.start();
  setDemoUi(true);
});

resetButton.addEventListener("click", () => {
  waveform.reset();
  statusText.textContent = recorder.running ? "录音中" : demoRunning ? "示例数据" : "已重置";
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  installButton.hidden = false;
});

installButton.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;

  installButton.hidden = true;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  installButton.hidden = true;
  statusText.textContent = "已安装";
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

window.addEventListener("pagehide", () => {
  demo.stop();
  recorder.stop();
});

window.VoiceWaveform = VoiceWaveform;
window.voiceWaveform = waveform;
