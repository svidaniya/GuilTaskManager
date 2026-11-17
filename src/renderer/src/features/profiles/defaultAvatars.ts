// Vite embeds these local PNGs, so they remain available offline and in packaged builds.
const images = import.meta.glob<string>('../../assets/imagens/*.png', {
  eager: true,
  query: '?inline',
  import: 'default'
})

export const defaultAvatars = Object.entries(images).map(([path, src]) => {
  const name = path
    .split('/')
    .pop()!
    .replace(/\.png$/i, '')
  return { name: name.charAt(0).toLocaleUpperCase('pt-BR') + name.slice(1), src }
})
