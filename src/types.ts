export type DestinationId =
  | "rayong"
  | "bangkok"
  | "chiangmai"
  | "fuji"
  | "paris"
  | "sydney"
  | "newyork"
  | "london"
  | "dubai"
  | "taipei"
  | "singapore"
  | "hongkong"
  | "iceland";

export type MusicTrackId = "lofi" | "musicbox" | "ambient" | "custom";

export type ChoreographyPreset = "romantic" | "hanabi" | "festival" | "shark";

export type FireworkShape =
  | "random"
  | "chrysanthemum"
  | "willow"
  | "peony"
  | "double"
  | "ring"
  | "heart"
  | "shark"
  | "palm"
  | "crossette"
  | "kamuro";

export type PaletteId =
  | "mix"
  | "gold"
  | "rose"
  | "emerald"
  | "sapphire"
  | "amethyst"
  | "crimson"
  | "silver";

export type QualityLevel = "low" | "medium" | "high";

export type AmbientSoundKind = "ocean" | "lake" | "harbor" | "river";

export type LanternTint =
  | "gold"
  | "rose"
  | "jade"
  | "lotus"
  | "heart"
  | "star"
  | "moon"
  | "shark";

export interface SavedLantern {
  id: string;
  text: string;
  tint: LanternTint;
  senderName: string;
  createdAt: number;
}

export interface WaterProfile {
  colors: [string, string, string, string];
  waveAmplitude: number;
  waveFrequency: number;
  reflectionClarity: number; // 0..1 (higher = calmer mirror reflection)
  shimmerRgb: string;
  ambientSound: AmbientSoundKind;
}

export interface DestinationConfig {
  id: DestinationId;
  en: string;
  th: string;
  shortTh: string;
  subtitleTh: string;
  countryCode: string;
  timezone: string;
  sky: [string, string, string, string];
  lightPollutionRgb: string;
  lightPollutionAlpha: number;
  milkyWayVisibility: number; // 0..1
  starVisibility: number; // 0..1
  moonX: number;
  moonY: number;
  moonRadiusScale: number;
  moonTint: string;
  moonPhase: number; // -1..1 (1 = full moon, 0.72 = waxing gibbous)
  hasAirplanes: boolean;
  water: WaterProfile;
}

export interface ShapeConfig {
  id: FireworkShape;
  label: string;
}

export interface PaletteConfig {
  id: PaletteId;
  label: string;
  swatch: string;
  core?: string;
  rgb?: string;
  secondaryRgb?: string;
}

export interface SolidPaletteConfig {
  id: Exclude<PaletteId, "mix">;
  label: string;
  swatch: string;
  core: string;
  rgb: string;
  secondaryRgb: string;
}

export interface DynamicLight {
  x: number;
  y: number;
  rgb: string;
  intensity: number;
  radius: number;
}

export interface WaterLightSource {
  x: number;
  rgb: string;
  intensity: number;
  spread: number;
  reach: number;
  startDepth?: number;
}

export interface SceneContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  horizonY: number;
  timeSec: number;
  dpr: number;
  quality: QualityLevel;
  parallaxX: number;
  parallaxY: number;
  skyFlash: number;
  skyFlashRgb: string;
  skyFlashX: number;
  skyFlashY: number;
  lights: DynamicLight[];
}

export interface SceneModule {
  id: DestinationId;
  init(width: number, height: number, horizonY: number, dpr: number, quality: QualityLevel): void;
  drawHorizon(sc: SceneContext): void;
  drawForeground?(sc: SceneContext): void;
  getWaterLights(sc: SceneContext): WaterLightSource[];
}

export interface MemberStatus {
  profileId: string;
  name: string;
  emoji: string;
  text: string;
  updatedAt: number;
  online?: boolean;
  lastSeenAt?: number;
}

export interface MemberPresence {
  profileId: string;
  name: string;
  lastSeenAt: number;
  online?: boolean;
}

export interface MemberLocation {
  profileId: string;
  name: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  placeName: string;
  updatedAt: number;
  online?: boolean;
  lastSeenAt?: number;
}

export interface LocationHistoryEntry {
  id: string;
  profileId: string;
  name: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  placeName: string;
  recordedAt: number;
}

export interface RoomMember {
  id: string;
  name: string;
  profileId?: string;
  status?: { emoji: string; text: string; updatedAt: number } | null;
}

export interface RoomState {
  code: string | null;
  memberId: string | null;
  profileId: string | null;
  members: RoomMember[];
  statuses: MemberStatus[];
  presence: MemberPresence[];
  locations: MemberLocation[];
  locationHistory: LocationHistoryEntry[];
  transport: "none" | "connecting" | "online" | "reconnecting" | "local-tabs";
  destinationId: DestinationId;
  isSpecial?: boolean;
  autoShow?: boolean;
}

export interface AppSettings {
  quality: QualityLevel;
  ambience: boolean;
  parallax: boolean;
  screenShake: boolean;
  webgl: boolean;
  sharkBuddy: boolean;
}
