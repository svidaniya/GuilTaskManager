import {
  BookOpen,
  Briefcase,
  CalendarDays,
  Code2,
  Coffee,
  Dumbbell,
  GraduationCap,
  Heart,
  Home,
  LayoutGrid,
  ListChecks,
  Plane,
  Target,
  Users,
  Wallet,
  type LucideIcon
} from 'lucide-react'
import { workspaceIcons, type WorkspaceIcon } from '../../../../shared/workspace'
import { tr } from '../../../../shared/i18n'

const workspaceIconLabels: Record<WorkspaceIcon, string> = {
  LayoutGrid: tr('workspaceIconMap.geral'),
  Briefcase: tr('workspaceIconMap.trabalho'),
  GraduationCap: tr('workspaceIconMap.estudos'),
  Home: tr('workspaceIconMap.casa'),
  Heart: tr('workspaceIconMap.saude'),
  Dumbbell: tr('workspaceIconMap.exercicios'),
  BookOpen: tr('workspaceIconMap.leitura'),
  Coffee: tr('workspaceIconMap.pausa'),
  Code2: tr('workspaceIconMap.programacao'),
  Target: tr('workspaceIconMap.metas'),
  ListChecks: tr('boardTypes.lista'),
  CalendarDays: tr('workspaceIconMap.agenda'),
  Users: tr('workspaceIconMap.pessoas'),
  Wallet: tr('workspaceIconMap.financas'),
  Plane: tr('workspaceIconMap.viagem')
}

export const workspaceIconMap: Record<WorkspaceIcon, LucideIcon> = {
  LayoutGrid,
  Briefcase,
  GraduationCap,
  Home,
  Heart,
  Dumbbell,
  BookOpen,
  Coffee,
  Code2,
  Target,
  ListChecks,
  CalendarDays,
  Users,
  Wallet,
  Plane
}

export const workspaceIconOptions: { value: WorkspaceIcon; label: string; icon: LucideIcon }[] =
  workspaceIcons.map((value) => ({
    value,
    label: workspaceIconLabels[value],
    icon: workspaceIconMap[value]
  }))
