import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  CheckCircle2,
  Download,
  FileJson,
  FileText,
  Film,
  HardDrive,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  clearDriveAccessToken,
  signInWithGoogleWorkspace,
  signOutWorkspace,
  subscribeDriveAccessToken,
} from '../lib/firebase';
import type { WeaponId } from '../lib/gameCatalog';
import {
  DEFAULT_SAVE_FILENAME,
  DEFAULT_VIDEO_FILENAME,
  deleteDriveFile,
  downloadDriveFileText,
  DriveApiError,
  findDriveFileByName,
  formatDriveFileSize,
  listDriveActivities,
  listDriveFiles,
  parseGameSavePayload,
  serializeGameSavePayload,
  uploadFileToDrive,
  type DriveActivityEntry,
  type DriveFileFilter,
  type DriveFileItem,
  type StardustSaveData,
} from '../lib/googleDrive';

interface GoogleDriveModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  gameSnapshot: {
    bestScore: number;
    selectedWeapon: WeaponId;
    lastScore: number;
    lastWave: number;
    lastKills: number;
  };
  pendingVideoBlob: Blob | null;
  onClearPendingVideo: () => void;
  onRestoreSave: (save: StardustSaveData) => void;
}

type PendingConfirmation =
  | {
      kind: 'delete';
      file: DriveFileItem;
    }
  | {
      kind: 'overwrite-save';
      existingFile: DriveFileItem;
      payloadJson: string;
    }
  | {
      kind: 'overwrite-video';
      existingFile: DriveFileItem;
      blob: Blob;
    };

const FILTER_LABELS: { id: DriveFileFilter; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'saves', label: 'セーブデータ' },
  { id: 'videos', label: '動画・メディア' },
];

function formatDateTimeJp(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderFileIcon(mimeType: string, name: string) {
  if (mimeType.includes('video') || name.endsWith('.webm') || name.endsWith('.mp4')) {
    return <Film className="h-4 w-4 text-amber-400 shrink-0" />;
  }
  if (mimeType === 'application/json' || name.endsWith('.json')) {
    return <FileJson className="h-4 w-4 text-cyan-400 shrink-0" />;
  }
  return <FileText className="h-4 w-4 text-slate-400 shrink-0" />;
}

export const GoogleDriveModal: React.FC<GoogleDriveModalProps> = ({
  open,
  onClose,
  user,
  gameSnapshot,
  pendingVideoBlob,
  onClearPendingVideo,
  onRestoreSave,
}) => {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [activities, setActivities] = useState<DriveActivityEntry[]>([]);
  const [showActivity, setShowActivity] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [filter, setFilter] = useState<DriveFileFilter>('all');
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<{
    name: string;
    content: string;
  } | null>(null);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingConfirmation | null>(null);

  useEffect(() => {
    return subscribeDriveAccessToken((token) => {
      setAccessToken(token);
    });
  }, []);

  const handleDriveFailure = useCallback((err: unknown, fallbackMessage: string) => {
    if (err instanceof DriveApiError) {
      if (err.needsAuth) {
        clearDriveAccessToken();
      }
      setErrorMsg(err.message);
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : fallbackMessage);
  }, []);

  const refreshFiles = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? accessToken;
      if (!token) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const list = await listDriveFiles(token, {
          searchText,
          filter,
          pageSize: 25,
        });
        setFiles(list);
        if (showActivity) {
          const act = await listDriveActivities(token);
          setActivities(act);
        }
      } catch (err) {
        handleDriveFailure(err, 'Googleドライブのファイル一覧取得に失敗しました。');
      } finally {
        setLoading(false);
      }
    },
    [accessToken, filter, handleDriveFailure, searchText, showActivity],
  );

  useEffect(() => {
    if (!open || !accessToken) return;
    void refreshFiles(accessToken);
  }, [open, accessToken, filter, showActivity, refreshFiles]);

  if (!open) return null;

  const isDriveConnected = Boolean(user && accessToken);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const { accessToken: token } = await signInWithGoogleWorkspace();
      if (!token) {
        setErrorMsg(
          'Googleドライブのアクセストークンを取得できませんでした。ポップアップで権限を許可して再度お試しください。',
        );
      } else {
        setStatusMsg('Googleドライブと接続しました。');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Google認証エラー: ${err.message}`
          : 'Googleアカウント認証に失敗しました。',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setFiles([]);
    setActivities([]);
    setPreviewFile(null);
    setPendingConfirm(null);
    setStatusMsg(null);
    setErrorMsg(null);
    await signOutWorkspace();
  };

  const handleSaveGameToDrive = async () => {
    if (!accessToken) return;
    setActionBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload = serializeGameSavePayload(gameSnapshot);
      const payloadJson = JSON.stringify(payload, null, 2);
      const existing = await findDriveFileByName(accessToken, DEFAULT_SAVE_FILENAME);
      if (existing) {
        setPendingConfirm({
          kind: 'overwrite-save',
          existingFile: existing,
          payloadJson,
        });
        return;
      }
      await uploadFileToDrive(accessToken, {
        name: DEFAULT_SAVE_FILENAME,
        mimeType: 'application/json',
        body: payloadJson,
        description: '星屑のアーク：軌道防衛戦 セーブデータ',
      });
      setStatusMsg(`「${DEFAULT_SAVE_FILENAME}」をGoogleドライブに保存しました。`);
      await refreshFiles(accessToken);
    } catch (err) {
      handleDriveFailure(err, 'セーブデータの保存に失敗しました。');
    } finally {
      setActionBusy(false);
    }
  };

  const handleUploadPendingVideo = async () => {
    if (!accessToken || !pendingVideoBlob) return;
    setActionBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const existing = await findDriveFileByName(accessToken, DEFAULT_VIDEO_FILENAME);
      if (existing) {
        setPendingConfirm({
          kind: 'overwrite-video',
          existingFile: existing,
          blob: pendingVideoBlob,
        });
        return;
      }
      await uploadFileToDrive(accessToken, {
        name: DEFAULT_VIDEO_FILENAME,
        mimeType: pendingVideoBlob.type || 'video/webm',
        body: pendingVideoBlob,
        description: '星屑のアーク：軌道防衛戦 公式紹介ムービー (WebM)',
      });
      onClearPendingVideo();
      setStatusMsg(`紹介動画「${DEFAULT_VIDEO_FILENAME}」をGoogleドライブに保存しました。`);
      await refreshFiles(accessToken);
    } catch (err) {
      handleDriveFailure(err, '動画のアップロードに失敗しました。');
    } finally {
      setActionBusy(false);
    }
  };

  const handleLoadOrPreviewFile = async (file: DriveFileItem) => {
    if (!accessToken) return;
    setActionBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (
        file.mimeType.includes('video') ||
        file.name.endsWith('.webm') ||
        file.name.endsWith('.mp4')
      ) {
        setPreviewFile({
          name: file.name,
          content: `ファイル種別: ${file.mimeType}\nサイズ: ${formatDriveFileSize(
            file.size,
          )}\n最終更新: ${formatDateTimeJp(file.modifiedTime)}\nID: ${file.id}`,
        });
        return;
      }

      const text = await downloadDriveFileText(accessToken, file.id);
      try {
        const parsedJson = JSON.parse(text) as unknown;
        const save = parseGameSavePayload(parsedJson);
        if (save) {
          onRestoreSave(save);
          setStatusMsg(
            `「${file.name}」から戦績を復元しました（BEST: ${save.bestScore.toLocaleString()} pts）。`,
          );
          setPreviewFile({
            name: file.name,
            content: JSON.stringify(save, null, 2),
          });
          return;
        }
      } catch {
        // non-JSON text preview
      }

      setPreviewFile({
        name: file.name,
        content: text.slice(0, 4000),
      });
    } catch (err) {
      handleDriveFailure(err, 'ファイルの読み込みに失敗しました。');
    } finally {
      setActionBusy(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm || !accessToken) return;
    const action = pendingConfirm;
    setPendingConfirm(null);
    setActionBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (action.kind === 'delete') {
        await deleteDriveFile(accessToken, action.file.id);
        setStatusMsg(`「${action.file.name}」をGoogleドライブから削除しました。`);
        if (previewFile?.name === action.file.name) {
          setPreviewFile(null);
        }
      } else if (action.kind === 'overwrite-save') {
        await uploadFileToDrive(accessToken, {
          name: DEFAULT_SAVE_FILENAME,
          mimeType: 'application/json',
          body: action.payloadJson,
          existingFileId: action.existingFile.id,
          description: '星屑のアーク：軌道防衛戦 セーブデータ',
        });
        setStatusMsg(`「${DEFAULT_SAVE_FILENAME}」を上書き保存しました。`);
      } else if (action.kind === 'overwrite-video') {
        await uploadFileToDrive(accessToken, {
          name: DEFAULT_VIDEO_FILENAME,
          mimeType: action.blob.type || 'video/webm',
          body: action.blob,
          existingFileId: action.existingFile.id,
          description: '星屑のアーク：軌道防衛戦 公式紹介ムービー (WebM)',
        });
        onClearPendingVideo();
        setStatusMsg(`「${DEFAULT_VIDEO_FILENAME}」を上書き保存しました。`);
      }
      await refreshFiles(accessToken);
    } catch (err) {
      handleDriveFailure(err, '操作の実行に失敗しました。');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Googleドライブ連携"
    >
      <div className="relative flex max-h-[88vh] w-full max-w-3xl flex-col rounded-xl border border-slate-700/80 bg-[#121927] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-5 w-5 text-cyan-400" />
            <h2 className="font-display text-lg font-bold text-slate-100">
              Googleドライブ連携・クラウドバックアップ
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Googleドライブ画面を閉じる"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Connection / Official Google Sign-In Bar */}
          {!isDriveConnected ? (
            <div className="rounded-xl border border-slate-700/80 bg-[#161F30] p-5 space-y-4">
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-white">
                  Googleドライブに接続
                </h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  {user
                    ? 'セキュリティ保護のため、Googleドライブへの接続トークンはブラウザのメモリ内のみに保持されます。ページ再読み込み後などは再度Googleドライブ接続の許可を行ってください。'
                    : 'Googleアカウントでログインすると、ゲームのセーブデータ（ベストスコア・装備構成）や録画した紹介ムービーをGoogleドライブに保存・復元・管理できます。'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={authBusy}
                  data-testid="google-drive-signin-btn"
                  className="inline-flex items-center gap-3 rounded-md border border-[#747775] bg-white px-4 py-2.5 text-sm font-semibold text-[#1F1F1F] shadow-sm hover:bg-slate-100 active:bg-slate-200 disabled:opacity-60 transition-colors"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>
                    {authBusy ? 'Google認証中...' : 'Googleでログイン（Drive連携）'}
                  </span>
                </button>

                {user && (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>ログアウト</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/70 bg-[#161F30] p-4">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
                  <span>{user?.displayName || 'パイロット'}（Drive接続中）</span>
                </div>
                <div className="text-xs text-slate-400 font-mono-tabular">
                  現在の自己ベスト: {gameSnapshot.bestScore.toLocaleString()} pts
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveGameToDrive}
                  disabled={actionBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>セーブデータをDriveに保存</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>ログアウト</span>
                </button>
              </div>
            </div>
          )}

          {/* Pending Trailer Video Upload Banner */}
          {pendingVideoBlob && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3.5">
              <div className="flex items-center gap-2.5 text-xs text-amber-100">
                <Film className="h-4 w-4 text-amber-400 shrink-0" />
                <span>
                  録画済み紹介ムービー（{formatDriveFileSize(pendingVideoBlob.size)}
                  ）をGoogleドライブに保存できます。
                </span>
              </div>
              <div className="flex items-center gap-2">
                {isDriveConnected && (
                  <button
                    type="button"
                    onClick={handleUploadPendingVideo}
                    disabled={actionBusy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>動画をアップロード</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClearPendingVideo}
                  className="rounded-lg border border-slate-600 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800"
                >
                  破棄
                </button>
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Connected Browser Area */}
          {isDriveConnected && (
            <div className="space-y-3">
              {/* Search & Filter Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void refreshFiles();
                  }}
                  className="flex flex-1 min-w-[220px] items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="ドライブ内のファイル名で検索..."
                      className="w-full rounded-lg border border-slate-700 bg-[#0F1624] py-2 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
                  >
                    検索
                  </button>
                </form>

                <div className="flex flex-wrap items-center gap-1.5">
                  {FILTER_LABELS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                        filter === tab.id
                          ? 'border-cyan-400 bg-cyan-500/20 text-white'
                          : 'border-slate-700 bg-[#0F1624] text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowActivity((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                      showActivity
                        ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                        : 'border-slate-700 bg-[#0F1624] text-slate-400 hover:text-white'
                    }`}
                  >
                    <Activity className="h-3.5 w-3.5" />
                    <span>履歴</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshFiles()}
                    disabled={loading}
                    aria-label="一覧を更新"
                    className="rounded-lg border border-slate-700 bg-[#0F1624] p-2 text-slate-300 hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              </div>

              {/* Optional Activity Panel */}
              {showActivity && (
                <div className="rounded-xl border border-slate-800 bg-[#0F1624] p-3 space-y-2">
                  <div className="text-xs font-bold text-amber-300">
                    最近のGoogleドライブ操作履歴
                  </div>
                  {activities.length === 0 ? (
                    <div className="text-xs text-slate-500">
                      表示可能な操作履歴がありません。
                    </div>
                  ) : (
                    <ul className="space-y-1 text-xs text-slate-300">
                      {activities.map((a) => (
                        <li
                          key={a.id}
                          className="flex items-center justify-between gap-3 border-b border-slate-800/60 pb-1 last:border-none last:pb-0"
                        >
                          <span className="truncate">
                            <span className="font-bold text-cyan-300">
                              [{a.actionLabel}]
                            </span>{' '}
                            {a.targetName}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0">
                            {formatDateTimeJp(a.timestamp)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* File List */}
              <div className="rounded-xl border border-slate-800 bg-[#0F1624] overflow-hidden">
                {loading && files.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Googleドライブのファイルを読み込み中...
                  </div>
                ) : files.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    該当するファイルが見つかりません。「セーブデータをDriveに保存」から作成できます。
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/80">
                    {files.map((file) => {
                      const isSave =
                        file.name === DEFAULT_SAVE_FILENAME ||
                        file.mimeType === 'application/json' ||
                        file.name.endsWith('.json');
                      return (
                        <div
                          key={file.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-800/30 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            {renderFileIcon(file.mimeType, file.name)}
                            <div className="min-w-0">
                              <div className="truncate text-xs font-bold text-slate-100">
                                {file.name}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-mono-tabular">
                                <span>{formatDateTimeJp(file.modifiedTime)}</span>
                                <span>·</span>
                                <span>{formatDriveFileSize(file.size)}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleLoadOrPreviewFile(file)}
                              disabled={actionBusy}
                              className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                            >
                              <Download className="h-3 w-3" />
                              <span>{isSave ? '読込・復元' : '詳細'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({ kind: 'delete', file })
                              }
                              disabled={actionBusy}
                              aria-label={`${file.name} を削除`}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>削除</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* File Preview Drawer */}
              {previewFile && (
                <div className="rounded-xl border border-slate-700 bg-[#0B101B] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-cyan-300">
                      ファイルプレビュー: {previewFile.name}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewFile(null)}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      閉じる
                    </button>
                  </div>
                  <pre className="max-h-40 overflow-auto rounded-lg bg-black/40 p-3 font-mono text-[11px] text-slate-300 whitespace-pre-wrap break-all">
                    {previewFile.content}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Mandatory Explicit Confirmation Dialog for Destructive / Overwrite Drive Actions */}
        {pendingConfirm && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center bg-black/80 p-4"
            role="alertdialog"
            aria-modal="true"
            aria-label="操作の確認"
          >
            <div className="w-full max-w-md rounded-xl border border-slate-600 bg-[#161F30] p-5 space-y-4 shadow-2xl">
              <div className="space-y-1.5">
                <h3 className="text-base font-black text-white">
                  {pendingConfirm.kind === 'delete'
                    ? 'Googleドライブからファイルを削除しますか？'
                    : '既存ファイルを上書き保存しますか？'}
                </h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  {pendingConfirm.kind === 'delete' ? (
                    <>
                      対象ファイル：
                      <span className="font-bold text-rose-300">
                        「{pendingConfirm.file.name}」
                      </span>
                      <br />
                      この操作を実行すると、Googleドライブ上のファイルが完全に削除されます。
                    </>
                  ) : (
                    <>
                      対象ファイル：
                      <span className="font-bold text-amber-300">
                        「{pendingConfirm.existingFile.name}」
                      </span>
                      （最終更新:{' '}
                      {formatDateTimeJp(pendingConfirm.existingFile.modifiedTime)}）
                      <br />
                      最新のゲームデータで上書き更新します。よろしいですか？
                    </>
                  )}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={() => void executeConfirmedAction()}
                  className={`rounded-lg px-4 py-2 text-xs font-black ${
                    pendingConfirm.kind === 'delete'
                      ? 'bg-rose-600 text-white hover:bg-rose-500'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  }`}
                >
                  {pendingConfirm.kind === 'delete'
                    ? '削除を確定'
                    : '上書き保存を実行'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
