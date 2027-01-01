/* Browser-only export. Load mp4-muxer.min.js first. */
;(() => {
  'use strict'

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const cancelled = () => new DOMException('Export cancelled', 'AbortError')
  const check = (signal) => {
    if (signal?.aborted) throw cancelled()
  }
  const us = (seconds) => Math.round(seconds * 1e6)

  // Negotiate the actual resolution and codec before allocating video frames.
  async function codecs({ canvas, fps, audio, bitrate }) {
    if (typeof Mp4Muxer === 'undefined' || !window.VideoEncoder || !window.VideoFrame) return null
    const { width, height } = canvas
    const level = fps > 30 ? '2a' : '28'
    const sound = audio && {
      codec: 'mp4a.40.2',
      sampleRate: audio.sampleRate === 44100 ? 44100 : 48000,
      numberOfChannels: Math.min(2, audio.numberOfChannels),
      bitrate: 160000,
    }
    if (sound) {
      if (!window.AudioEncoder || !window.AudioData) return null
      try {
        if (!(await AudioEncoder.isConfigSupported(sound)).supported) return null
      } catch {
        return null
      }
    }
    // Baseline AVC in quality mode preserves every frame without requiring
    // a presentation-time reordering table. Other profiles use low latency.
    for (const profile of ['42e0', '4200', '6400', '4d00']) {
      const video = {
        codec: 'avc1.' + profile + level,
        width,
        height,
        framerate: fps,
        bitrate,
        latencyMode: profile.startsWith('42') ? 'quality' : 'realtime',
        avc: { format: 'avc' },
      }
      try {
        if ((await VideoEncoder.isConfigSupported(video)).supported) return { video, sound }
      } catch {
        /* Try the next AVC profile. */
      }
    }
    return null
  }

  // Convert the decoded track to planar samples one packet at a time. Very
  // short ramps at loop boundaries prevent clicks in user-supplied tracks.
  function samples(audio, sound, start, end, total, channels) {
    const rate = sound.sampleRate,
      n = end - start
    const data = new Float32Array(n * channels.length)
    const step = audio.sampleRate / rate
    const ramp = Math.min(0.008 * audio.sampleRate, audio.length * 0.1)
    const fade = Math.min(rate, total * 0.2)
    for (let j = 0; j < n; j++) {
      const t = start + j,
        p = (t * step) % audio.length
      const i = Math.floor(p),
        next = Math.min(i + 1, audio.length - 1),
        u = p - i
      const gain = Math.min(1, (total - t - 1) / fade, p / ramp, (audio.length - p) / ramp)
      for (let c = 0; c < channels.length; c++) {
        const src = channels[c]
        data[c * n + j] = gain * (src[i] + u * (src[next] - src[i]))
      }
    }
    return new AudioData({
      timestamp: us(start / rate),
      numberOfFrames: n,
      numberOfChannels: channels.length,
      sampleRate: rate,
      format: 'f32-planar',
      data,
    })
  }

  function bytes(chunk) {
    const b = new Uint8Array(chunk.byteLength)
    chunk.copyTo(b)
    return b
  }

  async function encode(job, { video, sound }) {
    const { canvas, audio, duration, frames, fps, signal, draw, onProgress } = job
    const total = sound ? Math.round(duration * sound.sampleRate) : 0
    const channels =
      sound && Array.from({ length: sound.numberOfChannels }, (_, i) => audio.getChannelData(i))
    const mux = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: 'avc', width: canvas.width, height: canvas.height },
      ...(sound && {
        audio: { codec: 'aac', numberOfChannels: channels.length, sampleRate: sound.sampleRate },
      }),
      fastStart: 'in-memory',
    })

    // Never accumulate an unbounded queue of uncompressed full-size frames.
    // WebCodecs runs independently of the UI thread and can fail asynchronously.
    let failed,
      ve,
      ae,
      pictures = 0,
      packets = 0,
      cursor = 0,
      avcc = false
    const fail = (e) => {
      failed ||= e
    }
    function inspect() {
      check(signal)
      if (failed) throw failed
    }
    async function throttle() {
      const until = performance.now() + 15000
      while (ve.encodeQueueSize > 3 || ae?.encodeQueueSize > 8 || (ae && cursor - packets * 1024 > 16384)) {
        inspect()
        if (performance.now() > until) throw new Error('The media encoder stopped responding.')
        await sleep(3)
      }
    }
    const abort = () => {
      for (const encoder of [ve, ae]) if (encoder && encoder.state !== 'closed') encoder.close()
    }
    const stamp = (i) => us((duration * i) / frames)
    signal?.addEventListener('abort', abort, { once: true })
    try {
      ve = new VideoEncoder({
        error: fail,
        output(chunk, meta) {
          if (failed) return
          try {
            const t = stamp(pictures)
            if (Math.abs(chunk.timestamp - t) > 1000)
              throw new Error('The encoder skipped or reordered a frame.')
            if (meta?.decoderConfig?.description?.byteLength) avcc = true
            mux.addVideoChunkRaw(bytes(chunk), chunk.type, t, stamp(pictures + 1) - t, meta)
            pictures++
          } catch (e) {
            fail(e)
          }
        },
      })
      ve.configure(video)
      if (sound) {
        ae = new AudioEncoder({
          error: fail,
          output(chunk, meta) {
            if (failed || packets * 1024 >= total) return
            try {
              // AAC-LC emits 1024-sample packets and may add a padded tail.
              const start = us((packets * 1024) / sound.sampleRate)
              const end = us(Math.min(total, (packets + 1) * 1024) / sound.sampleRate)
              mux.addAudioChunkRaw(bytes(chunk), 'key', start, end - start, meta)
              packets++
            } catch (e) {
              fail(e)
            }
          },
        })
        ae.configure(sound)
      }
      let yielded = performance.now()
      for (let i = 0; i < frames; i++) {
        inspect()
        await throttle()
        inspect()
        draw((i * duration) / frames)
        const frame = new VideoFrame(canvas, { timestamp: stamp(i), duration: stamp(i + 1) - stamp(i) })
        try {
          ve.encode(frame, { keyFrame: i % (fps * 2) === 0 })
        } finally {
          frame.close()
        }
        while (cursor < (total * (i + 1)) / frames) {
          const end = Math.min(cursor + 1024, total)
          const buffer = samples(audio, sound, cursor, end, total, channels)
          try {
            ae.encode(buffer)
          } finally {
            buffer.close()
          }
          cursor = end
        }
        if (performance.now() - yielded > 36) {
          onProgress((0.985 * (i + 1)) / frames)
          await sleep(0)
          yielded = performance.now()
        }
      }
      inspect()
      let deadline
      try {
        await Promise.race([
          Promise.all([ve.flush(), ae?.flush()]),
          new Promise((_, reject) => {
            deadline = setTimeout(() => reject(new Error('The media encoder did not finish.')), 20000)
          }),
        ])
      } finally {
        clearTimeout(deadline)
      }
      inspect()
      if (!avcc || pictures !== frames || packets * 1024 < total) {
        throw new Error('The encoder returned an incomplete media track.')
      }
      mux.finalize()
      return { blob: new Blob([mux.target.buffer], { type: 'video/mp4' }), extension: 'mp4' }
    } finally {
      signal?.removeEventListener('abort', abort)
      abort()
    }
  }

  // Fallback for devices with no usable H.264 encoder or no AAC encoder.
  // The destination is a private media stream, not a microphone or speakers.
  async function record(job) {
    const { canvas, fps, duration, bitrate, draw, signal, audio, onProgress } = job
    if (!canvas.captureStream || !window.MediaRecorder)
      throw new Error('Video recording is unavailable in this browser.')
    check(signal)
    draw(0)
    const stream = canvas.captureStream(fps)
    let ctx, source, recorder, timer, endTimer
    const release = () => {
      clearTimeout(timer)
      clearTimeout(endTimer)
      if (recorder?.state === 'recording') recorder.stop()
      stream.getTracks().forEach((t) => t.stop())
      if (ctx) ctx.close().catch(() => {})
    }
    try {
      let gain
      if (audio) {
        ctx = new AudioContext()
        const output = ctx.createMediaStreamDestination()
        gain = ctx.createGain()
        source = ctx.createBufferSource()
        source.buffer = audio
        source.loop = true
        source.connect(gain).connect(output)
        stream.addTrack(output.stream.getAudioTracks()[0])
        await Promise.race([ctx.resume(), sleep(2000)])
        check(signal)
        if (ctx.state !== 'running') throw new Error('Enable audio playback in this tab and try again.')
      }
      const candidates = [
        'video/mp4;codecs=avc1.42E028' + (audio ? ',mp4a.40.2' : ''),
        'video/mp4',
        'video/webm;codecs=vp9' + (audio ? ',opus' : ''),
        'video/webm',
      ]
      for (const mimeType of candidates) {
        try {
          if (MediaRecorder.isTypeSupported && !MediaRecorder.isTypeSupported(mimeType)) continue
          recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate })
          break
        } catch {
          /* Try the next container. */
        }
      }
      if (!recorder) throw new Error('This browser cannot record an MP4 or WebM video.')
      const parts = []
      const track = stream.getVideoTracks()[0]
      await new Promise((resolve, reject) => {
        const cancel = () => reject(cancelled())
        const clean = () => signal?.removeEventListener('abort', cancel)
        signal?.addEventListener('abort', cancel, { once: true })
        recorder.ondataavailable = (e) => {
          if (e.data.size) parts.push(e.data)
        }
        recorder.onstop = () => {
          clean()
          resolve()
        }
        recorder.onerror = (e) => {
          clean()
          reject(e.error || new Error('Recording failed.'))
        }
        try {
          recorder.start()
          if (source) {
            const start = ctx.currentTime
            gain.gain.setValueAtTime(1, start + duration - Math.min(1, duration * 0.2))
            gain.gain.linearRampToValueAtTime(0, start + duration)
            source.start(start)
          }
          const started = performance.now()
          let previous = -1
          function tick() {
            try {
              check(signal)
              const t = (performance.now() - started) / 1000
              if (recorder.state !== 'recording' || t >= duration) return
              const index = Math.floor(t * fps)
              if (index !== previous) {
                previous = index
                draw(t)
                track.requestFrame?.()
                onProgress(t / duration)
              }
              timer = setTimeout(
                tick,
                Math.max(2, (1000 * (index + 1)) / fps - (performance.now() - started)),
              )
            } catch (e) {
              clean()
              reject(e)
            }
          }
          endTimer = setTimeout(() => {
            if (recorder.state === 'recording') recorder.stop()
          }, duration * 1000)
          tick()
        } catch (e) {
          clean()
          reject(e)
        }
      })
      check(signal)
      if (!parts.length) throw new Error('The browser did not record any video data.')
      const type = (parts[0].type || recorder.mimeType).split(';')[0]
      const extension = type.includes('mp4') ? 'mp4' : 'webm'
      return { blob: new Blob(parts, { type: 'video/' + extension }), extension }
    } finally {
      release()
    }
  }

  async function run({
    canvas,
    render,
    duration,
    fps = 30,
    audio = null,
    onProgress = () => {},
    onMode = () => {},
    signal,
  }) {
    if (
      !canvas?.width ||
      !canvas.height ||
      typeof render !== 'function' ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      !Number.isInteger(fps) ||
      fps < 1 ||
      fps > 60
    ) {
      throw new TypeError('Choose valid canvas dimensions, a positive duration and a frame rate of 1–60.')
    }
    if (
      audio &&
      !(
        audio.length &&
        audio.numberOfChannels &&
        audio.sampleRate &&
        typeof audio.getChannelData === 'function'
      )
    ) {
      throw new TypeError('The soundtrack must be a decoded AudioBuffer.')
    }
    check(signal)
    const frames = Math.max(1, Math.round(duration * fps))
    const bitrate = Math.max(
      3000000,
      Math.min(32000000, Math.round(canvas.width * canvas.height * fps * 0.245)),
    )
    let drawError
    function draw(t) {
      try {
        render(t)
      } catch (e) {
        drawError = e
        throw e
      }
    }
    const job = { canvas, draw, duration, fps, frames, audio, onProgress, bitrate, signal }
    const options = await codecs(job)
    check(signal)
    let result
    if (options) {
      onMode('frames')
      try {
        result = await encode(job, options)
      } catch (e) {
        check(signal)
        if (drawError || e.name === 'SecurityError' || !window.MediaRecorder || !canvas.captureStream)
          throw e
        console.warn('Switching to real-time recording.', e)
      }
    }
    if (!result) {
      onMode('realtime')
      onProgress(0)
      result = await record(job)
    }
    check(signal)
    onProgress(1)
    return result
  }
  window.TravelExporter = Object.freeze({ run })
})()
