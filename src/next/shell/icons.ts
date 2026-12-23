import { BookOpen, Eye, LayoutDashboard, LineChart, Swords, Trophy, User } from 'lucide-react';
import type { PageId } from '../router';

export const ICONS: Record<PageId, typeof User> = {
  command: LayoutDashboard,
  play: Swords,
  watch: Eye,
  analysis: LineChart,
  academy: BookOpen,
  competition: Trophy,
  identity: User,
};
