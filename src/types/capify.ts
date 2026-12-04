export type AppView = 'home' | 'live' | 'looks' | 'projects' | 'leaderboard' | 'script' | 'editor';
export type EditorMode = 'quick' | 'studio';
export type AspectRatio = '9:16' | '1:1' | '16:9';
export type MobileEditorTab = 'looks' | 'captions' | 'tools' | 'timeline';
export type LiveEngine = 'gemini-live' | 'gemini-chunk' | 'browser-speech';
export type LanguageMode = 'sinhala' | 'mixed' | 'translate';

export type ToolTabId =
  | 'looks'
  | 'surprise'
  | 'typography'
  | 'colors'
  | 'glow'
  | 'bg'
  | 'position'
  | 'layers'
  | 'layout'
  | 'fx'
  | 'music'
  | 'customtext'
  | 'media';

export interface CaptionWord {
  text: string;
  start: number;
  end: number;
  confidence?: number;
}

export interface CaptionLine {
  id: string;
  behindPerson: boolean;
  muted: boolean;
  words: CaptionWord[];
}

export interface CaptionLayer {
  id: string;
  name: string;
  offsetY: number;
  visible: boolean;
  lines: CaptionLine[];
}

export interface CaptionLook {
  id: string;
  name: string;
  category: string;
  text: string;
  active: string;
  bg: string;
  pill: boolean;
  stroke: string;
  glow: string;
  anim: 'pop' | 'glow' | 'slide' | 'rise' | 'slam';
  tilt: number;
}

export interface ProjectStyle {
  fontFamily: string;
  fontSize: number;
  wordSpacing: number;
  verticalPos: number;
  textColor: string;
  activeColor: string;
  bgColor: string;
  bgEnabled: boolean;
  bgRadius: number;
  glowEnabled: boolean;
  glowIntensity: number;
  strokeWidth: number;
  behindPerson: boolean;
  wordTiming: boolean;
  customText: string;
  customTextPos: number;
  soundFx: 'none' | 'pop' | 'click' | 'whoosh';
  musicTrack: 'none' | 'lofi' | 'upbeat';
}

export interface Project {
  id: string;
  name: string;
  updatedAt: string;
  lookId: string;
  aspectRatio: AspectRatio;
  style: ProjectStyle;
  lines: CaptionLine[];
  layers: CaptionLayer[];
}

export interface TranscriptSegment {
  id: string;
  text: string;
  translation?: string;
  startSec: number;
  endSec: number;
  isFinal: boolean;
  engine: LiveEngine;
}

export type AiProviderId =
  | 'capify-gemini'
  | 'gemini'
  | 'openai'
  | 'groq'
  | 'elevenlabs'
  | 'custom';

export interface AiProviderSettings {
  provider: AiProviderId;
  apiKey: string;
  model: string;
  customBaseUrl: string;
  rememberKeyOnDevice: boolean;
}

export interface CapifyUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailVerified: boolean;
}

