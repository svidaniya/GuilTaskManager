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

const workspaceIconLabels: Record<WorkspaceIcon, string> = {
  LayoutGrid: 'Geral',
  Briefcase: 'Trabalho',
  GraduationCap: 'Estudos',
  Home: 'Casa',
  Heart: 'Saúde',
  Dumbbell: 'Exercícios',
  BookOpen: 'Leitura',
  Coffee: 'Pausa',
  Code2: 'Programação',
  Target: 'Metas',
  ListChecks: 'Lista',
  CalendarDays: 'Agenda',
  Users: 'Pessoas',
  Wallet: 'Finanças',
  Plane: 'Viagem'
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
