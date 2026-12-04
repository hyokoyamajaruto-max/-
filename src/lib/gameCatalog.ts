export type WeaponId = 'plasma' | 'scatter' | 'homing';

export interface TacticalCatalogEntry {
  id: string;
  weaponId: WeaponId;
  title: string;
  category: string;
  summary: string;
  searchDocument: string;
  fireRateLabel: string;
  rangeLabel: string;
}

export const TACTICAL_CATALOG: TacticalCatalogEntry[] = [
  {
    id: 'mod-plasma',
    weaponId: 'plasma',
    title: '連装プラズマ砲（Aether Pulse）',
    category: 'バランス型 / 高速連射',
    summary:
      '高精度・高弾速のツインプラズマ弾を連続発射。中距離戦やスナイパー衛星の狙撃阻止、ボスへの安定ダメージに最適。',
    searchDocument:
      '連装プラズマ砲 バランス型 高速連射 正確 狙い撃ち 中距離 初心者向け 安定火力 ボス戦 スナイパー対策 PC マウス照準',
    fireRateLabel: '高速 8.5発/秒',
    rangeLabel: '長射程',
  },
  {
    id: 'mod-scatter',
    weaponId: 'scatter',
    title: '拡散アークレーザー（Nova Spread）',
    category: '近接制圧 / 範囲掃討',
    summary:
      '5方向に扇状エネルギー弾を同時発射。大量のスイーパー群を一気に薙ぎ払い、タッチ操作での近接回避戦にも強力。',
    searchDocument:
      '拡散アークレーザー 5方向 ショットガン 範囲攻撃 雑魚処理 大群 スイーパー対策 近距離 爽快 タッチ操作 囲まれた時',
    fireRateLabel: '中速 3.2発/秒 × 5',
    rangeLabel: '近〜中射程',
  },
  {
    id: 'mod-homing',
    weaponId: 'homing',
    title: '追尾マイクロミサイル（Seeker Swarm）',
    category: '自動追尾 / 回避特化',
    summary:
      '発射後に敵機を自動ロックオンして旋回追尾する誘導弾。回避やダッシュ移動に集中したい時やタッチパネル操作に最適。',
    searchDocument:
      '追尾ミサイル オートエイム 自動ロックオン ホーミング 誘導弾 回避重視 動き回りながら攻撃 タッチパネル 忙しい時 チャージャー対策',
    fireRateLabel: '自動誘導 4.5発/秒',
    rangeLabel: '全周囲ロック',
  },
  {
    id: 'tactic-dash',
    weaponId: 'scatter',
    title: 'フェーズダッシュ強襲戦術',
    category: '機動戦術 / 無敵回避',
    summary:
      '無敵時間付きダッシュでスナイパーの照準線やチャージャーの突進をすり抜け、至近距離から拡散レーザーを叩き込むハイリスク・ハイリターン戦法。',
    searchDocument:
      'フェーズダッシュ 無敵回避 すり抜け 近接強襲 スピード重視 敵の弾幕回避 チャージャー迎撃 上級者テクニック',
    fireRateLabel: '推奨: 拡散レーザー',
    rangeLabel: 'ゼロ距離〜近距離',
  },
  {
    id: 'tactic-kite',
    weaponId: 'homing',
    title: '外周引き撃ち防衛戦術',
    category: '生存戦術 / 持久戦',
    summary:
      'アリーナ外周を大きく周回しながら追尾ミサイルで削る安全第一の防衛スタイル。Wave 5以降の高密度ウェーブやボス戦で威力を発揮。',
    searchDocument:
      '引き撃ち 安全 生存重視 長期戦 ハイスコア ノーダメージ ボス戦安定 外周キープ 初心者 タッチ操作推奨',
    fireRateLabel: '推奨: 追尾ミサイル',
    rangeLabel: '遠距離セーフティ',
  },
];
