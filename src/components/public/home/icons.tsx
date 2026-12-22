import { BookOpen, Briefcase, Code, Cpu, Database, FileText, Globe, GraduationCap, Landmark, Layers, Lightbulb, List, MessageCircle, Newspaper, Sparkles, Target, Video } from "lucide-react";
import type { IconName } from "@/content/home-data";

const ICONS = {
  book: BookOpen, globe: Globe, file: FileText, message: MessageCircle, newspaper: Newspaper, layers: Layers, sparkles: Sparkles,
  cpu: Cpu, list: List, database: Database, code: Code, briefcase: Briefcase, target: Target, video: Video, lightbulb: Lightbulb,
  landmark: Landmark, graduation: GraduationCap,
} as const;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const C = ICONS[name];
  return <C size={size} strokeWidth={1.75} aria-hidden="true" />;
}
