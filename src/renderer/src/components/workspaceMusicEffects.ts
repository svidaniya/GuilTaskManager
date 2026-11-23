import type { WorkspaceMusicEffects } from '../../../shared/preferences'

export const MUSIC_EFFECTS_PREVIEW_EVENT = 'guil:music-effects-preview'
export function previewMusicEffects(effects: WorkspaceMusicEffects | null): void {
  window.dispatchEvent(new CustomEvent(MUSIC_EFFECTS_PREVIEW_EVENT, { detail: effects }))
}

export function createMusicEffects(audio: HTMLAudioElement) {
  const context = new AudioContext()
  const source = context.createMediaElementSource(audio)
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 0.5
  const dry = context.createGain()
  const wet = context.createGain()
  wet.gain.value = 0
  const reverb = context.createConvolver()
  const output = context.createGain()
  output.gain.value = 0
  // Normalize the tail ourselves so its level does not depend on ConvolverNode's
  // automatic attenuation. Early reflections make the room audible on music.
  reverb.normalize = false
  const impulse = context.createBuffer(2, Math.floor(context.sampleRate * 2.8), context.sampleRate)
  for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
    const samples = impulse.getChannelData(channel)
    const tailStart = Math.floor(context.sampleRate * 0.035)
    let energy = 0
    for (let index = tailStart; index < samples.length; index++) {
      const progress = (index - tailStart) / (samples.length - tailStart)
      samples[index] = (Math.random() * 2 - 1) * Math.pow(1 - progress, 3)
      energy += samples[index] * samples[index]
    }
    const tailGain = 0.65 / Math.sqrt(Math.max(energy, 1e-12))
    for (let index = tailStart; index < samples.length; index++) samples[index] *= tailGain
    const reflections = [0.04, 0.073, 0.119, 0.173, 0.251]
    reflections.forEach((seconds, index) => {
      const offset = Math.floor((seconds + channel * 0.007) * context.sampleRate)
      samples[offset] += 0.5 * Math.pow(0.7, index)
    })
  }
  reverb.buffer = impulse
  source.connect(filter)
  filter.connect(dry).connect(output)
  filter.connect(reverb).connect(wet).connect(output)
  output.connect(context.destination)

  return {
    update(effects: WorkspaceMusicEffects): void {
      const amount = effects.reverbEnabled ? effects.reverb / 100 : 0
      const cutoff = effects.lowpassEnabled
        ? 20000 * Math.pow(400 / 20000, effects.lowpass / 100)
        : 20000
      filter.frequency.setTargetAtTime(
        Math.min(cutoff, context.sampleRate / 2),
        context.currentTime,
        0.08
      )
      const mix = Math.sqrt(amount)
      dry.gain.setTargetAtTime(1 - mix * 0.55, context.currentTime, 0.08)
      wet.gain.setTargetAtTime(mix * 0.9, context.currentTime, 0.08)
    },
    setVolume(volume: number): void {
      output.gain.value = volume
    },
    resume(): void {
      if (context.state === 'suspended') void context.resume().catch(() => {})
    },
    dispose(): void {
      source.disconnect()
      filter.disconnect()
      dry.disconnect()
      wet.disconnect()
      reverb.disconnect()
      output.disconnect()
      void context.close().catch(() => {})
    }
  }
}
