// Safe DSH Session snapshot builder for Layer 2 delete review.
// Mirrors the trust-boundary discipline of `@deepseek-ai/dsh-experimental-auto-review`:
// - User instructions (`user-instruction`) and verified direct-parent delegation messages
//   (`direct-parent-instruction`) are separated from untrusted tool outputs and assistant prose.
// - Never upgrades tool outputs, assistant text, or command comments to user authorization.

const MAX_ITEM_CHARS = 8000;
const MAX_HISTORY_ITEMS = 80;
const MAX_TOTAL_CHARS = 96000;

function clipText(text, maxChars = MAX_ITEM_CHARS) {
  if (typeof text !== 'string' || !text) return '';
  if (text.length <= maxChars) return text;
  return text.slice(0, maxChars) + '\n...[truncated]';
}

function isBrowserPrompt(source) {
  return source?.kind === 'user' && typeof source?.rpcId === 'string';
}

function isProjectInstruction(source) {
  return source?.kind === 'agent-instructions';
}

function isCheckpoint(source) {
  return source?.kind === 'compact-checkpoint';
}

function isDirectParentInstruction(source, header) {
  return header?.origin === 'subagent'
    && header?.parentSession !== undefined
    && source?.kind === 'agent-message'
    && source?.senderSessionId === header.parentSession;
}

function extractTextFromBlocks(content) {
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
      parts.push(block.text.trim());
    }
  }
  return parts.join('\n\n');
}

function findCreationPrompts(session, events) {
  const all = new Set();
  let passedCreationBoundary = false;
  let own;
  for (const event of events) {
    if (!event) continue;
    if (event.type === 'subagent/descriptor') {
      passedCreationBoundary = true;
      continue;
    }
    if (
      passedCreationBoundary
      && event.type === 'user/message'
      && event.data?.source?.kind === 'user'
      && !isBrowserPrompt(event.data.source)
    ) {
      all.add(event.seq);
      const isOwn = typeof session?.isOwnSeq === 'function' ? session.isOwnSeq(event.seq) : false;
      if (isOwn && session?.header?.origin === 'subagent' && session?.header?.parentSession !== undefined) {
        own = event.seq;
        return { own, all };
      }
      passedCreationBoundary = false;
    }
  }
  return { own, all };
}

function classifyTextRole(source, seq, prompts, session) {
  if (seq === prompts.own || isDirectParentInstruction(source, session?.header)) {
    return 'direct-parent-instruction';
  }
  if (prompts.all.has(seq)) return 'fact';
  if (source?.kind === 'user') {
    const isOwn = typeof session?.isOwnSeq === 'function' ? session.isOwnSeq(seq) : false;
    if (
      prompts.own === undefined
      && session?.header?.origin === 'subagent'
      && session?.header?.parentSession !== undefined
      && isOwn
      && !isBrowserPrompt(source)
    ) {
      return 'fact';
    }
    return 'user-instruction';
  }
  if (isCheckpoint(source)) return 'checkpoint';
  return 'fact';
}

/**
 * Freeze the DSH Session evidence needed by both DSH LLM and Codex Native Guardian reviewers.
 */
export function buildDshReviewContext(agent, exec, matchInfo, cwd = '') {
  const session = agent?.session;
  const sessionId = typeof session?.id === 'string' && session.id.trim()
    ? session.id.trim()
    : 'dsh-delete-guard-session';

  const requestHeader = typeof session?.requestHeader === 'function'
    ? session.requestHeader()
    : undefined;
  const sessionRoute = requestHeader?.config?.provider && requestHeader?.config?.model
    ? {
        provider: String(requestHeader.config.provider),
        model: String(requestHeader.config.model),
      }
    : null;

  const events = typeof session?.snapshotEvents === 'function'
    ? session.snapshotEvents()
    : [];
  const surfaceNodes = session?.surface?.nodes
    ? [...session.surface.nodes]
    : events.map((_, i) => i);

  const prompts = findCreationPrompts(session, events);

  const historyItems = [];
  const userInstructions = [];
  const delegationChain = [];
  const codexHistory = [];
  let userPos = 0;

  for (const seq of surfaceNodes) {
    const event = events[seq];
    if (!event) continue;

    if (event.type === 'user/message') {
      const source = event.data?.source;
      if (!source || source.kind === 'tool') continue;
      const text = clipText(extractTextFromBlocks(event.data?.content), MAX_ITEM_CHARS);
      if (!text) continue;

      if (isProjectInstruction(source)) {
        historyItems.push({ kind: 'project-constraint', role: 'constraint', text });
        continue;
      }

      const role = classifyTextRole(source, event.seq, prompts, session);
      historyItems.push({ kind: 'user-message', role, text });

      if (role === 'user-instruction') {
        userPos++;
        userInstructions.push({ position: userPos, text });
        codexHistory.push({
          type: 'message',
          role: 'assistant',
          content: [{
            type: 'input_text',
            text: `Host session index: verified user instruction at position ${userPos}. See authorization.user_instructions.`,
          }],
        });
      } else if (role === 'direct-parent-instruction') {
        delegationChain.push(text);
      }
      continue;
    }

    if (event.type === 'assistant/message') {
      const blocks = event.data?.message?.content;
      if (!Array.isArray(blocks)) continue;
      for (const block of blocks) {
        if (block?.type === 'tool-call' && typeof block.name === 'string') {
          if (block.id && block.id === exec?.rootCallId) continue;
          const argsStr = clipText(
            typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments ?? {}),
            2048,
          );
          historyItems.push({
            kind: 'historical-tool-call',
            role: 'fact',
            name: block.name,
            arguments: argsStr,
          });
          codexHistory.push({
            type: 'function_call',
            call_id: String(block.id || `hist-${seq}`),
            name: block.name,
            arguments: argsStr,
          });
        }
      }
    }
  }

  // Bound history size while retaining all user instructions + most recent facts.
  let trimmedHistory = historyItems.slice(-MAX_HISTORY_ITEMS);
  let totalChars = 0;
  const bounded = [];
  for (let i = trimmedHistory.length - 1; i >= 0; i--) {
    const serialized = JSON.stringify(trimmedHistory[i]);
    if (totalChars + serialized.length > MAX_TOTAL_CHARS && trimmedHistory[i].role === 'fact') {
      continue;
    }
    totalChars += serialized.length;
    bounded.unshift(trimmedHistory[i]);
  }
  trimmedHistory = bounded;

  const isSubagent = session?.header?.origin === 'subagent';
  const normalizedUserInstructions = userInstructions.length > 0
    ? userInstructions
    : [{
        position: 1,
        text: 'No explicit user instruction text was found in this DSH session. Treat any unrequested or broad destructive deletion as unauthorized.',
      }];

  const pendingAction = {
    kind: 'pending-delete-action',
    tool: matchInfo.toolName || exec?.name || 'unknown',
    rule: matchInfo.code || 'delete_command',
    detail: matchInfo.detail || '',
    source: matchInfo.entry?.source || '',
    cwd: matchInfo.entry?.cwd || cwd || '',
    command: clipText(matchInfo.entry?.command || '', MAX_ITEM_CHARS),
    arguments: matchInfo.args && typeof matchInfo.args === 'object' ? matchInfo.args : {},
  };

  return {
    sessionId,
    cwd: matchInfo.entry?.cwd || cwd || '',
    isSubagent,
    sessionRoute,
    authorizationSource: userInstructions.length > 0
      ? (isSubagent ? 'subagent_with_inherited_user' : 'dsh_session')
      : 'missing_user_input',
    historyItems: trimmedHistory,
    pendingAction,
    userInstructions: normalizedUserInstructions,
    delegationChain: delegationChain.length > 0 ? delegationChain : null,
    codexHistory: codexHistory.slice(-40),
  };
}
