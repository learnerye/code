(function () {
  class VoiceWaveform {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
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

      this.configure(options);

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

    configure(options = {}) {
      this.minBarHeight = options.minBarHeight ?? this.minBarHeight ?? 12;
      this.maxBarHeight = options.maxBarHeight ?? this.maxBarHeight ?? 58;
      this.barWidth = options.barWidth ?? this.barWidth ?? 7;
      this.barGap = options.barGap ?? this.barGap ?? 6;
      this.sampleInterval = options.sampleInterval ?? this.sampleInterval ?? 90;
      this.color = options.color ?? this.color ?? "#ffffff";
      this.background = options.background ?? this.background ?? "#000000";
      this.onVolumeChange = options.onVolumeChange ?? this.onVolumeChange ?? null;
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
        const raw = Number(buffer[i]) || 0;
        const sample = Math.abs(raw) <= 1 ? raw : raw / 32768;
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
      if (!this.ctx) return;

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

  class VoiceWaveformElement extends HTMLElement {
    static get observedAttributes() {
      return [
        "min-bar-height",
        "max-bar-height",
        "bar-width",
        "bar-gap",
        "sample-interval",
        "color",
        "background",
      ];
    }

    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.canvas = document.createElement("canvas");
      const style = document.createElement("style");
      style.textContent = `
        :host {
          display: block;
          width: 100%;
          height: 100%;
          min-height: 72px;
          background: #000;
          overflow: hidden;
        }

        canvas {
          display: block;
          width: 100%;
          height: 100%;
        }
      `;
      this.shadowRoot.append(style, this.canvas);
      this.waveform = null;
    }

    connectedCallback() {
      if (this.waveform) return;
      this.waveform = new VoiceWaveform(this.canvas, this.readOptions());
      this.dispatchEvent(new CustomEvent("waveform-ready", { bubbles: true }));
    }

    disconnectedCallback() {
      if (this.waveform) {
        this.waveform.destroy();
        this.waveform = null;
      }
    }

    attributeChangedCallback() {
      if (this.waveform) {
        this.waveform.configure(this.readOptions());
      }
    }

    readOptions() {
      return {
        minBarHeight: this.numberAttr("min-bar-height", 12),
        maxBarHeight: this.numberAttr("max-bar-height", 58),
        barWidth: this.numberAttr("bar-width", 7),
        barGap: this.numberAttr("bar-gap", 6),
        sampleInterval: this.numberAttr("sample-interval", 90),
        color: this.getAttribute("color") || "#ffffff",
        background: this.getAttribute("background") || "#000000",
      };
    }

    numberAttr(name, fallback) {
      const value = Number(this.getAttribute(name));
      return Number.isFinite(value) ? value : fallback;
    }

    configure(options = {}) {
      for (const [key, value] of Object.entries(options)) {
        const attr = key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
        this.setAttribute(attr, String(value));
      }
      if (this.waveform) this.waveform.configure(options);
    }

    start() {
      this.waveform?.start();
    }

    stop() {
      this.waveform?.stop();
    }

    reset() {
      this.waveform?.reset();
    }

    appendVolume(volume) {
      this.waveform?.appendVolume(volume);
    }

    appendPcmData(buffer) {
      this.waveform?.appendPcmData(buffer);
    }
  }

  if (!customElements.get("voice-waveform")) {
    customElements.define("voice-waveform", VoiceWaveformElement);
  }

  window.VoiceWaveform = window.VoiceWaveform || VoiceWaveform;
  window.VoiceWaveformElement = VoiceWaveformElement;
})();
