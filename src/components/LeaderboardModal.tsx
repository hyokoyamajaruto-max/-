import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { Award, LogIn, LogOut, Trophy, Upload, X } from 'lucide-react';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogleWorkspace,
  signOutWorkspace,
} from '../lib/firebase';
import type { WeaponId } from '../lib/gameCatalog';
import type { DeviceControlMode } from '../game/types';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  latestRun: {
    score: number;
    wave: number;
    kills: number;
    weaponId: WeaponId;
    deviceMode: DeviceControlMode;
  } | null;
}

interface LeaderboardRow {
  id: string;
  pilotName: string;
  score: number;
  wave: number;
  kills: number;
  weaponId: WeaponId;
  deviceMode: DeviceControlMode;
}

const WEAPON_LABELS: Record<WeaponId, string> = {
  plasma: '連装プラズマ',
  scatter: '拡散レーザー',
  homing: '追尾ミサイル',
};

const DEVICE_LABELS: Record<DeviceControlMode, string> = {
  pc: 'PC',
  touch: 'タッチ',
  hybrid: 'ハイブリッド',
};

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  open,
  onClose,
  user,
  latestRun,
}) => {
  const [entries, setEntries] = useState<LeaderboardRow[]>([]);
  const [profileBest, setProfileBest] = useState<number | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSubmitted(false);
    setErrorMsg(null);

    const q = query(
      collection(db, 'leaderboard'),
      where('isPublic', '==', true),
      orderBy('score', 'desc'),
      limit(15),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: LeaderboardRow[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            pilotName: String(data.pilotName ?? 'パイロット'),
            score: Number(data.score ?? 0),
            wave: Number(data.wave ?? 1),
            kills: Number(data.kills ?? 0),
            weaponId: (data.weaponId as WeaponId) ?? 'plasma',
            deviceMode: (data.deviceMode as DeviceControlMode) ?? 'pc',
          };
        });
        setEntries(rows);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'leaderboard');
        } catch (wrapped) {
          setErrorMsg(
            wrapped instanceof Error
              ? 'ランキングの読み込みに失敗しました。'
              : '通信エラー',
          );
        }
      },
    );

    return () => unsub();
  }, [open]);

  useEffect(() => {
    if (!open || !user) {
      setProfileBest(null);
      return;
    }

    const loadProfile = async () => {
      const userPath = `users/${user.uid}`;
      try {
        const ref = doc(db, 'users', user.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          setProfileBest(Number(snap.data().bestScore ?? 0));
        } else {
          const safeName = (user.displayName || 'パイロット').slice(0, 40);
          await setDoc(ref, {
            uid: user.uid,
            displayName: safeName,
            ...(user.email ? { email: user.email.slice(0, 160) } : {}),
            bestScore: 0,
            highestWave: 1,
            totalKills: 0,
            preferredWeapon: 'plasma',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setProfileBest(0);
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, userPath);
        } catch {
          setErrorMsg('プロフィール同期に失敗しました。');
        }
      }
    };

    void loadProfile();
  }, [open, user]);

  if (!open) return null;

  const handleSignIn = async () => {
    setAuthBusy(true);
    setErrorMsg(null);
    try {
      await signInWithGoogleWorkspace();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Googleログインに失敗しました。',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOutWorkspace();
  };

  const handleSubmitRun = async () => {
    if (!user || !latestRun) return;
    setSubmitting(true);
    setErrorMsg(null);
    const pilotName = (user.displayName || 'パイロット').trim().slice(0, 40) || 'パイロット';
    const clampedScore = Math.max(0, Math.min(100000000, Math.round(latestRun.score)));
    const clampedWave = Math.max(1, Math.min(9999, Math.round(latestRun.wave)));
    const clampedKills = Math.max(0, Math.min(1000000, Math.round(latestRun.kills)));

    try {
      await addDoc(collection(db, 'leaderboard'), {
        uid: user.uid,
        pilotName,
        score: clampedScore,
        wave: clampedWave,
        kills: clampedKills,
        weaponId: latestRun.weaponId,
        deviceMode: latestRun.deviceMode,
        isPublic: true,
        createdAt: serverTimestamp(),
      });

      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const cur = snap.data();
        const nextBest = Math.max(Number(cur.bestScore ?? 0), clampedScore);
        const nextWave = Math.max(Number(cur.highestWave ?? 1), clampedWave);
        const nextKills = Math.min(10000000, Number(cur.totalKills ?? 0) + clampedKills);
        await updateDoc(userRef, {
          displayName: pilotName,
          bestScore: nextBest,
          highestWave: nextWave,
          totalKills: nextKills,
          preferredWeapon: latestRun.weaponId,
          updatedAt: serverTimestamp(),
        });
        setProfileBest(nextBest);
      }
      setSubmitted(true);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, 'leaderboard');
      } catch {
        setErrorMsg('戦績の保存に失敗しました。ログイン状態をご確認ください。');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ランキングと戦績"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-xl border border-slate-700/70 bg-[#121927] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-slate-100">
              軌道防衛ランキング・クラウド記録
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ランキングを閉じる"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Account Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/70 bg-[#161F30] p-4">
            {user ? (
              <>
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-slate-100">
                    {user.displayName || 'パイロット'}
                  </div>
                  <div className="text-xs text-slate-400 font-mono-tabular">
                    自己ベスト:{' '}
                    <span className="text-amber-400 font-bold">
                      {(profileBest ?? 0).toLocaleString()}
                    </span>{' '}
                    pts
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {latestRun && latestRun.score > 0 && (
                    <button
                      type="button"
                      onClick={handleSubmitRun}
                      disabled={submitting || submitted}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {submitted
                          ? '登録完了'
                          : submitting
                            ? '送信中...'
                            : `今回の記録 (${latestRun.score.toLocaleString()}) を登録`}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>ログアウト</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="text-xs text-slate-300">
                  Googleアカウントでログインすると、自己ベストやランキングをクラウドに保存できます。
                </div>
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={authBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{authBusy ? '認証中...' : 'Googleでログイン'}</span>
                </button>
              </>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Leaderboard Table */}
          <div className="rounded-xl border border-slate-800 bg-[#0F1624] overflow-hidden">
            {entries.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center space-y-2">
                <Award className="h-8 w-8 text-slate-600" />
                <p className="text-sm text-slate-400">
                  まだランキング記録がありません。最初のスコアを登録しましょう！
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-[#161F30] text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">順位</th>
                    <th className="px-4 py-2.5 font-bold">パイロット</th>
                    <th className="px-4 py-2.5 font-bold">装備 / 操作</th>
                    <th className="px-4 py-2.5 font-bold text-right">Wave</th>
                    <th className="px-4 py-2.5 font-bold text-right">スコア</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {entries.map((row, idx) => (
                    <tr key={row.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-2.5 font-mono-tabular font-bold text-amber-400">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-100">
                        {row.pilotName}
                      </td>
                      <td className="px-4 py-2.5 text-slate-400">
                        {WEAPON_LABELS[row.weaponId]} / {DEVICE_LABELS[row.deviceMode]}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular text-slate-300">
                        {row.wave}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular font-bold text-cyan-300">
                        {row.score.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
