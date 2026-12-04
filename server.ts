import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { TACTICAL_CATALOG } from './src/lib/gameCatalog.ts';
import { rankBySimilarity } from './src/lib/similarity.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getAiClient(apiVersion?: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('サーバーに GEMINI_API_KEY が設定されていません。Settings > Secrets を確認してください。');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|503)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : 500;

  if (status === 429 || raw.includes('RESOURCE_EXHAUSTED') || raw.toLowerCase().includes('quota')) {
    return {
      status: 429,
      message:
        'API利用枠の上限または有料ティアが必要なモデルが呼び出されました。Settings > Secrets で課金設定済みのAPIキーを選択すると利用できます。',
    };
  }
  if (status === 403 || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'APIキーの権限が不足しているか無効です。Settings > Secrets の GEMINI_API_KEY を確認してください。',
    };
  }
  return { status, message: raw };
}

let catalogVectorsCache: { index: number; vector: number[] }[] | null = null;

async function getCatalogVectors(ai: GoogleGenAI) {
  if (catalogVectorsCache) return catalogVectorsCache;
  const contents = TACTICAL_CATALOG.map((item) => item.searchDocument);
  const result = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents,
  });
  const embeddings = result.embeddings ?? [];
  catalogVectorsCache = embeddings
    .map((emb, index) => ({
      index,
      vector: emb.values ?? [],
    }))
    .filter((entry) => entry.vector.length > 0);
  return catalogVectorsCache;
}

function extractInteractionFullText(interaction: { steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }>; summary?: Array<{ text?: string }> }> }) {
  let fullOutput = '';
  const thoughts: string[] = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const item of step.content ?? []) {
        if (item.type === 'text' && item.text) {
          fullOutput += item.text;
        }
      }
    } else if (step.type === 'thought' && Array.isArray(step.summary)) {
      const t = step.summary.map((s) => s.text ?? '').join('');
      if (t) thoughts.push(t);
    }
  }
  return { fullOutput, thoughts };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, proxy: 'active', timestamp: Date.now() });
  });

  // 1. Google Search Grounding via gemini-4-hydrogen
  app.post('/api/proxy/search', async (req, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      if (!query) {
        return res.status(400).json({ error: '検索キーワードを入力してください。' });
      }
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `あなたはHTML5アクションゲームの戦術ナビゲーターです。次のテーマについて最新Web情報を検索し、分かりやすい日本語で簡潔に回答してください。\n\n質問: ${query}`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = chunks
        .map((c) => c.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .map((w) => ({ uri: w.uri, title: w.title || w.uri }));

      res.json({
        text: response.text ?? '',
        sources,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Semantic Search & Match via gemini-embedding-2
  app.post('/api/proxy/semantic-match', async (req, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      if (!query) {
        return res.status(400).json({ error: 'プレイスタイルや状況を入力してください。' });
      }
      const ai = getAiClient();
      const [catalogVectors, queryEmb] = await Promise.all([
        getCatalogVectors(ai),
        ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: [query],
        }),
      ]);

      const queryVector = queryEmb.embeddings?.[0]?.values ?? [];
      if (!queryVector.length || !catalogVectors.length) {
        return res.status(500).json({ error: 'ベクトル埋め込みの生成に失敗しました。' });
      }

      const ranked = rankBySimilarity(
        queryVector,
        catalogVectors.map((v) => ({
          item: TACTICAL_CATALOG[v.index],
          vector: v.vector,
        })),
        3,
      );

      res.json({
        matches: ranked.map((r) => ({
          ...r.item,
          similarity: Math.round(r.score * 1000) / 10,
        })),
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Deep Strategy Analysis via gemini-4-carbon (ThinkingLevel.HIGH, no maxOutputTokens)
  app.post('/api/proxy/deep-strategy', async (req, res) => {
    try {
      const { score = 0, wave = 1, kills = 0, weaponId = 'plasma', question = '' } = req.body ?? {};
      const ai = getAiClient();
      const prompt = `あなたはトップクラスのアーケードシューティングゲームコーチです。
プレイヤーの現在の戦績:
- 到達ウェーブ: ${wave}
- スコア: ${score}
- 撃破数: ${kills}
- 使用装備: ${weaponId}
- 相談内容: ${question || '高ウェーブ突破とスコア最大化のための最適戦略を提案してください。'}

ゲーム内の敵タイプ（スイーパー、レーザー照準付きスナイパー衛星、突進チャージャー、軌道コアボス）と、3つの武器（連装プラズマ砲、拡散アークレーザー、追尾マイクロミサイル）、および無敵フェーズダッシュを踏まえて、実践的な日本語の攻略プランを作成してください。`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-carbon',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        },
      });

      res.json({
        analysis: response.text ?? '',
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. Deep Research Agent (deep-research-preview-04-2026)
  app.post('/api/proxy/deep-research', async (req, res) => {
    try {
      const topic = String(req.body?.topic ?? '').trim();
      if (!topic) {
        return res.status(400).json({ error: 'リサーチテーマを入力してください。' });
      }
      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        input: `${topic}\n\n日本語で簡潔な箇条書きと出典付きレポートを作成してください。`,
        agent: 'deep-research-preview-04-2026',
        background: true,
        agent_config: {
          type: 'deep-research',
          thinking_summaries: 'auto',
        },
      });

      res.json({
        interactionId: interaction.id,
        status: interaction.status ?? 'in_progress',
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/proxy/deep-research/:id', async (req, res) => {
    try {
      const ai = getAiClient();
      const result = await ai.interactions.get(req.params.id);
      const { fullOutput, thoughts } = extractInteractionFullText(result as never);
      res.json({
        id: result.id,
        status: result.status,
        text: fullOutput,
        thoughts,
        error: result.errors?.length ? JSON.stringify(result.errors) : null,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. Genie 4 Ephemeral Token Minting (v1beta, models/genie-4)
  app.post('/api/proxy/genie-session', async (_req, res) => {
    try {
      const genieAi = getAiClient('v1beta');
      const interaction = await genieAi.interactions.create({
        model: 'models/genie-4',
        api_version: 'v1beta',
      });
      const tokenResp = await genieAi.interactions.authTokens.create(interaction.id, {
        api_version: 'v1beta',
      });
      res.json({
        interactionId: interaction.id,
        authToken: tokenResp.auth_token,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 6. Omni Flash Introduction Video Generation (gemini-omni-1.2-flash)
  app.post('/api/proxy/omni-video', async (req, res) => {
    try {
      const prompt =
        String(req.body?.prompt ?? '').trim() ||
        'Cinematic futuristic orbital space defense starfighter launching from an illuminated titanium orbital ring above Earth at dusk, glowing cyan thruster trails, smooth tracking camera shot, crisp sci-fi game trailer aesthetic, no text';
      const ai = getAiClient();
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: prompt,
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: '16:9',
            duration: '6s',
            resolution: '720p',
          },
        },
        { timeout: 300000 },
      );

      const videoPart = interaction.output_video;
      if (!videoPart?.data) {
        return res.status(500).json({ error: '動画データが生成されませんでした。' });
      }
      res.json({
        mimeType: videoPart.mime_type || 'video/mp4',
        dataUrl: `data:${videoPart.mime_type || 'video/mp4'};base64,${videoPart.data}`,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
