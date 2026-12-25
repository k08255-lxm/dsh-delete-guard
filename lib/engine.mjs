import { appendAuditEvent } from './audit.mjs';
import { readConfig } from './config.mjs';
import { buildDshReviewContext } from './context.mjs';
import { inspectDshExecution } from './detector.mjs';
import { reviewWithDshLlm } from './reviewer-dsh.mjs';

export const UNATTENDED_DIRECTIVE =
  '无人值守模式已开启（Unattended Mode）：当前无人工审批，已自动拒绝该删除操作且未执行。请勿重试此操作，也勿通过其他命令或间接方式绕过；请跳过受阻步骤并继续推进不依赖它的任务，若后续工作全部依赖此操作，请暂停并向用户清晰汇报待确认的具体命令。';

export function mapAssessmentToDecision(assessment, config, { sessionNeverAsk = false } = {}) {
  const outcome = assessment?.outcome;
  if (outcome !== 'allow' && outcome !== 'deny') {
    throw new Error(`审查模型返回无效结果: ${String(outcome)}`);
  }
  const riskLevel = assessment.risk_level || (outcome === 'allow' ? 'low' : 'high');
  const userAuthorization = assessment.user_authorization || 'unknown';
  const rationale = (assessment.rationale && String(assessment.rationale).trim())
    || (outcome === 'allow'
      ? '审查模型判定该删除操作在任务授权范围内。'
      : '审查模型判定该删除操作风险过高或缺少明确授权。');

  if (outcome === 'allow') {
    return {
      decision: 'allow',
      kind: 'model_allowed',
      riskLevel,
      userAuthorization,
      rationale,
      reason: `Delete Guard 审查通过（风险 ${riskLevel}，授权 ${userAuthorization}）：${rationale}`,
    };
  }

  if (config.unattendedMode || sessionNeverAsk) {
    return {
      decision: 'deny',
      kind: 'model_denied_unattended',
      riskLevel,
      userAuthorization,
      rationale,
      reason: `${UNATTENDED_DIRECTIVE} 审查模型拒绝原因（风险 ${riskLevel}，授权 ${userAuthorization}）：${rationale}`,
    };
  }

  return {
    decision: 'ask',
    kind: 'model_denied_ask',
    riskLevel,
    userAuthorization,
    rationale,
    reason: `Delete Guard reviewer denied this delete operation (risk=${riskLevel}, auth=${userAuthorization}): ${rationale}`,
    displayReason: {
      zh: `Delete Guard 审查模型拦截了该删除操作（风险 ${riskLevel}，授权 ${userAuthorization}），需你人工确认后才会执行。理由：${rationale}`,
      en: `Delete Guard flagged this delete operation (risk ${riskLevel}, authorization ${userAuthorization}). Confirm before executing. Rationale: ${rationale}`,
    },
  };
}

export function mapReviewErrorToDecision(errorMessage, config, { sessionNeverAsk = false } = {}) {
  const msg = String(errorMessage || '审查服务暂不可用').slice(0, 320);
  if (config.unattendedMode || sessionNeverAsk) {
    return {
      decision: 'deny',
      kind: 'review_error_unattended',
      reason: `${UNATTENDED_DIRECTIVE} 删除审查模型未能完成审核（${msg}），无人值守模式下已自动拒绝。`,
    };
  }
  return {
    decision: 'ask',
    kind: 'review_error_ask',
    reason: `Delete Guard review could not complete (${msg}); requiring human confirmation before deletion.`,
    displayReason: {
      zh: `Delete Guard 删除审查未能完成（${msg}），为防止误删已转人工确认。`,
      en: `Delete Guard review could not complete (${msg}). Confirm manually before executing this deletion.`,
    },
  };
}

/**
 * Evaluate one DSH `tools/pre-execute` invocation.
 *
 * Returns a DSH `PreToolDecision`:
 * - Non-delete calls -> `return next()` with zero overhead and zero permission override.
 * - Layer 1 hard fuse -> `{ kind: 'deny', ... }` immediately.
 * - Layer 2 delete -> routes to DSH LLM provider or Codex Native Guardian:
 *   - Allow -> `return next()` (preserves native DSH rules & downstream hooks).
 *   - Deny + unattended / session policy `never` -> `{ kind: 'deny', ... }`.
 *   - Deny + attended -> calls `next()`; if downstream denies/cancels/asks, keeps downstream; otherwise returns `{ kind: 'ask', ... }`.
 */
export async function evaluateDshPreExecute({
  exec,
  next,
  llm = null,
  codexClient = null,
  cwd = '',
  sessionNeverAsk = false,
  env = process.env,
  configOverride = null,
  signal = null,
  reviewDshFn = reviewWithDshLlm,
}) {
  const config = configOverride || readConfig(env);
  const inspected = inspectDshExecution(exec, config, cwd);

  if (inspected.action === 'pass') {
    return next();
  }

  const sessionId = typeof exec?.agent?.session?.id === 'string' ? exec.agent.session.id : null;

  if (inspected.action === 'fuse_deny') {
    appendAuditEvent({
      kind: 'fuse_denied',
      decision: 'deny',
      rule: inspected.code,
      tool: inspected.toolName,
      command: inspected.entry.command,
      reason: inspected.reason,
      backend: 'local-fuse',
      unattendedMode: config.unattendedMode,
      sessionId,
    }, env);
    return {
      kind: 'deny',
      reason: `Delete Guard 硬熔断拦截（${inspected.code}）：${inspected.reason}`,
      info: {
        name: 'DeleteGuardFuseError',
        code: 'DELETE_GUARD_FUSE_DENIED',
        rule: inspected.code,
        reason: inspected.reason,
      },
    };
  }

  // Layer 2: Delete command or apply_patch Delete File -> model review
  const effectiveSignal = signal || exec?.signal;
  const reviewCtx = buildDshReviewContext(exec?.agent, exec, inspected, cwd);

  let outcome;
  if (config.reviewerBackend === 'codex') {
    if (!codexClient) {
      outcome = {
        ok: false,
        error: 'Codex 审查客户端未初始化',
        backend: 'codex',
        provider: 'codex',
        model: config.codexModel,
        effort: config.codexEffort,
        elapsedMs: 0,
      };
    } else {
      outcome = await codexClient.review(reviewCtx, inspected, config, effectiveSignal);
    }
  } else {
    outcome = await reviewDshFn({ llm, reviewCtx, config, signal: effectiveSignal });
    if (!outcome.ok && config.fallbackToCodex && codexClient) {
      const fallback = await codexClient.review(reviewCtx, inspected, config, effectiveSignal);
      if (fallback.ok) {
        outcome = fallback;
      } else {
        outcome = {
          ...outcome,
          error: `${outcome.error}；Codex 回退也失败：${fallback.error}`,
        };
      }
    }
  }

  if (effectiveSignal?.aborted) {
    return { kind: 'cancel' };
  }

  let mapped;
  try {
    mapped = outcome.ok
      ? mapAssessmentToDecision(outcome.assessment, config, { sessionNeverAsk })
      : mapReviewErrorToDecision(outcome.error, config, { sessionNeverAsk });
  } catch (err) {
    mapped = mapReviewErrorToDecision(err?.message || String(err), config, { sessionNeverAsk });
  }

  appendAuditEvent({
    kind: mapped.kind,
    decision: mapped.decision,
    rule: inspected.code,
    tool: inspected.toolName,
    command: inspected.entry.command,
    reason: mapped.rationale || mapped.reason,
    riskLevel: mapped.riskLevel || null,
    userAuthorization: mapped.userAuthorization || null,
    backend: outcome.backend || config.reviewerBackend,
    provider: outcome.provider || null,
    model: outcome.model || null,
    effort: outcome.effort || null,
    elapsedMs: outcome.elapsedMs ?? null,
    unattendedMode: config.unattendedMode,
    sessionId,
    usage: outcome.usage || null,
  }, env);

  if (mapped.decision === 'allow') {
    return next();
  }

  if (mapped.decision === 'deny') {
    return {
      kind: 'deny',
      reason: mapped.reason,
      info: {
        name: mapped.kind.startsWith('review_error') ? 'DeleteGuardReviewFailedError' : 'DeleteGuardDeniedError',
        code: mapped.kind.startsWith('review_error') ? 'DELETE_GUARD_REVIEW_FAILED' : 'DELETE_GUARD_DENIED',
        reason: mapped.rationale || mapped.reason,
      },
    };
  }

  // Attended denial/error -> let downstream hooks run first so we never weaken a downstream hard deny.
  const downstream = await next();
  if (effectiveSignal?.aborted) {
    return { kind: 'cancel' };
  }
  if (downstream && downstream.kind !== 'allow') {
    return downstream;
  }
  return {
    kind: 'ask',
    reason: mapped.reason,
    displayReason: mapped.displayReason,
  };
}
