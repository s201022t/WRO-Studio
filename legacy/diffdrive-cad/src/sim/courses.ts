import { CoursePresetId, RobotPose } from '../types/robot';

export interface CoursePresetInfo {
  id: CoursePresetId;
  label: string;
  subtitle: string;
  imageUrl: string | null;
  defaultWidthMm: number;
  defaultHeightMm: number;
  /** Official start box center & initial heading on the course mat (origin = bottom-left) */
  defaultStartPose: RobotPose;
}

export const DEFAULT_WRO_WIDTH_MM = 2362;
export const DEFAULT_WRO_HEIGHT_MM = 1143;

export const NONE_COURSE_PRESET: CoursePresetInfo = {
  id: 'none',
  label: 'コースなし（グリッドのみ）',
  subtitle: '自由走行用の計測グリッドフィールド',
  imageUrl: null,
  defaultWidthMm: DEFAULT_WRO_WIDTH_MM,
  defaultHeightMm: DEFAULT_WRO_HEIGHT_MM,
  defaultStartPose: { xMm: 0, yMm: 0, thetaRad: 0 },
};

export const COURSE_PRESETS: CoursePresetInfo[] = [
  {
    id: 'wro2026_senior',
    label: 'WRO2026Senior',
    subtitle: 'RoboMission Senior 2026 (Mosaic Masters)',
    imageUrl: '/assets/aistudio/WRO2026Senior_ed8a2918.png',
    defaultWidthMm: DEFAULT_WRO_WIDTH_MM,
    defaultHeightMm: DEFAULT_WRO_HEIGHT_MM,
    defaultStartPose: { xMm: 195, yMm: 190, thetaRad: 0 },
  },
  {
    id: 'wro2026_junior',
    label: 'WRO2026Junior',
    subtitle: 'RoboMission Junior 2026 (Heritage Heroes)',
    imageUrl: '/assets/aistudio/WRO2026Junior_19082739.png',
    defaultWidthMm: DEFAULT_WRO_WIDTH_MM,
    defaultHeightMm: DEFAULT_WRO_HEIGHT_MM,
    defaultStartPose: { xMm: 492, yMm: 571.5, thetaRad: Math.PI / 2 },
  },
  {
    id: 'wro2026_elementary',
    label: 'WRO2026Elementary',
    subtitle: 'RoboMission Elementary 2026 (Robot Rockstars)',
    imageUrl: '/assets/aistudio/WRO2026Elementary_7894771f.png',
    defaultWidthMm: DEFAULT_WRO_WIDTH_MM,
    defaultHeightMm: DEFAULT_WRO_HEIGHT_MM,
    defaultStartPose: { xMm: 2167, yMm: 571.5, thetaRad: -Math.PI / 2 },
  },
  NONE_COURSE_PRESET,
];

interface MapManifestEntry {
  id?: string;
  label?: string;
  subtitle?: string;
  image?: string | null;
  widthMm?: number;
  heightMm?: number;
  startPose?: {
    xMm?: number;
    yMm?: number;
    headingDeg?: number;
    thetaRad?: number;
  };
  enabled?: boolean;
}

interface MapManifestFile {
  maps?: MapManifestEntry[];
}

function resolveMapImageUrl(image: string | null | undefined): string | null {
  if (!image) return null;
  const trimmed = image.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:')
  ) {
    return trimmed;
  }
  return `/maps/${trimmed.replace(/^\.?\//, '')}`;
}

export async function loadCoursePresetsFromManifest(): Promise<CoursePresetInfo[]> {
  try {
    const res = await fetch('/maps/maps.json', { cache: 'no-store' });
    if (!res.ok) return COURSE_PRESETS;
    const data = (await res.json()) as MapManifestFile | MapManifestEntry[];
    const rawEntries = Array.isArray(data) ? data : Array.isArray(data?.maps) ? data.maps : [];
    if (rawEntries.length === 0) return COURSE_PRESETS;

    const loaded: CoursePresetInfo[] = [];
    for (let i = 0; i < rawEntries.length; i++) {
      const entry = rawEntries[i];
      if (!entry || entry.enabled === false) continue;

      const imageUrl = resolveMapImageUrl(entry.image);
      const id =
        entry.id?.trim() ||
        (entry.label ? entry.label.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_') : `map_${i + 1}`);
      const label = entry.label?.trim() || id;
      const widthMm =
        typeof entry.widthMm === 'number' && entry.widthMm > 0
          ? entry.widthMm
          : DEFAULT_WRO_WIDTH_MM;
      const heightMm =
        typeof entry.heightMm === 'number' && entry.heightMm > 0
          ? entry.heightMm
          : DEFAULT_WRO_HEIGHT_MM;

      const thetaRad =
        typeof entry.startPose?.thetaRad === 'number'
          ? entry.startPose.thetaRad
          : typeof entry.startPose?.headingDeg === 'number'
          ? (entry.startPose.headingDeg * Math.PI) / 180
          : 0;

      loaded.push({
        id,
        label,
        subtitle: entry.subtitle?.trim() || '',
        imageUrl,
        defaultWidthMm: widthMm,
        defaultHeightMm: heightMm,
        defaultStartPose: {
          xMm: typeof entry.startPose?.xMm === 'number' ? entry.startPose.xMm : 200,
          yMm: typeof entry.startPose?.yMm === 'number' ? entry.startPose.yMm : 200,
          thetaRad,
        },
      });
    }

    if (!loaded.some((c) => c.id === 'none')) {
      loaded.push(NONE_COURSE_PRESET);
    }

    return loaded.length > 0 ? loaded : COURSE_PRESETS;
  } catch {
    return COURSE_PRESETS;
  }
}

export function getCoursePreset(
  id: CoursePresetId,
  presets: CoursePresetInfo[] = COURSE_PRESETS
): CoursePresetInfo {
  return presets.find((c) => c.id === id) ?? presets[0] ?? COURSE_PRESETS[0];
}
