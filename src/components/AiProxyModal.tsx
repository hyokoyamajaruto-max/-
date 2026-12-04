import React, { useEffect, useRef, useState } from 'react';
import { GoogleGenAI } from '@google/genai';
import {
  Brain,
  Check,
  Compass,
  ExternalLink,
  Gamepad2,
  Globe,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { WeaponId } from '../lib/gameCatalog';

interface AiProxyModalProps {
  open: boolean;
  onClose: () => void;
  currentWeapon: WeaponId;
  onEquipWeapon: (weaponId: WeaponId) => void;
  stats: { score: number; wave: number; kills: number };
}

type LabTab = 'semantic' | 'search' | 'strategy' | 'research' | 'genie';

interface SemanticMatch {
  id: string;
  weaponId: WeaponId;
  title: string;
  category: string;
  summary: string;
  fireRateLabel: string;
  rangeLabel: string;
  similarity: number;
}

export const AiProxyModal: React.FC<AiProxyModalProps> = ({
  open,
  onClose,
  currentWeapon,
  onEquipWeapon,
  stats,
}) => {
  const [tab, setTab] = useState<LabTab>('semantic');

  // Semantic Search State
  const [semanticQuery, setSemanticQuery] = useState(
    'タッチパネルで回避に集中しながら自動で敵を倒したい',
  );
  const [semanticResults, setSemanticResults] = useState<SemanticMatch[]>([]);
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);

  // Google Search Grounding State
  const [searchQuery, setSearchQuery] = useState('2026年 ブラウザHTML5ゲーム 最新トレンド');
  const [searchText, setSearchText] = useState('');
  const [searchSources, setSearchSources] = useState<{ uri: string; title: string }[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // High Thinking Strategy State
  const [strategyQuestion, setStrategyQuestion] = useState(
    'スナイパー衛星と突進チャージャーが同時に来た時の立ち回りを教えて',
  );
  const [strategyText, setStrategyText] = useState('');
  const [strategyLoading, setStrategyLoading] = useState(false);
  const [strategyError, setStrategyError] = useState<string | null>(null);

  // Deep Research State
  const [researchTopic, setResearchTopic] = useState(
    'ツインスティックシューティングゲームの難易度カーブと手触り設計のベストプラクティス',
  );
  const [researchStatus, setResearchStatus] = useState<string | null>(null);
  const [researchText, setResearchText] = useState('');
  const [researchThoughts, setResearchThoughts] = useState<string[]>([]);
  const [researchError, setResearchError] = useState<string | null>(null);

  // Genie 4 Live World State
  const genieVideoRef = useRef<HTMLVideoElement | null>(null);
  const genieStopRef = useRef<(() => Promise<void>) | null>(null);
  const genieSendKeyRef = useRef<
    ((action: 'key_down' | 'key_up', input: 'key_w' | 'key_a' | 'key_s' | 'key_d') => Promise<void>) | null
  >(null);
  const [geniePrompt, setGeniePrompt] = useState(
    'First-person view gliding forward inside an illuminated orbital titanium canyon above Earth, crisp metallic reflections, soft thruster audio',
  );
  const [genieStatus, setGenieStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [genieError, setGenieError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (genieStopRef.current) {
        void genieStopRef.current();
        genieStopRef.current = null;
      }
    };
  }, []);

  if (!open) return null;

  const runSemanticMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSemanticLoading(true);
    setSemanticError(null);
    try {
      const res = await fetch('/api/proxy/semantic-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: semanticQuery }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '検索に失敗しました');
      setSemanticResults(data.matches || []);
    } catch (err) {
      setSemanticError(err instanceof Error ? err.message : '通信エラー');
    } finally {
      setSemanticLoading(false);
    }
  };

  const runWebSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchLoading(true);
    setSearchError(null);
    try {
      const res = await fetch('/api/proxy/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: searchQuery }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '検索に失敗しました');
      setSearchText(data.text || '');
      setSearchSources(data.sources || []);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : '通信エラー');
    } finally {
      setSearchLoading(false);
    }
  };

  const runDeepStrategy = async (e: React.FormEvent) => {
    e.preventDefault();
    setStrategyLoading(true);
    setStrategyError(null);
    try {
      const res = await fetch('/api/proxy/deep-strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          score: stats.score,
          wave: stats.wave,
          kills: stats.kills,
          weaponId: currentWeapon,
          question: strategyQuestion,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '分析に失敗しました');
      setStrategyText(data.analysis || '');
    } catch (err) {
      setStrategyError(err instanceof Error ? err.message : '通信エラー');
    } finally {
      setStrategyLoading(false);
    }
  };

  const runDeepResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setResearchStatus('in_progress');
    setResearchError(null);
    setResearchText('');
    setResearchThoughts([]);
    try {
      const res = await fetch('/api/proxy/deep-research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: researchTopic }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'リサーチ開始に失敗しました');

      const interactionId = data.interactionId;
      for (let i = 0; i < 36; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        const pollRes = await fetch(`/api/proxy/deep-research/${interactionId}`);
        const pollData = await pollRes.json();
        if (!pollRes.ok) throw new Error(pollData.error || '進捗取得エラー');
        if (pollData.thoughts?.length) setResearchThoughts(pollData.thoughts);
        if (pollData.status === 'completed') {
          setResearchStatus('completed');
          setResearchText(pollData.text || '');
          return;
        }
        if (pollData.status === 'failed') {
          throw new Error(pollData.error || 'ディープリサーチが失敗しました');
        }
      }
    } catch (err) {
      setResearchStatus(null);
      setResearchError(err instanceof Error ? err.message : '通信エラー');
    }
  };

  const startGenieWorldSession = async () => {
    setGenieStatus('connecting');
    setGenieError(null);
    try {
      const res = await fetch('/api/proxy/genie-session', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Genie 4 セッション作成に失敗しました');

      const clientAi = new GoogleGenAI({
        apiKey: data.authToken,
        apiVersion: 'v1beta',
      });
      const session = await clientAi.interactions.connect(data.interactionId, {
        transport: 'webrtc',
      });
      if (genieVideoRef.current) {
        session.transport.setVideoElement(genieVideoRef.current);
      }

      const ended = (async () => {
        try {
          for await (const event of session.receive()) {
            if (event.event_type === 'error') {
              setGenieError(event.error?.message || 'Genie 4 エラーが発生しました');
            } else if (event.event_type === 'interaction.completed') {
              setGenieStatus('idle');
            }
          }
        } catch (err) {
          setGenieError(err instanceof Error ? err.message : String(err));
        }
      })();

      await session.send({
        event_type: 'world_setup',
        world_prompt: { text: geniePrompt },
      });

      genieSendKeyRef.current = (action, input) =>
        session.send({ event_type: 'user_action', action, input });

      genieStopRef.current = async () => {
        try {
          await session.complete();
          await ended;
        } catch {
          session.detach();
        }
        setGenieStatus('idle');
      };

      setGenieStatus('live');
    } catch (err) {
      setGenieStatus('idle');
      setGenieError(err instanceof Error ? err.message : 'Genie 4 接続エラー');
    }
  };

  const tabs: { id: LabTab; label: string; icon: React.ReactNode }[] = [
    { id: 'semantic', label: '装備スマート検索', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'search', label: 'Web攻略検索', icon: <Globe className="h-4 w-4" /> },
    { id: 'strategy', label: '高度戦略コーチ', icon: <Brain className="h-4 w-4" /> },
    { id: 'research', label: 'ディープリサーチ', icon: <Compass className="h-4 w-4" /> },
    { id: 'genie', label: 'ライブワールド', icon: <Gamepad2 className="h-4 w-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AIプロキシ戦術ラボ"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-xl border border-slate-700/70 bg-[#121927] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Search className="h-5 w-5 text-cyan-400" />
            <h2 className="font-display text-lg font-bold text-slate-100">
              AIプロキシ戦術ラボ
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              if (genieStopRef.current) {
                void genieStopRef.current();
                genieStopRef.current = null;
              }
              onClose();
            }}
            aria-label="AIラボを閉じる"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-slate-800 bg-[#0F1624] px-4 py-2.5">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'semantic' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-300">
                やりたい戦い方や苦手な敵を自然な日本語で入力すると、サーバープロキシ経由のベクトル類似度検索で最適な武器モジュールを提案します。
              </p>
              <div className="flex flex-wrap gap-2">
                {[
                  'タッチパネルで回避しながら自動で攻撃したい',
                  '大量の敵に囲まれた時に範囲攻撃で一掃したい',
                  '遠くのスナイパーやボスを正確に狙撃したい',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSemanticQuery(preset)}
                    className="rounded-lg border border-slate-700 bg-[#0F1624] px-2.5 py-1.5 text-xs text-slate-300 hover:border-cyan-400 hover:text-white transition-colors"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <form onSubmit={runSemanticMatch} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={semanticQuery}
                  onChange={(e) => setSemanticQuery(e.target.value)}
                  placeholder="例: 大量の敵に囲まれた時に範囲攻撃で一掃したい"
                  className="flex-1 rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={semanticLoading}
                  className="rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 whitespace-nowrap"
                >
                  {semanticLoading ? '解析中...' : '最適装備を検索'}
                </button>
              </form>
              {semanticError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200">
                  {semanticError}
                </div>
              )}
              <div className="grid gap-3">
                {semanticResults.map((match) => {
                  const equipped = currentWeapon === match.weaponId;
                  return (
                    <div
                      key={match.id}
                      className="rounded-xl border border-slate-700/80 bg-[#161F30] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          <span className="font-bold text-cyan-300">{match.category}</span>
                          <span>·</span>
                          <span className="font-mono-tabular">一致度 {match.similarity}%</span>
                          <span>·</span>
                          <span>{match.fireRateLabel}</span>
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-100">
                          {match.title}
                        </h3>
                        <p className="text-xs text-slate-300 leading-relaxed">{match.summary}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onEquipWeapon(match.weaponId)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                          equipped
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                            : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        }`}
                      >
                        {equipped && <Check className="h-4 w-4" />}
                        <span>{equipped ? '装備中' : 'この武器を装備'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'search' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-300">
                Google検索グラウンディングを活用して、最新のゲーム攻略やWeb技術情報をリアルタイムで調査します。
              </p>
              <form onSubmit={runWebSearch} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="検索したいテーマを入力"
                  className="flex-1 rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={searchLoading}
                  className="rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap"
                >
                  {searchLoading ? '検索中...' : 'Google検索で調べる'}
                </button>
              </form>
              {searchError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200">
                  {searchError}
                </div>
              )}
              {searchText && (
                <div className="rounded-xl border border-slate-700/80 bg-[#161F30] p-4 space-y-3">
                  <div className="whitespace-pre-wrap text-sm text-slate-200 leading-relaxed">
                    {searchText}
                  </div>
                  {searchSources.length > 0 && (
                    <div className="border-t border-slate-700/60 pt-3 space-y-1.5">
                      <div className="text-xs font-bold text-slate-400">参照元リンク</div>
                      <div className="flex flex-wrap gap-2">
                        {searchSources.map((src, idx) => (
                          <a
                            key={`${src.uri}-${idx}`}
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0F1624] px-2.5 py-1 text-xs text-cyan-300 hover:border-cyan-400"
                          >
                            <span className="max-w-[220px] truncate">{src.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'strategy' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-300">
                現在の戦績（Wave {stats.wave} · Score {stats.score} · Kills {stats.kills}）を踏まえ、高思考モードで詳細な攻略プランを構築します。
              </p>
              <form onSubmit={runDeepStrategy} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={strategyQuestion}
                  onChange={(e) => setStrategyQuestion(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={strategyLoading}
                  className="rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap"
                >
                  {strategyLoading ? '深層思考中...' : '戦略を分析'}
                </button>
              </form>
              {strategyError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200">
                  {strategyError}
                </div>
              )}
              {strategyText && (
                <div className="rounded-xl border border-slate-700/80 bg-[#161F30] p-4 whitespace-pre-wrap text-sm text-slate-200 leading-relaxed">
                  {strategyText}
                </div>
              )}
            </div>
          )}

          {tab === 'research' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-300">
                自律型リサーチエージェントが多段階のWeb調査と検証を実行し、出典付きレポートをまとめます。
              </p>
              <form onSubmit={runDeepResearch} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={researchTopic}
                  onChange={(e) => setResearchTopic(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={researchStatus === 'in_progress'}
                  className="rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap"
                >
                  {researchStatus === 'in_progress' ? '調査実行中...' : 'リサーチ開始'}
                </button>
              </form>
              {researchError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200">
                  {researchError}
                </div>
              )}
              {researchThoughts.length > 0 && (
                <div className="rounded-lg border border-slate-700/70 bg-[#0F1624] p-3 space-y-1">
                  <div className="text-xs font-bold text-cyan-300">調査プロセス</div>
                  {researchThoughts.slice(-3).map((th, i) => (
                    <div key={i} className="text-xs text-slate-400">
                      {th}
                    </div>
                  ))}
                </div>
              )}
              {researchText && (
                <div className="rounded-xl border border-slate-700/80 bg-[#161F30] p-4 whitespace-pre-wrap text-sm text-slate-200 leading-relaxed">
                  {researchText}
                </div>
              )}
            </div>
          )}

          {tab === 'genie' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-300">
                サーバー発行の一時トークンとWebRTCを用いて、リアルタイム操作可能な3Dワールド映像を生成します（最大120秒）。
              </p>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={geniePrompt}
                  onChange={(e) => setGeniePrompt(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
                {genieStatus === 'live' ? (
                  <button
                    type="button"
                    onClick={() => genieStopRef.current?.()}
                    className="rounded-lg bg-rose-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-400 whitespace-nowrap"
                  >
                    生成を終了
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startGenieWorldSession}
                    disabled={genieStatus === 'connecting'}
                    className="rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap"
                  >
                    {genieStatus === 'connecting' ? '接続中...' : 'ワールド生成開始'}
                  </button>
                )}
              </div>
              {genieError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200">
                  {genieError}
                </div>
              )}
              <video
                ref={genieVideoRef}
                autoPlay
                playsInline
                className="w-full aspect-video rounded-lg border border-slate-800 bg-black"
              />
              {genieStatus === 'live' && (
                <div className="flex items-center justify-center gap-2">
                  {(['key_w', 'key_a', 'key_s', 'key_d'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onPointerDown={() => genieSendKeyRef.current?.('key_down', k)}
                      onPointerUp={() => genieSendKeyRef.current?.('key_up', k)}
                      className="rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-100 active:bg-amber-500 active:text-slate-950"
                    >
                      {k.replace('key_', '').toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
