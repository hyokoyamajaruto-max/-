import type { WeaponId } from './gameCatalog';

export type DriveFileFilter = 'all' | 'saves' | 'videos';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  description?: string;
}

export interface DriveActivityEntry {
  id: string;
  timestamp: string;
  actionLabel: string;
  targetName: string;
}

export interface StardustSaveData {
  app: 'stardust-ark';
  version: 1;
  bestScore: number;
  selectedWeapon: WeaponId;
  lastScore: number;
  lastWave: number;
  lastKills: number;
  savedAt: string;
}

export class DriveApiError extends Error {
  readonly status: number;
  readonly needsAuth: boolean;

  constructor(message: string, status: number, needsAuth = false) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.needsAuth = needsAuth;
  }
}

export const DEFAULT_SAVE_FILENAME = 'stardust-ark-save.json';
export const DEFAULT_VIDEO_FILENAME = 'stardust-ark-intro.webm';

export function escapeDriveQueryValue(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function buildDriveSearchQuery(
  searchText: string,
  filter: DriveFileFilter,
): string {
  const clauses: string[] = ['trashed = false'];
  const trimmed = searchText.trim();
  if (trimmed.length > 0) {
    clauses.push(`name contains '${escapeDriveQueryValue(trimmed)}'`);
  }
  if (filter === 'saves') {
    clauses.push(
      "(mimeType = 'application/json' or name contains 'stardust-ark-save')",
    );
  } else if (filter === 'videos') {
    clauses.push(
      "(mimeType contains 'video/' or name contains '.webm' or name contains '.mp4')",
    );
  }
  return clauses.join(' and ');
}

export function formatDriveFileSize(rawSize?: string | number): string {
  if (rawSize === undefined || rawSize === null || rawSize === '') {
    return '—';
  }
  const bytes = Number(rawSize);
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function serializeGameSavePayload(input: {
  bestScore: number;
  selectedWeapon: WeaponId;
  lastScore: number;
  lastWave: number;
  lastKills: number;
  savedAt?: string;
}): StardustSaveData {
  const validWeapon: WeaponId =
    input.selectedWeapon === 'scatter' || input.selectedWeapon === 'homing'
      ? input.selectedWeapon
      : 'plasma';
  return {
    app: 'stardust-ark',
    version: 1,
    bestScore: Math.max(0, Math.round(input.bestScore)),
    selectedWeapon: validWeapon,
    lastScore: Math.max(0, Math.round(input.lastScore)),
    lastWave: Math.max(1, Math.round(input.lastWave)),
    lastKills: Math.max(0, Math.round(input.lastKills)),
    savedAt: input.savedAt ?? new Date().toISOString(),
  };
}

export function parseGameSavePayload(raw: unknown): StardustSaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'stardust-ark') return null;
  const bestScore = Number(obj.bestScore);
  if (!Number.isFinite(bestScore) || bestScore < 0) return null;
  const weapon =
    obj.selectedWeapon === 'scatter' || obj.selectedWeapon === 'homing'
      ? obj.selectedWeapon
      : 'plasma';
  return {
    app: 'stardust-ark',
    version: 1,
    bestScore: Math.round(bestScore),
    selectedWeapon: weapon,
    lastScore: Math.max(0, Math.round(Number(obj.lastScore) || 0)),
    lastWave: Math.max(1, Math.round(Number(obj.lastWave) || 1)),
    lastKills: Math.max(0, Math.round(Number(obj.lastKills) || 0)),
    savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : '',
  };
}

async function handleDriveResponse(res: Response): Promise<Response> {
  if (res.ok) return res;
  const needsAuth = res.status === 401;
  let detail = `ステータス ${res.status}`;
  try {
    const errJson = (await res.json()) as {
      error?: { message?: string };
    };
    if (errJson?.error?.message) {
      detail = errJson.error.message;
    }
  } catch {
    // ignore non-json error body
  }
  if (res.status === 401) {
    throw new DriveApiError(
      'Googleドライブの認証期限が切れたか、再認証が必要です。',
      401,
      true,
    );
  }
  if (res.status === 403) {
    throw new DriveApiError(
      `Googleドライブへのアクセス権限が不足しています (${detail})`,
      403,
      false,
    );
  }
  throw new DriveApiError(`Googleドライブ通信エラー: ${detail}`, res.status, needsAuth);
}

export async function listDriveFiles(
  accessToken: string,
  options: { searchText?: string; filter?: DriveFileFilter; pageSize?: number } = {},
): Promise<DriveFileItem[]> {
  const q = buildDriveSearchQuery(options.searchText ?? '', options.filter ?? 'all');
  const params = new URLSearchParams({
    q,
    pageSize: String(options.pageSize ?? 25),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,size,modifiedTime,description)',
  });

  const res = await handleDriveResponse(
    await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  );
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function findDriveFileByName(
  accessToken: string,
  fileName: string,
): Promise<DriveFileItem | null> {
  const params = new URLSearchParams({
    q: `name = '${escapeDriveQueryValue(fileName)}' and trashed = false`,
    pageSize: '1',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,size,modifiedTime,description)',
  });
  const res = await handleDriveResponse(
    await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  );
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

export async function uploadFileToDrive(
  accessToken: string,
  params: {
    name: string;
    mimeType: string;
    body: Blob | string;
    description?: string;
    existingFileId?: string;
  },
): Promise<DriveFileItem> {
  const metadata = {
    name: params.name,
    mimeType: params.mimeType,
    ...(params.description ? { description: params.description } : {}),
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
  );
  const payloadBlob =
    typeof params.body === 'string'
      ? new Blob([params.body], { type: params.mimeType })
      : params.body;
  form.append('file', payloadBlob);

  const isUpdate = Boolean(params.existingFileId);
  const url = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        params.existingFileId!,
      )}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,description`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,description';

  const res = await handleDriveResponse(
    await fetch(url, {
      method: isUpdate ? 'PATCH' : 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    }),
  );
  return (await res.json()) as DriveFileItem;
}

export async function downloadDriveFileText(
  accessToken: string,
  fileId: string,
): Promise<string> {
  const res = await handleDriveResponse(
    await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    ),
  );
  return await res.text();
}

export async function deleteDriveFile(
  accessToken: string,
  fileId: string,
): Promise<void> {
  await handleDriveResponse(
    await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    ),
  );
}

export async function listDriveActivities(
  accessToken: string,
): Promise<DriveActivityEntry[]> {
  const res = await fetch('https://driveactivity.googleapis.com/v2/activity:query', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ pageSize: 8 }),
  });

  if (!res.ok) {
    if (res.status === 401) {
      throw new DriveApiError(
        'Googleドライブの認証期限が切れました。',
        401,
        true,
      );
    }
    return [];
  }

  const data = (await res.json()) as {
    activities?: Array<{
      timestamp?: string;
      primaryActionDetail?: Record<string, unknown>;
      targets?: Array<{ driveItem?: { title?: string } }>;
    }>;
  };

  if (!Array.isArray(data.activities)) return [];

  return data.activities.map((item, idx) => {
    const actionKey = item.primaryActionDetail
      ? Object.keys(item.primaryActionDetail)[0] ?? 'edit'
      : 'edit';
    const actionMap: Record<string, string> = {
      create: '新規作成',
      edit: '編集・更新',
      move: '移動',
      rename: '名前変更',
      delete: '削除',
      restore: '復元',
      permissionChange: '共有設定変更',
      comment: 'コメント',
    };
    return {
      id: `${item.timestamp ?? 'act'}-${idx}`,
      timestamp: item.timestamp ?? '',
      actionLabel: actionMap[actionKey] ?? '操作',
      targetName: item.targets?.[0]?.driveItem?.title ?? '名称未設定ファイル',
    };
  });
}
