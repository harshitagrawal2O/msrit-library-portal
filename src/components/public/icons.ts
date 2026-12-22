import {
  BookOpenText, CalendarDays, Clock, Database, Download, FileText, Globe, GraduationCap, Layers, Library, Mail, MapPin,
  MessageCircleQuestion, Newspaper, Phone, Search, Users, Video, type LucideIcon,
} from "lucide-react";
import type { CardIcon } from "@/lib/cms/sections";

export const CARD_ICON_MAP: Record<CardIcon, LucideIcon> = {
  book: BookOpenText,
  globe: Globe,
  file: FileText,
  message: MessageCircleQuestion,
  clock: Clock,
  users: Users,
  library: Library,
  search: Search,
  newspaper: Newspaper,
  graduation: GraduationCap,
  calendar: CalendarDays,
  map: MapPin,
  mail: Mail,
  phone: Phone,
  layers: Layers,
  video: Video,
  database: Database,
  download: Download,
};

export const CARD_ICON_LABEL: Record<CardIcon, string> = {
  book: "Book", globe: "Globe", file: "Document", message: "Question", clock: "Clock", users: "People", library: "Library", search: "Search",
  newspaper: "Newspaper", graduation: "Graduation cap", calendar: "Calendar", map: "Map pin", mail: "Mail", phone: "Phone", layers: "Layers", video: "Video",
  database: "Database", download: "Download",
};
