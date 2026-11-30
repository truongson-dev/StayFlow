import { Compass as CompassGlyph } from './icon-glyphs';
import { Phone as PhoneGlyph, MapPin as MapPinGlyph, Hash as HashGlyph } from './icon-glyphs';
import { useIconStroke } from './icon-style';
import { Paperclip as PaperclipGlyph } from './icon-glyphs';
import { RefreshCw as RefreshCwGlyph } from './icon-glyphs';
import { Volume2 as Volume2Glyph } from './icon-glyphs';
import { PanelLeft as PanelLeftGlyph } from './icon-glyphs';
import { Ticket as TicketGlyph } from './icon-glyphs';
import { LayoutDashboard as LayoutDashboardGlyph } from './icon-glyphs';
import { Workflow as WorkflowGlyph } from './icon-glyphs';
import { Building2 as Building2Glyph } from './icon-glyphs';
import { Briefcase as BriefcaseGlyph, IdCard as IdCardGlyph } from './icon-glyphs';
import {
  LogIn as LogInGlyph,
  LogOut as LogOutGlyph,
  CalendarClock as CalendarClockGlyph,
  QrCode as QrCodeGlyph,
  ClipboardPen as ClipboardPenGlyph,
  MessageSquareText as MessageSquareTextGlyph,
  Archive as ArchiveGlyph,
  Inbox as InboxGlyph,
  Mic as MicGlyph,
  MicOff as MicOffGlyph,
  Layers as LayersGlyph,
  ListChecks as ListChecksGlyph,
  DoorOpen as DoorOpenGlyph,
  Trash2 as Trash2Glyph,
  History as HistoryGlyph,
  UserPen as UserPenGlyph,
} from './icon-glyphs';
import type { ComponentType } from 'react';
import { getTokenValue, getVariableValue, useTheme, type ColorTokens, type SizeTokens, type Token } from 'tamagui';

import {
  ArrowLeft as ArrowLeftGlyph,
  ArrowRight as ArrowRightGlyph,
  Bell as BellGlyph,
  Bot as BotGlyph,
  Bed as BedGlyph,
  Brush as BrushGlyph,
  Building as BuildingGlyph,
  Calendar as CalendarGlyph,
  Check as CheckGlyph,
  CheckCircle as CheckCircleGlyph,
  ChevronDown as ChevronDownGlyph,
  ChevronLeft as ChevronLeftGlyph,
  ChevronRight as ChevronRightGlyph,
  Circle as CircleGlyph,
  CirclePlus as CirclePlusGlyph,
  Clipboard as ClipboardGlyph,
  Clock as ClockGlyph,
  Dot as DotGlyph,
  Download as DownloadGlyph,
  Eye as EyeGlyph,
  EyeOff as EyeOffGlyph,
  Globe as GlobeGlyph,
  Headphones as HeadphonesGlyph,
  HelpCircle as HelpCircleGlyph,
  Info as InfoGlyph,
  KeyRound as KeyRoundGlyph,
  LockKeyhole as LockKeyholeGlyph,
  Mail as MailGlyph,
  Minus as MinusGlyph,
  Package as PackageGlyph,
  ShoppingCart as ShoppingCartGlyph,
  Pause as PauseGlyph,
  Play as PlayGlyph,
  Plus as PlusGlyph,
  Printer as PrinterGlyph,
  Search as SearchGlyph,
  Send as SendGlyph,
  Square as SquareGlyph,
  Settings as SettingsGlyph,
  SlidersHorizontal as SlidersHorizontalGlyph,
  Shield as ShieldGlyph,
  ShieldCheck as ShieldCheckGlyph,
  Snowflake as SnowflakeGlyph,
  Sun as SunGlyph,
  Moon as MoonGlyph,
  User as UserGlyph,
  UserRound as UserRoundGlyph,
  Users as UsersGlyph,
  X as XGlyph,
} from './icon-glyphs';

export type IconProps = {
  size?: number | SizeTokens;
  color?: ColorTokens;
  strokeWidth?: number;
  'aria-label'?: string;
};

function createIcon(
  Glyph: ComponentType<{
    size?: number;
    color?: string;
    strokeWidth?: number;
    fill?: 'none';
    strokeLinecap?: 'round';
    strokeLinejoin?: 'round';
    pointerEvents?: 'none';
  }>,
) {
  return function Icon({ size = '$icon', color = '$color', strokeWidth, 'aria-label': label }: IconProps) {
    const theme = useTheme();
    const defaultStroke = useIconStroke();
    const resolvedColor =
      typeof color === 'string' && color.startsWith('$')
        ? getVariableValue(theme[color.slice(1) as keyof typeof theme]) || getTokenValue(color as Token, 'color')
        : color;
    return (
      <Glyph
        pointerEvents="none"
        size={typeof size === 'number' ? size : getTokenValue(size as Token, 'size')}
        color={String(resolvedColor)}
        strokeWidth={Math.max(1, strokeWidth ?? defaultStroke)}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-label={label}
        aria-hidden={!label}
      />
    );
  };
}

export const ArrowLeft = createIcon(ArrowLeftGlyph);
export const ArrowRight = createIcon(ArrowRightGlyph);
export const Bell = createIcon(BellGlyph);
export const Bot = createIcon(BotGlyph);
export const Bed = createIcon(BedGlyph);
export const Brush = createIcon(BrushGlyph);
export const Building = createIcon(BuildingGlyph);
export const Calendar = createIcon(CalendarGlyph);
export const Check = createIcon(CheckGlyph);
export const CheckCircle = createIcon(CheckCircleGlyph);
export const ChevronDown = createIcon(ChevronDownGlyph);
export const ChevronLeft = createIcon(ChevronLeftGlyph);
export const ChevronRight = createIcon(ChevronRightGlyph);
export const Circle = createIcon(CircleGlyph);
export const CirclePlus = createIcon(CirclePlusGlyph);
export const Clipboard = createIcon(ClipboardGlyph);
export const Clock = createIcon(ClockGlyph);
export const Dot = createIcon(DotGlyph);
export const Download = createIcon(DownloadGlyph);
export const Eye = createIcon(EyeGlyph);
export const EyeOff = createIcon(EyeOffGlyph);
export const Globe = createIcon(GlobeGlyph);
export const Headphones = createIcon(HeadphonesGlyph);
export const HelpCircle = createIcon(HelpCircleGlyph);
export const Info = createIcon(InfoGlyph);
export const KeyRound = createIcon(KeyRoundGlyph);
export const LockKeyhole = createIcon(LockKeyholeGlyph);
export const Mail = createIcon(MailGlyph);
export const Minus = createIcon(MinusGlyph);
export const Package = createIcon(PackageGlyph);
export const ShoppingCart = createIcon(ShoppingCartGlyph);
export const Pause = createIcon(PauseGlyph);
export const Play = createIcon(PlayGlyph);
export const Plus = createIcon(PlusGlyph);
export const Printer = createIcon(PrinterGlyph);
export const Search = createIcon(SearchGlyph);
export const Send = createIcon(SendGlyph);
export const Square = createIcon(SquareGlyph);
export const Settings = createIcon(SettingsGlyph);
export const Shield = createIcon(ShieldGlyph);
export const ShieldCheck = createIcon(ShieldCheckGlyph);
export const Moon = createIcon(MoonGlyph);
export const Snowflake = createIcon(SnowflakeGlyph);
export const Sun = createIcon(SunGlyph);
export const User = createIcon(UserGlyph);
export const UserRound = createIcon(UserRoundGlyph);
export const Users = createIcon(UsersGlyph);
export const X = createIcon(XGlyph);

export const SlidersHorizontal = createIcon(SlidersHorizontalGlyph);

export const LogIn = createIcon(LogInGlyph);
export const LogOut = createIcon(LogOutGlyph);
export const CalendarClock = createIcon(CalendarClockGlyph);
export const QrCode = createIcon(QrCodeGlyph);
export const ClipboardPen = createIcon(ClipboardPenGlyph);
export const MessageSquareText = createIcon(MessageSquareTextGlyph);
export const Archive = createIcon(ArchiveGlyph);
export const Inbox = createIcon(InboxGlyph);
export const Mic = createIcon(MicGlyph);
export const MicOff = createIcon(MicOffGlyph);
export const Layers = createIcon(LayersGlyph);
export const ListChecks = createIcon(ListChecksGlyph);
export const DoorOpen = createIcon(DoorOpenGlyph);
export const Trash2 = createIcon(Trash2Glyph);
export const History = createIcon(HistoryGlyph);
export const UserPen = createIcon(UserPenGlyph);

export const Building2 = createIcon(Building2Glyph);
export const Briefcase = createIcon(BriefcaseGlyph);
export const IdCard = createIcon(IdCardGlyph);

export const LayoutDashboard = createIcon(LayoutDashboardGlyph);
export const Workflow = createIcon(WorkflowGlyph);

export const Ticket = createIcon(TicketGlyph);

export const PanelLeft = createIcon(PanelLeftGlyph);

export const Volume2 = createIcon(Volume2Glyph);

export const RefreshCw = createIcon(RefreshCwGlyph);

export const Paperclip = createIcon(PaperclipGlyph);

import { Camera as CameraGlyph } from './icon-glyphs';
export const Camera = createIcon(CameraGlyph);

import { Video as VideoGlyph } from './icon-glyphs';
export const Video = createIcon(VideoGlyph);

import { Images as ImagesGlyph } from './icon-glyphs';
export const Images = createIcon(ImagesGlyph);

import { House as HouseGlyph } from './icon-glyphs';
export const House = createIcon(HouseGlyph);

import { ConciergeBell as ConciergeBellGlyph } from './icon-glyphs';
export const ConciergeBell = createIcon(ConciergeBellGlyph);

import { Siren as SirenGlyph } from './icon-glyphs';
export const Siren = createIcon(SirenGlyph);

import { CircleAlert as CircleAlertGlyph } from './icon-glyphs';
export const CircleAlert = createIcon(CircleAlertGlyph);

import { TriangleAlert as TriangleAlertGlyph } from './icon-glyphs';
export const TriangleAlert = createIcon(TriangleAlertGlyph);

export const Phone = createIcon(PhoneGlyph);
export const MapPin = createIcon(MapPinGlyph);
export const Hash = createIcon(HashGlyph);

import { Wallet as WalletGlyph } from './icon-glyphs';
export const Wallet = createIcon(WalletGlyph);

import { Maximize2 as Maximize2Glyph, Minimize2 as Minimize2Glyph } from './icon-glyphs';
export const Maximize2 = createIcon(Maximize2Glyph);
export const Minimize2 = createIcon(Minimize2Glyph);

import { Columns3 as Columns3Glyph } from './icon-glyphs';
export const Columns3 = createIcon(Columns3Glyph);

import { LayoutGrid as LayoutGridGlyph } from './icon-glyphs';
export const LayoutGrid = createIcon(LayoutGridGlyph);

export const Compass = createIcon(CompassGlyph);

import {
  Apple as AppleGlyph,
  Chrome as ChromeGlyph,
  ExternalLink as ExternalLinkGlyph,
  Smartphone as SmartphoneGlyph,
} from './icon-glyphs';
export const Apple = createIcon(AppleGlyph);
export const Chrome = createIcon(ChromeGlyph);
export const ExternalLink = createIcon(ExternalLinkGlyph);
export const Smartphone = createIcon(SmartphoneGlyph);

import { ArrowDown as ArrowDownGlyph, ArrowUp as ArrowUpGlyph, ChartColumn as ChartColumnGlyph } from './icon-glyphs';
export const ArrowDown = createIcon(ArrowDownGlyph);
export const ArrowUp = createIcon(ArrowUpGlyph);
export const ChartColumn = createIcon(ChartColumnGlyph);

import { FileArchive as FileArchiveGlyph, Folder as FolderGlyph, Puzzle as PuzzleGlyph } from './icon-glyphs';
export const FileArchive = createIcon(FileArchiveGlyph);
export const Folder = createIcon(FolderGlyph);
export const Puzzle = createIcon(PuzzleGlyph);
