import { createLucideIcon } from 'lucide-react'

/** Relógio com seta para a frente, no traço dos ícones do app (a Lucide não tem este). */
export const PostponeIcon = createLucideIcon('ClockArrowRight', [
  ['path', { d: 'M13.228 21.925A10 10 0 1 1 21.994 12.338', key: 'face' }],
  ['path', { d: 'M12 6v6l1.562.781', key: 'hands' }],
  ['path', { d: 'M14 18h8', key: 'shaft' }],
  ['path', { d: 'm18 14 4 4-4 4', key: 'head' }]
])
