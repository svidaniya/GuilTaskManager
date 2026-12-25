import {
  CalendarDays,
  CircleCheckBig,
  CircleHelp,
  Code2,
  Frame,
  Gauge,
  Table2,
  Timer,
  Type,
  Image as ImageIcon,
  Link2,
  ListChecks,
  Quote,
  SquarePlay,
  StickyNote,
  type LucideIcon
} from 'lucide-react'
import type { BoardItem, BoardItemType } from '../../../../shared/board'

export const BOARD_TYPES: Record<
  BoardItemType,
  {
    label: string
    icon: LucideIcon
    width: number
    height: number
    initial?: () => Partial<BoardItem>
  }
> = {
  note: { label: 'Nota', icon: StickyNote, width: 260, height: 180 },
  checklist: { label: 'Lista', icon: ListChecks, width: 260, height: 220 },
  link: { label: 'Link', icon: Link2, width: 260, height: 250 },
  image: { label: 'Imagem', icon: ImageIcon, width: 300, height: 260 },
  youtube: { label: 'Vídeo', icon: SquarePlay, width: 420, height: 320 },
  code: { label: 'Código', icon: Code2, width: 340, height: 220 },
  quote: { label: 'Citação', icon: Quote, width: 280, height: 160 },
  table: {
    label: 'Tabela',
    icon: Table2,
    width: 380,
    height: 220,
    initial: () => ({ rows: Array.from({ length: 3 }, () => ['', '', '']) })
  },
  progress: {
    label: 'Progresso',
    icon: Gauge,
    width: 260,
    height: 150,
    initial: () => ({ value: 0, total: 10 })
  },
  date: {
    label: 'Prazo',
    icon: CalendarDays,
    width: 240,
    height: 140,
    initial: () => ({ date: '' })
  },
  timer: { label: 'Tempo', icon: Timer, width: 240, height: 150 },
  group: { label: 'Grupo', icon: Frame, width: 520, height: 360 },
  text: { label: 'Texto', icon: Type, width: 260, height: 100 },
  flashcard: {
    label: 'Pergunta',
    icon: CircleHelp,
    width: 280,
    height: 200,
    initial: () => ({ answer: '' })
  },
  taskref: {
    label: 'Tarefa',
    icon: CircleCheckBig,
    width: 360,
    height: 320,
    initial: () => ({ ref: '' })
  }
}
