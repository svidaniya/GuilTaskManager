/** Preserve the selected hue while ensuring readable small text on both themes. */
export function readablePriorityColor(hex: string, theme: 'dark' | 'light'): string {
  const rgb = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16))
  const backgrounds = theme === 'dark' ? ['#111214', '#24252b'] : ['#ffffff', '#ededf2']
  function luminance(channels: number[]): number {
    const linear = channels.map((channel) => {
      const value = channel / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    })
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722
  }
  const backgroundsLuminance = backgrounds.map((color) =>
    luminance([1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16)))
  )
  const target = theme === 'dark' ? 255 : 0
  for (let step = 0; step <= 100; step++) {
    const channels = rgb.map((channel) => Math.round(channel + ((target - channel) * step) / 100))
    const lightness = luminance(channels)
    if (
      backgroundsLuminance.every(
        (background) =>
          (Math.max(lightness, background) + 0.05) / (Math.min(lightness, background) + 0.05) >= 4.5
      )
    )
      return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
  }
  return theme === 'dark' ? '#ffffff' : '#000000'
}
