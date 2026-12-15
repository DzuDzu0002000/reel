/* Dò nhịp nhạc ngay trong trình duyệt (Web Audio), không cần dịch vụ ngoài.
   Trả về: bpm, danh sách giây có nhịp, sóng âm thu nhỏ để vẽ. */
(function () {
  const cache = new Map();

  async function analyzeMusic(url) {
    if (cache.has(url)) return cache.get(url);
    const buf = await (await fetch(url)).arrayBuffer();
    const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 44100, 44100);
    const audio = await ctx.decodeAudioData(buf);
    const sr = audio.sampleRate;
    const n = audio.length;
    // Trộn về mono
    const mono = new Float32Array(n);
    for (let ch = 0; ch < audio.numberOfChannels; ch++) {
      const d = audio.getChannelData(ch);
      for (let i = 0; i < n; i++) mono[i] += d[i] / audio.numberOfChannels;
    }

    // Năng lượng theo khung (hop ~11,6ms). Tách dải trầm (trống kick) bằng lọc thông thấp đơn giản.
    const hop = 512;
    const frames = Math.floor(n / hop);
    const eLow = new Float32Array(frames), eAll = new Float32Array(frames);
    let lp = 0;
    const a = Math.exp((-2 * Math.PI * 150) / sr);
    for (let f = 0; f < frames; f++) {
      let sl = 0, sa = 0;
      for (let i = f * hop, end = i + hop; i < end; i++) {
        const x = mono[i];
        lp = a * lp + (1 - a) * x;
        sl += lp * lp; sa += x * x;
      }
      eLow[f] = Math.log(1e-9 + sl); eAll[f] = Math.log(1e-9 + sa);
    }
    // Độ mạnh khởi âm = phần tăng năng lượng
    const onset = new Float32Array(frames);
    for (let f = 1; f < frames; f++) onset[f] = Math.max(0, eLow[f] - eLow[f - 1]) * 1.4 + Math.max(0, eAll[f] - eAll[f - 1]);
    // Trừ nền trung bình trượt để bỏ phần đều đều
    const win = 16;
    const on2 = new Float32Array(frames);
    let acc = 0;
    for (let f = 0; f < frames; f++) {
      acc += onset[f]; if (f >= win) acc -= onset[f - win];
      on2[f] = Math.max(0, onset[f] - acc / Math.min(win, f + 1));
    }

    // Tìm tempo bằng tự tương quan (70–180 BPM), ưu tiên quanh 110–125 BPM
    const fps = sr / hop;
    const minLag = Math.floor((60 / 180) * fps), maxLag = Math.ceil((60 / 70) * fps);
    let bestLag = minLag, bestScore = -1;
    const N = Math.min(frames, Math.floor(fps * 90)); // 90 giây đầu là đủ
    for (let lag = minLag; lag <= maxLag; lag++) {
      let s = 0;
      for (let f = lag; f < N; f++) s += on2[f] * on2[f - lag];
      const bpm = (60 * fps) / lag;
      const w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 118) / 0.9, 2));
      s *= w;
      if (s > bestScore) { bestScore = s; bestLag = lag; }
    }
    // Tinh chỉnh chu kỳ (không nguyên) quanh lag tốt nhất
    let period = bestLag, best2 = -1;
    for (let p = bestLag - 1; p <= bestLag + 1; p += 0.05) {
      let sMax = 0;
      for (let ph = 0; ph < p; ph += 1) {
        let t = 0;
        for (let k = 0; ph + k * p < N; k++) t += on2[Math.round(ph + k * p)];
        if (t > sMax) sMax = t;
      }
      if (sMax > best2) { best2 = sMax; period = p; }
    }
    // Pha: điểm bắt đầu khớp nhiều khởi âm nhất
    let phase = 0, bestPh = -1;
    for (let ph = 0; ph < period; ph += 0.5) {
      let t = 0;
      for (let k = 0; ph + k * period < N; k++) t += on2[Math.round(ph + k * period)];
      if (t > bestPh) { bestPh = t; phase = ph; }
    }
    // Lưới nhịp cho cả bài, mỗi nhịp hít vào đỉnh khởi âm gần nhất (±3 khung)
    const beats = [];
    for (let f = phase; f < frames; f += period) {
      let bf = Math.round(f), bv = -1;
      for (let d = -3; d <= 3; d++) { const g = Math.round(f) + d; if (g > 0 && g < frames && on2[g] > bv) { bv = on2[g]; bf = g; } }
      beats.push(+((bf * hop) / sr).toFixed(3));
    }
    // Sóng âm thu nhỏ: 4 điểm mỗi giây… tối đa 6000 điểm
    const bins = Math.min(6000, Math.max(200, Math.round(audio.duration * 40)));
    const per = Math.floor(n / bins);
    const peaks = new Float32Array(bins);
    let mx = 1e-6;
    for (let b = 0; b < bins; b++) {
      let m = 0;
      for (let i = b * per, end = i + per; i < end; i += 4) { const v = Math.abs(mono[i]); if (v > m) m = v; }
      peaks[b] = m; if (m > mx) mx = m;
    }
    for (let b = 0; b < bins; b++) peaks[b] /= mx;
    const res = { bpm: Math.round((60 * fps) / period), beats, peaks, duration: audio.duration };
    cache.set(url, res);
    return res;
  }

  window.analyzeMusic = analyzeMusic;
})();
