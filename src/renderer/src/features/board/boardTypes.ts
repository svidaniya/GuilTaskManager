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
import { tr } from '../../../../shared/i18n'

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
  note: { label: tr('boardTypes.nota'), icon: StickyNote, width: 260, height: 180 },
  checklist: { label: tr('boardTypes.lista'), icon: ListChecks, width: 260, height: 220 },
  link: { label: 'Link', icon: Link2, width: 260, height: 250 },
  image: { label: tr('boardTypes.imagem'), icon: ImageIcon, width: 300, height: 260 },
  youtube: { label: tr('boardTypes.video'), icon: SquarePlay, width: 420, height: 320 },
  code: { label: tr('boardTypes.codigo'), icon: Code2, width: 340, height: 220 },
  quote: { label: tr('boardTypes.citacao'), icon: Quote, width: 280, height: 160 },
  table: {
    label: tr('boardTypes.tabela'),
    icon: Table2,
    width: 380,
    height: 220,
    initial: () => ({ rows: Array.from({ length: 3 }, () => ['', '', '']) })
  },
  progress: {
    label: tr('boardTypes.progresso'),
    icon: Gauge,
    width: 260,
    height: 150,
    initial: () => ({ value: 0, total: 10 })
  },
  date: {
    label: tr('boardTypes.prazo'),
    icon: CalendarDays,
    width: 240,
    height: 140,
    initial: () => ({ date: '' })
  },
  timer: { label: tr('boardTypes.tempo'), icon: Timer, width: 240, height: 150 },
  group: { label: tr('boardTypes.grupo'), icon: Frame, width: 520, height: 360 },
  text: { label: tr('boardTypes.texto'), icon: Type, width: 260, height: 100 },
  flashcard: {
    label: tr('blocks.pergunta'),
    icon: CircleHelp,
    width: 280,
    height: 200,
    initial: () => ({ answer: '' })
  },
  taskref: {
    label: tr('boardTypes.tarefa'),
    icon: CircleCheckBig,
    width: 360,
    height: 320,
    initial: () => ({ ref: '' })
  }
}
