import { PICK_SERP_CAP } from "./constants";
import { MISSING_CREDENTIALS_MESSAGE } from "./messages";
import {
  buildHeat,
  buildRecommendations,
  countHotKeywords,
  parsePickRequest,
  pickBillPreview,
  selectSerpKeywords,
  selectVolumeKeywords,
  stepCounts,
  type ParsedPick,
  type PickFailure,
  type PickStep,
  type PickSuccess,
} from "./pick";
import { executeLookup, executeSerp, type ServiceOptions } from "./service";
import type { DfsLookupResponse, DfsSerpResponse } from "./types";
import { hasCredentials, parseLookupInput } from "./validate";

function fail(status: number, body: PickFailure) {
  return { status, body };
}

function volumeWordAllowed(keyword: string, marketId: string, languageCode: string) {
  return parseLookupInput({ mode: "volume", marketId, languageCode, text: keyword }).ok;
}

function lookupStep(id: "ideas" | "volume", label: string, keyword: string | null, body: DfsLookupResponse): PickStep {
  return { id, label, keyword, charged: body.charged, reused: body.reused, cost: body.cost, ok: true };
}

function serpStep(keyword: string, body: DfsSerpResponse): PickStep {
  return { id: "serp", label: "搜索结果", keyword, charged: body.charged, reused: body.reused, cost: body.cost, ok: true };
}

function chargedCost(steps: PickStep[]) {
  const known = steps.filter((step) => step.charged && step.cost != null).map((step) => step.cost ?? 0);
  if (!known.length) return null;
  return known.reduce((total, cost) => total + cost, 0);
}

function describeRun(input: {
  parsed: ParsedPick;
  ideasRowCount: number | null;
  volume: DfsLookupResponse;
  hotCount: number;
  serpCalled: number;
  recommendationCount: number;
  notes: string[];
  steps: PickStep[];
}) {
  const counts = stepCounts(input.steps);
  const kindLine = input.parsed.kind === "seed"
    ? `泛词先走了 Google Ads 关键词建议，没有把趋势热度当成搜索量。建议返回 ${input.ideasRowCount ?? 0} 条；月均搜索大于 0 的词才和这个泛词一起测搜索量，一次最多 20 个。`
    : "这次是精确词，没有做关键词建议。";
  const volumeLine = input.volume.rows.length === 0
    ? "搜索量没有返回词条。没有推荐款，也没有用起步目录补商品。没返回的搜索量保持未知，不会写成 0。"
    : `搜索量返回 ${input.volume.rows.length} 条。热度按近 3 个月均、否则最近一个月、否则月均。返回的 0 就是 0。缺的月份是未知，不会补 0。`;
  const serpLine = input.hotCount === 0
    ? "没有热度大于 0 的词，所以没有再查搜索结果。"
    : `热度大于 0 的词有 ${input.hotCount} 个，这次查了其中 ${input.serpCalled} 个的搜索结果（上限 ${PICK_SERP_CAP} 个）。没查的词不会被写成没有商品。`;
  const recLine = input.recommendationCount === 0
    ? "没有可展示的商品或搜索列表。推荐不来自起步目录。没有销量数字，销量标为未知。"
    : `列出 ${input.recommendationCount} 条。它们来自搜索热度和当次搜索结果里的可见度，不是已核实的销量。销量标为未知。`;
  const bill = `这次实际计费 ${counts.chargedSteps} 步，复用 ${counts.reusedSteps} 步。开始前最多 ${pickBillPreview(input.parsed.kind).maxSteps} 步。`;
  const cost = chargedCost(input.steps);
  const costLine = counts.chargedSteps === 0
    ? ""
    : cost == null
      ? "有计费步骤，但接口没有标明费用，不要把它当成 0。"
      : `接口标明这些计费步骤合计 $${cost.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}。`;
  return [
    `${input.parsed.languageLabel} / ${input.parsed.locationLabel}。`,
    kindLine,
    volumeLine,
    serpLine,
    recLine,
    bill,
    costLine,
    ...input.notes,
  ].filter(Boolean).join("");
}

export async function executePick(raw: unknown, options: ServiceOptions) {
  const creds = hasCredentials(options.login ?? undefined, options.password ?? undefined);
  if (!creds) {
    return fail(200, {
      ok: false,
      configured: false,
      code: "missing_token",
      message: MISSING_CREDENTIALS_MESSAGE,
      retryAfterSeconds: null,
      stage: "input",
      steps: [],
    });
  }
  const parsed = parsePickRequest(raw);
  if (!parsed.ok) {
    return fail(400, {
      ok: false,
      configured: true,
      code: "invalid",
      message: parsed.message,
      retryAfterSeconds: null,
      stage: "input",
      steps: [],
    });
  }
  const value = parsed.value;
  const steps: PickStep[] = [];
  const lookupBase = {
    marketId: value.marketId,
    languageCode: value.languageCode,
    refresh: value.refresh,
  };

  let ideasRowCount: number | null = null;
  let volumeKeywords = value.keywords;
  if (value.kind === "seed") {
    const seed = value.keywords[0] ?? "";
    const ideas = await executeLookup({ ...lookupBase, mode: "ideas", text: seed }, options);
    if (!ideas.body.ok) {
      steps.push({ id: "ideas", label: "关键词建议", keyword: seed, charged: false, reused: false, cost: null, ok: false });
      return fail(ideas.status, {
        ...ideas.body,
        stage: "ideas",
        steps,
        message: `关键词建议没有完成，所以没有继续查搜索量，也没有推荐款。${ideas.body.message}`,
      });
    }
    ideasRowCount = ideas.body.rows.length;
    steps.push(lookupStep("ideas", "关键词建议", seed, ideas.body));
    volumeKeywords = selectVolumeKeywords(seed, ideas.body.rows, (keyword) => volumeWordAllowed(keyword, value.marketId, value.languageCode));
  }

  const volume = await executeLookup({ ...lookupBase, mode: "volume", text: volumeKeywords.join("\n") }, options);
  if (!volume.body.ok) {
    steps.push({ id: "volume", label: "Google Ads 搜索量", keyword: null, charged: false, reused: false, cost: null, ok: false });
    const prefix = value.kind === "seed"
      ? "搜索量没有完成，所以没有查搜索结果，也没有推荐款。关键词建议如果已经计费，不会因为这一步失败而退回。"
      : "搜索量没有完成，所以没有查搜索结果，也没有推荐款。";
    return fail(volume.status, {
      ...volume.body,
      stage: "volume",
      steps,
      message: `${prefix}${volume.body.message}`,
    });
  }

  steps.push(lookupStep("volume", "Google Ads 搜索量", null, volume.body));
  const serpKeywords = volume.body.rows.length ? selectSerpKeywords(volume.body.rows) : [];
  const hotCount = countHotKeywords(volume.body.rows);
  const serps: DfsSerpResponse[] = [];
  for (const keyword of serpKeywords) {
    const serp = await executeSerp({ ...lookupBase, text: keyword, images: true }, options);
    if (!serp.body.ok) {
      steps.push({ id: "serp", label: "搜索结果", keyword, charged: false, reused: false, cost: null, ok: false });
      continue;
    }
    steps.push(serpStep(keyword, serp.body));
    serps.push(serp.body);
  }

  const built = buildRecommendations(volume.body, serps);
  const failedSerp = steps.filter((step) => step.id === "serp" && !step.ok).map((step) => `「${step.keyword ?? ""}」的搜索结果没有完成，这一词没有推荐款。`);
  const counts = stepCounts(steps);
  const expandedKeywords = value.kind === "seed"
    ? volumeKeywords.filter((keyword) => keyword.toLowerCase() !== (value.keywords[0] ?? "").toLowerCase())
    : [];
  const now = options.now?.() ?? Date.now();
  const payload: PickSuccess = {
    ok: true,
    kind: value.kind,
    marketId: value.marketId,
    locationCode: value.locationCode,
    locationLabel: value.locationLabel,
    languageCode: value.languageCode,
    languageLabel: value.languageLabel,
    keywords: value.keywords,
    seed: value.kind === "seed" ? value.keywords[0] ?? null : null,
    expandedKeywords,
    volumeKeywords,
    ideasRowCount,
    serpKeywords,
    heat: buildHeat(volume.body.rows, serpKeywords),
    recommendations: built.recommendations,
    steps,
    chargedSteps: counts.chargedSteps,
    reusedSteps: counts.reusedSteps,
    maxSteps: pickBillPreview(value.kind).maxSteps,
    serpTier: "advanced",
    volume: volume.body,
    message: describeRun({
      parsed: value,
      ideasRowCount,
      volume: volume.body,
      hotCount,
      serpCalled: serpKeywords.length,
      recommendationCount: built.recommendations.length,
      notes: [...failedSerp, ...built.notes],
      steps,
    }),
    fetchedAt: new Date(now).toISOString(),
    cacheKey: value.cacheKey,
  };
  return { status: 200, body: payload };
}
