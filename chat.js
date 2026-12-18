(() => {
  const STORAGE_KEY = 'exploration-coach-v1';
  const fields = ['problem', 'analysis', 'initialSolution'];
  const storedFields = [...fields, 'statistics', 'figures', 'sdgs', 'source'];
  const explorationForm = document.querySelector('#exploration-form');
  const comparison = document.querySelector('#comparison');
  const initialText = document.querySelector('#initial-solution-text');
  const revisionForm = document.querySelector('#revision-form');
  const revision = document.querySelector('#current-solution');
  const recordStatus = document.querySelector('#record-status');
  const exportButton = document.querySelector('#export-record');
  const exportTextButton = document.querySelector('#export-text');
  const decision = document.querySelector('#decision');
  const decisionReason = document.querySelector('#decision-reason');
  const reflection = document.querySelector('#reflection');
  const importInput = document.querySelector('#import-record');
  const resetButton = document.querySelector('#reset-record');
  const form = document.querySelector('#chat-form');
  const input = document.querySelector('#chat-message');
  const messages = document.querySelector('#chat-messages');
  const status = document.querySelector('#chat-status');
  const legacyDrafts = document.querySelector('#legacy-drafts');
  const legacyDraftsList = document.querySelector('#legacy-drafts-list');
  const button = form.querySelector('button');
  const hintPanel = document.querySelector('#hint-panel');
  const hintDescription = document.querySelector('#hint-description');
  const hintForm = document.querySelector('#hint-form');
  const hintThought = document.querySelector('#hint-thought');
  const hintButton = document.querySelector('#hint-button');
  const hintHelp = document.querySelector('#hint-help');
  const reportDialog = document.querySelector('#report-dialog');
  const reportText = document.querySelector('#report-text');
  const reportStatus = document.querySelector('#report-status');
  const privacy = window.ExplorationPrivacy;
  const REQUEST_TIMEOUT_MS = 35000;
  const privacyMessage = '전화번호, 이메일 또는 주민등록번호로 보이는 내용이 있어요. 지운 뒤 다시 시도해 주세요. 실명과 학교명도 입력하지 마세요.';
  const privacyDraftMessage = `${privacyMessage} 해당 입력란은 임시 저장하지 않았어요.`;
  function emptyState() {
    return { version: 1, draft: {}, exploration: null, history: [], rounds: [], archive: [],
      lessonHistories: { 2: [], 3: [], 4: [] },
      work: { revision: null, chat: '', hint: '', chats: { 2: '', 3: '', 4: '' } },
      reflection: { decision: '', reason: '', learned: '' } };
  }
  let state = emptyState();
  let loading = false;
  let selectedRound = -1;
  let selectedTopic = -1;
  const MAX_ARCHIVE = 20;
  const CHANGE_OPTIONS = ['대상', '방법', '범위', '시기', '역할', '기타'];
  const reasonInput = document.querySelector('#change-reason');
  const learningInput = document.querySelector('#new-learning');

  function showRecordStatus(text, error = false) {
    recordStatus.textContent = text;
    recordStatus.classList.toggle('error', error);
  }

  function saveState(next) {
    if (privacy.containsIn(next)) {
      showRecordStatus(privacyMessage, true);
      return false;
    }
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      state = next;
      return true;
    } catch {
      showRecordStatus('이 탭에 기록을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.', true);
      return false;
    }
  }

  function isText(value, required = false, max = 2000) {
    return typeof value === 'string' && value.length <= max && (!required || value.trim().length > 0);
  }

  function conversationMessage(item) {
    return { role: item.role, content: item.content,
      ...(item.role === 'assistant' && item.perspective ? { perspective: item.perspective } : {}),
      ...(item.role === 'assistant' && item.hints?.length
        ? { hints: item.hints.map(({ thought, reply }) => ({ thought, reply })) } : {}) };
          }

  function readRounds(value, exploration) {
    if (!exploration) return [];
    let rounds = [];
    if (value !== undefined) {
      if (!Array.isArray(value) || !value.length || value.length > 50) throw new Error('invalid');
      rounds = value.map((item) => {
        if (!item || !isText(item.solution, true) || !Number.isFinite(item.savedAt)) throw new Error('invalid');
        const changes = item.changes ?? [];
        if (!Array.isArray(changes) || changes.length > CHANGE_OPTIONS.length ||
            !changes.every((c) => CHANGE_OPTIONS.includes(c)) || !isText(item.reason ?? '', false, 1000) ||
            !isText(item.learned ?? '', false, 1000)) throw new Error('invalid');
        return { solution: item.solution, savedAt: item.savedAt, changes, reason: item.reason ?? '', learned: item.learned ?? '' };
      });
    } else {
      rounds = [{ solution: exploration.initialSolution, savedAt: Date.now() }];
      if (exploration.currentSolution !== exploration.initialSolution) {
        rounds.push({ solution: exploration.currentSolution, savedAt: Date.now() });
      }
    }
    return rounds;
  }

  function readExploration(value) {
    if (!value || typeof value !== 'object') throw new Error('invalid');
    const exploration = {};
    for (const field of [...storedFields, 'currentSolution']) {
      const text = value[field] ?? (['sdgs', 'source', 'statistics', 'figures'].includes(field) ? '' : undefined);
      if (!isText(text, field === 'initialSolution' || field === 'currentSolution')) throw new Error('invalid');
      exploration[field] = text;
    }
    return exploration;
  }

  function readArchive(value) {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > MAX_ARCHIVE) throw new Error('invalid');
    return value.map((item) => {
      const exploration = readExploration(item && item.exploration);
      const rounds = readRounds(item.rounds, exploration);
      if (rounds[rounds.length - 1].solution !== exploration.currentSolution) throw new Error('invalid');
      return { exploration, rounds };
    });
  }

  function readState(value, requireExploration = false) {
    if (!value || value.version !== 1 || !value.draft || typeof value.draft !== 'object' ||
        !Array.isArray(value.history) || value.history.length % 2 !== 0) throw new Error('invalid');
    const draft = {};
    for (const field of storedFields) {
      const text = value.draft[field] ?? '';
      if (!isText(text)) throw new Error('invalid');
      draft[field] = text;
    }
    let exploration = null;
    if (value.exploration !== null) exploration = readExploration(value.exploration);
    function parseHistory(items) {
      if (!Array.isArray(items) || items.length % 2 !== 0) throw new Error('invalid');
      return items.map((item, index) => {
        const role = index % 2 === 0 ? 'user' : 'assistant';
        if (!item || item.role !== role || !isText(item.content, true, role === 'user' ? 2000 : 8000)) throw new Error('invalid');
        if (role === 'user') return { role, content: item.content };
        if (item.perspective !== undefined && !isText(item.perspective, true, 100)) throw new Error('invalid');
        if (item.hints !== undefined && (!Array.isArray(item.hints) || item.hints.length > 3)) throw new Error('invalid');
        const hints = (item.hints || []).map((hint, hintIndex) => {
          if (!hint || hint.level !== hintIndex + 1 || !isText(hint.thought, true) ||
              !isText(hint.reply, true, 8000)) throw new Error('invalid');
          return { level: hint.level, thought: hint.thought, reply: hint.reply };
        });
        return { role, content: item.content, ...(item.perspective ? { perspective: item.perspective } : {}), hints };
      });
    }
    const history = parseHistory(value.history);
    const lessonHistories = {};
    for (const lesson of [2, 3, 4]) {
      lessonHistories[lesson] = parseHistory(value.lessonHistories?.[lesson] ?? []);
      if (lessonHistories[lesson].some((item) => item.hints?.length)) throw new Error('invalid');
    }
    const lesson = value.lesson ?? (exploration ? 5 : 1);
    if (!Number.isInteger(lesson) || lesson < 1 || lesson > 6) throw new Error('invalid');
    const work = {};
    for (const key of ['revision', 'chat', 'hint']) {
      const text = value.work?.[key] ?? (key === 'revision' ? null : '');
      if (text !== null && !isText(text)) throw new Error('invalid');
      work[key] = text;
    }
    work.chats = {};
    for (const lesson of [2, 3, 4]) {
      const text = value.work?.chats?.[lesson] ?? '';
      if (!isText(text)) throw new Error('invalid');
      work.chats[lesson] = text;
    }
    if (!work.chat && work.chats[lesson]) {
      work.chat = work.chats[lesson];
      work.chats[lesson] = '';
    }
    const reflection = {};
    for (const key of ['decision', 'reason', 'learned']) {
      const text = value.reflection?.[key] ?? '';
      if (!isText(text)) throw new Error('invalid');
      reflection[key] = text;
    }
    if (!['', 'changed', 'maintained'].includes(reflection.decision)) throw new Error('invalid');
    const rounds = readRounds(value.rounds, exploration);
    if (exploration && rounds[rounds.length - 1].solution !== exploration.currentSolution) throw new Error('invalid');
    const restored = { version: 1, draft, exploration,
      history: [...lessonHistories[2], ...lessonHistories[3], ...lessonHistories[4], ...history],
      lessonHistories: { 2: [], 3: [], 4: [] }, work, reflection, rounds, archive: readArchive(value.archive) };
    if (requireExploration && !exploration && !storedFields.some((field) => draft[field].trim()) &&
        !restored.history.length) throw new Error('invalid');
    if (privacy.containsIn(restored)) throw new Error('privacy');
    return restored;
  }

  function initialRounds(exploration) {
    const now = Date.now();
    const rounds = [{ solution: exploration.initialSolution, savedAt: now }];
    if (exploration.currentSolution !== exploration.initialSolution) {
      rounds.push({ solution: exploration.currentSolution, savedAt: now });
    }
    return rounds;
  }

  function explorationContext() {
    return state.exploration || { ...state.draft,
      currentSolution: state.work.revision ?? state.draft.initialSolution ?? '' };
  }

  function chatReady() {
    return fields.some((field) => state.draft[field]?.trim());
  }

  function hasSavedContent() {
    return Boolean(state.exploration || state.history.length ||
      Object.values(state.lessonHistories).some((history) => history.length) ||
      storedFields.some((field) => state.draft[field]?.trim()));
  }

  function reportButton(text) {
    const report = document.createElement('button');
    report.type = 'button';
    report.className = 'report-button';
    report.textContent = '답변 신고 · 선생님 도움';
    report.addEventListener('click', () => {
      reportText.value = `선생님, AI 탐구 코치의 아래 답변을 확인해 주세요.\n\n${text}\n\n도움이 필요한 이유: `;
      reportStatus.textContent = '';
      reportDialog.showModal();
    });
    return report;
  }

  function addMessage(role, text, reportable = false, perspective = '', hints = []) {
    const row = document.createElement('div');
    row.className = `chat-message ${role}`;
    if (role === 'assistant') {
      const avatar = document.createElement('div');
      avatar.className = 'chat-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent = '✳';
      row.append(avatar);
    }
    const content = document.createElement('div');
    const name = document.createElement('p');
    name.className = 'chat-name';
    name.textContent = role === 'user' ? '나' : '탐구 코치';
    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    bubble.textContent = text;
    content.append(name);
    if (role === 'assistant' && reportable && perspective && perspective !== '탐구 코치') {
      const label = document.createElement('p');
      label.className = 'perspective-label';
      label.textContent = `가상의 관점: ${perspective}`;
      content.append(label);
    }
    content.append(bubble);
    if (role === 'assistant' && reportable) {
      content.append(reportButton(text));
      for (const hint of hints) {
        const entry = document.createElement('div');
        entry.className = 'hint-entry';
        const title = document.createElement('strong');
        title.textContent = `${hint.level}단계 힌트`;
        const thought = document.createElement('p');
        thought.textContent = `내 생각: ${hint.thought}`;
        const answer = document.createElement('p');
        answer.textContent = hint.reply;
        entry.append(title, thought, answer, reportButton(hint.reply));
        content.append(entry);
      }
    }
    row.append(content);
    messages.append(row);
    messages.scrollTop = messages.scrollHeight;
    return row;
  }

  function renderJournal() {
    const journal = document.querySelector('#journal');
    const tabs = document.querySelector('#round-tabs');
    const topics = [...state.archive, ...(state.exploration ? [{ exploration: state.exploration, rounds: state.rounds }] : [])];
    journal.hidden = !topics.length;
    document.querySelector('#journal-empty').hidden = Boolean(topics.length);
    const topicList = document.querySelector('#topic-list');
    topicList.replaceChildren();
    tabs.replaceChildren();
    if (!topics.length) return;
    if (selectedTopic < 0 || selectedTopic >= topics.length) selectedTopic = topics.length - 1;
    topics.forEach((topic, index) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'topic-chip';
      chip.setAttribute('aria-pressed', String(index === selectedTopic));
      chip.textContent = topic.exploration.problem;
      chip.addEventListener('click', () => {
        selectedTopic = index;
        selectedRound = -1;
        renderJournal();
      });
      topicList.append(chip);
    });
    const rounds = topics[selectedTopic].rounds;
    if (selectedRound < 0 || selectedRound >= rounds.length) selectedRound = rounds.length - 1;
    rounds.forEach((round, index) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'round-tab';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(index === selectedRound));
      const number = document.createElement('span');
      number.className = 'round-number';
      number.textContent = `${index + 1}회차`;
      const preview = document.createElement('span');
      preview.className = 'round-preview';
      preview.textContent = round.solution;
      const date = document.createElement('span');
      date.className = 'round-date';
      date.textContent = new Date(round.savedAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
      tab.append(number, preview, date);
      tab.addEventListener('click', () => {
        selectedRound = index;
        renderJournal();
      });
      tabs.append(tab);
    });
    const round = rounds[selectedRound];
    document.querySelector('#round-title').textContent =
      `${selectedRound + 1}회차 해결방안 · ${new Date(round.savedAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })}`;
    document.querySelector('#round-text').textContent = round.solution;
    const details = document.querySelector('#round-details');
    details.replaceChildren();
    const entries = [
      ['바뀐 부분', (round.changes || []).join(', ')],
      ['바뀐 이유', round.reason],
      ['새롭게 알게 된 사실', round.learned],
    ];
    for (const [label, value] of entries) {
      if (!value) continue;
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value;
      details.append(dt, dd);
    }
  }

  function render() {
    const started = Boolean(state.exploration);
    const ready = chatReady();
    const hasRecord = hasSavedContent();
    const currentSolution = state.exploration?.initialSolution || '';
    for (const field of fields) {
      const element = explorationForm.elements[field];
      element.value = state.draft[field] || '';
      element.readOnly = loading || (started && field === 'initialSolution');
    }
    comparison.hidden = !started;
    exportButton.disabled = !hasRecord || loading;
    exportTextButton.disabled = !hasRecord || loading;
    resetButton.disabled = loading;
    importInput.disabled = loading;
    revision.disabled = loading || !started;
    revisionForm.querySelector('button').disabled = loading || !started;
    for (const element of [decision, decisionReason, reflection]) element.disabled = loading;
    input.disabled = !ready || loading;
    button.disabled = !ready || loading;
    const history = state.history;
    const savedDrafts = Object.values(state.work.chats).filter((text) => text.trim());
    legacyDrafts.hidden = !savedDrafts.length;
    legacyDraftsList.replaceChildren(...savedDrafts.map((text) => {
      const item = document.createElement('p');
      item.textContent = text;
      return item;
    }));
    const last = history[history.length - 1];
    const hintCount = last && last.role === 'assistant' ? (last.hints || []).length : 0;
    hintPanel.hidden = !last || last.role !== 'assistant';
    hintForm.hidden = hintCount >= 3;
    hintHelp.hidden = hintCount < 3;
    hintThought.disabled = loading || !ready;
    hintButton.disabled = loading || !ready;
    hintButton.textContent = `${hintCount + 1}단계 힌트 요청`;
    hintDescription.textContent = hintCount < 3
      ? `힌트는 선택 사항이에요. 먼저 내 생각을 적어 주세요. ${['내 생각을 돌아봐요.', '살펴볼 관점이나 조건을 좁혀 봐요.', '확인할 자료나 비교 기준을 생각해 봐요.'][hintCount]}`
      : '새 질문으로 넘어가면 힌트가 다시 시작돼요.';
    input.placeholder = ready ? '내 생각이나 궁금한 점을 이야기해 보세요' : '탐구 기록을 한 항목 이상 먼저 적어 주세요';
    initialText.textContent = currentSolution || '아직 첫 해결방안을 작성하지 않았어요.';
    messages.replaceChildren();
    renderJournal();
    if (!history.length) {
      addMessage('assistant', ready
        ? '내 생각을 먼저 적은 뒤 궁금한 점을 이야기해 주세요.'
        : '탐구 기록을 한 항목 이상 먼저 작성해 주세요.');
    } else {
      for (const item of history) addMessage(item.role, item.content, item.role === 'assistant', item.perspective, item.hints);
    }
  }

  function hydrateInputs() {
    revision.value = state.work.revision ?? state.exploration?.currentSolution ?? state.draft.initialSolution ?? '';
    input.value = state.work.chat;
    hintThought.value = state.work.hint;
    decision.value = state.reflection.decision;
    decisionReason.value = state.reflection.reason;
    reflection.value = state.reflection.learned;
  }

  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) state = readState(JSON.parse(saved));
  } catch (error) {
    if (error instanceof Error && error.message === 'privacy') {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
        showRecordStatus(`이전에 저장된 기록에 개인정보가 있어 이 탭에서 삭제했어요. ${privacyMessage}`, true);
      } catch {
        showRecordStatus('이전에 저장된 기록에 개인정보가 있지만 삭제하지 못했어요. 브라우저의 사이트 데이터를 직접 삭제해 주세요.', true);
      }
    } else {
      showRecordStatus('저장된 탐구 기록을 불러오지 못했어요. 기록 파일이 있다면 불러와 주세요.', true);
    }
  }
  hydrateInputs();
  render();

  const homeView = document.querySelector('#home-view');
  const journalView = document.querySelector('#journal-view');
  const navLinks = [...document.querySelectorAll('.nav-link')];

  function applyRoute() {
    const hash = location.hash;
    const isJournal = hash === '#journal';
    homeView.hidden = isJournal;
    journalView.hidden = !isJournal;
    const current = isJournal ? '#journal' : (hash === '#coach' ? '#coach' : '#home');
    for (const link of navLinks) {
      const active = link.getAttribute('href') === current;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (isJournal) {
      selectedRound = -1;
      renderJournal();
      window.scrollTo(0, 0);
    } else if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    }
  }
  window.addEventListener('hashchange', applyRoute);
  applyRoute();

  function saveDraft(section, key, value, chatStatus = false) {
    const unsafe = privacy.contains(value);
    const safeValue = unsafe ? '' : value;
    const next = { ...state, [section]: { ...state[section], [key]: safeValue } };
    if (section === 'draft' && state.exploration && key !== 'initialSolution') {
      next.exploration = { ...state.exploration, [key]: safeValue };
    }
    if (!saveState(next)) return;
    if (chatStatus) {
      if (unsafe) {
        status.classList.add('error');
        status.textContent = privacyDraftMessage;
      } else if (status.textContent === privacyDraftMessage) {
        status.classList.remove('error');
        status.textContent = '';
      }
    } else if (unsafe) showRecordStatus(privacyDraftMessage, true);
    else if (recordStatus.textContent === privacyDraftMessage) showRecordStatus('');
  }

  explorationForm.addEventListener('input', (event) => {
    if (fields.includes(event.target.name)) saveDraft('draft', event.target.name, event.target.value);
    if (event.target.name === 'initialSolution' && !state.exploration && state.work.revision === null) {
      revision.value = event.target.value;
    }
    const firstSolution = state.exploration?.initialSolution || '';
    initialText.textContent = firstSolution || '아직 첫 해결방안을 작성하지 않았어요.';
    comparison.hidden = !state.exploration;
    revision.disabled = loading || !state.exploration;
    revisionForm.querySelector('button').disabled = revision.disabled;
    input.disabled = !chatReady() || loading;
    button.disabled = input.disabled;
    hintThought.disabled = input.disabled;
    hintButton.disabled = input.disabled;
    input.placeholder = input.disabled ? '탐구 기록을 한 항목 이상 먼저 적어 주세요' : '내 생각이나 궁금한 점을 이야기해 보세요';
    const hasRecord = hasSavedContent();
    exportButton.disabled = !hasRecord || loading;
    exportTextButton.disabled = !hasRecord || loading;
  });

  revision.addEventListener('input', () => {
    saveDraft('work', 'revision', revision.value);
  });

  input.addEventListener('input', () => {
    saveDraft('work', 'chat', input.value, true);
  });

  hintThought.addEventListener('input', () => {
    saveDraft('work', 'hint', hintThought.value, true);
  });

  decision.addEventListener('change', () => saveDraft('reflection', 'decision', decision.value));
  decisionReason.addEventListener('input', () => saveDraft('reflection', 'reason', decisionReason.value));
  reflection.addEventListener('input', () => saveDraft('reflection', 'learned', reflection.value));

  explorationForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (state.exploration || loading) return;
    if (!fields.every((field) => explorationForm.elements[field].value.trim())) {
      showRecordStatus('사회문제, 분석 결과, 첫 해결방안을 모두 적어 주세요.', true);
      return;
    }
    const draft = { ...state.draft, ...Object.fromEntries(fields.map((field) => [field, explorationForm.elements[field].value.trim()])) };
    const exploration = { ...Object.fromEntries(storedFields.map((field) => [field, draft[field] || ''])),
      currentSolution: draft.initialSolution };
    if (!saveState({ ...state, draft, exploration, rounds: initialRounds(exploration),
      work: { ...state.work, revision: null } })) return;
    selectedRound = -1;
    showRecordStatus('처음 해결방안을 1회차로 저장했어요. 이제 AI와 토론해 보세요.');
    hydrateInputs();
    render();
    sendMessage('내 탐구 기록과 해결방안을 바탕으로 토론을 시작해 주세요.');
  });

  revisionForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const currentSolution = revision.value.trim();
    if (!state.exploration || loading || !currentSolution || !revisionForm.reportValidity()) {
      if (!currentSolution) showRecordStatus('지금의 해결방안을 입력해 주세요.', true);
      return;
    }
    const reason = reasonInput.value.trim();
    const learned = learningInput.value.trim();
    if (privacy.contains(currentSolution) || privacy.containsIn([reason, learned])) {
      showRecordStatus(privacyMessage, true);
      return;
    }
    if (currentSolution === state.exploration.currentSolution) {
      showRecordStatus('이전 회차와 같은 내용이에요. 달라진 생각을 적어 주세요.', true);
      return;
    }
    const changes = [...revisionForm.querySelectorAll('input[name="changes"]:checked')].map((box) => box.value);
    const rounds = [...state.rounds, { solution: currentSolution, savedAt: Date.now(), changes, reason, learned }];
    if (!saveState({ ...state, exploration: { ...state.exploration, currentSolution }, rounds,
      work: { ...state.work, revision: null } })) return;
    reasonInput.value = '';
    learningInput.value = '';
    revisionForm.querySelectorAll('input[name="changes"]').forEach((box) => { box.checked = false; });
    selectedRound = -1;
    showRecordStatus(`${rounds.length}회차로 저장했어요. 다음 대화부터 반영돼요.`);
    render();
  });

  function canExport() {
    if (loading || !hasSavedContent()) return false;
    if (privacy.containsIn(state) || privacy.containsIn([
      revision.value, input.value, hintThought.value, decisionReason.value, reflection.value,
      ...fields.map((field) => explorationForm.elements[field].value),
    ])) {
      showRecordStatus(privacyMessage, true);
      return false;
    }
    if (state.exploration && revision.value.trim() !== state.exploration.currentSolution) {
      showRecordStatus('변경한 해결방안을 먼저 저장해 주세요.', true);
      revision.focus();
      return false;
    }
    return true;
  }

  async function requestApi(body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: controller.signal,
      });
      let data;
      try {
        data = await response.json();
      } catch (error) {
        if (controller.signal.aborted) throw error;
        throw new Error('서버 응답을 읽지 못했어요. 다시 시도해 주세요.');
      }
      if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : '서버 요청을 완료하지 못했어요. 다시 시도해 주세요.');
      return data;
    } catch (error) {
      if (controller.signal.aborted) throw new Error('응답이 너무 오래 걸려 요청을 중단했어요. 다시 시도해 주세요.');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  function download(content, type, filename) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showRecordStatus('기록 파일을 저장했어요. 다른 사람이 볼 수 없도록 관리해 주세요.');
  }

  exportButton.addEventListener('click', () => {
    if (!canExport()) return;
    download(JSON.stringify(state, null, 2), 'application/json', '나의-탐구-기록.json');
  });

  exportTextButton.addEventListener('click', () => {
    if (!canExport()) return;
    const record = explorationContext();
    const sections = [
      ['선택한 사회문제', record.problem],
      ...(record.sdgs ? [['관련 SDGs', record.sdgs]] : []),
      ...(record.statistics ? [['통계자료', record.statistics]] : []),
      ...(record.source ? [['통계자료 출처', record.source]] : []),
      ...(record.figures ? [['주요 통계 수치', record.figures]] : []),
      ['통계 분석 결과와 내 해석', record.analysis],
      ['처음 작성한 해결방안', record.initialSolution],
    ].map(([label, value]) => `## ${label}\n${value || ''}`);
    const formatConversation = (history) => history.map((item) => {
      if (item.role === 'user') return `학생:\n${item.content}`;
      const hints = (item.hints || []).map((hint) =>
        `${hint.level}단계 힌트 요청 시 학생의 생각:\n${hint.thought}\nAI 힌트:\n${hint.reply}`);
      return [`AI${item.perspective ? ` (가상 관점: ${item.perspective})` : ''}:\n${item.content}`, ...hints].join('\n\n');
    }).join('\n\n');
    const choices = { changed: '수정했어요', maintained: '유지했어요', '': '선택하지 않음' };
    sections.push(`## AI와의 대화 및 힌트\n${formatConversation(state.history) || '(대화 없음)'}`);
    if (state.work.chat.trim()) sections.push(`## 미전송 대화 작성 내용\n${state.work.chat}`);
    for (const [lesson, unsent] of Object.entries(state.work.chats)) {
      if (unsent.trim()) sections.push(`## 이전 기록의 미전송 대화 ${lesson}\n${unsent}`);
    }
    if (state.work.hint.trim()) sections.push(`## 미요청 힌트를 위한 작성 내용\n${state.work.hint}`);
    sections.push(`## 최종 해결방안\n${record.currentSolution || ''}`,
      `## 토론 후 선택\n${choices[state.reflection.decision]}`,
      `## 선택한 이유\n${state.reflection.reason}`,
      `## 새롭게 알게 된 점이나 느낀 점\n${state.reflection.learned}`);
    download(`나의 사회문제 탐구 기록\n\n${sections.join('\n\n')}\n`, 'text/plain;charset=utf-8', '나의-탐구-제출본.txt');
  });

  async function reviewImported(restored) {
    const reviewed = { ...restored, history: [] };
    const record = restored.exploration || { ...restored.draft,
      currentSolution: restored.work.revision ?? restored.draft.initialSolution ?? '' };
    let withheld = 0;
    async function check(messagesToReview, candidate, hint) {
      let context = messagesToReview.slice(-21).map(conversationMessage);
      let body = JSON.stringify({ exploration: record, messages: context, reviewCandidate: candidate, ...(hint ? { hint } : {}) });
      while (new TextEncoder().encode(body).length > 99000 && context.length > 3) {
        context = context.slice(2);
        body = JSON.stringify({ exploration: record, messages: context, reviewCandidate: candidate, ...(hint ? { hint } : {}) });
      }
      const data = await requestApi(body);
      if (!data || typeof data.safe !== 'boolean') throw new Error('review');
      return data.safe;
    }
    {
      const originalHistory = restored.history;
      const target = reviewed.history;
      for (let index = 0; index < originalHistory.length; index += 2) {
        const user = originalHistory[index];
        const original = originalHistory[index + 1];
        target.push(user);
        const safe = await check(target, {
          reply: original.content, ...(original.perspective ? { perspective: original.perspective } : {}),
        });
        if (!safe) withheld++;
        const assistant = safe
          ? { role: 'assistant', content: original.content, ...(original.perspective ? { perspective: original.perspective } : {}), hints: [] }
          : { role: 'assistant', content: '[안전 검토를 통과하지 못해 표시하지 않는 AI 답변]', hints: [] };
        target.push(assistant);
        for (const originalHint of original.hints) {
          const hint = { level: originalHint.level,
            ...(assistant.perspective ? { perspective: assistant.perspective } : {}),
            previousHints: assistant.hints.map(({ thought, reply }) => ({ thought, reply })) };
          const safeHint = await check([...target, { role: 'user', content: originalHint.thought }],
            { reply: originalHint.reply }, hint);
          if (!safeHint) withheld++;
          assistant.hints.push({ level: originalHint.level, thought: originalHint.thought,
            reply: safeHint ? originalHint.reply : '[안전 검토를 통과하지 못해 표시하지 않는 AI 힌트]' });
        }
      }
    }
    return { reviewed, withheld };
  }

  importInput.addEventListener('change', async () => {
    const file = importInput.files[0];
    importInput.value = '';
    if (!file || loading) return;
    if ((hasSavedContent() || fields.some((field) => explorationForm.elements[field].value) || input.value || hintThought.value) &&
        !window.confirm('현재 탭의 기록을 불러온 파일로 바꿀까요? 먼저 필요한 기록을 파일로 저장해 주세요.')) return;
    const previousState = state;
    const previousFields = fields.map((field) => explorationForm.elements[field].value);
    const previousRevision = revision.value;
    const previousInput = input.value;
    const previousHintThought = hintThought.value;
    if (privacy.containsIn([...previousFields, previousRevision, previousInput, previousHintThought,
      decisionReason.value, reflection.value])) {
      showRecordStatus(privacyMessage, true);
      return;
    }
    loading = true;
    render();
    showRecordStatus('기록을 읽고 AI 답변과 힌트의 안전을 확인하고 있어요. 시간이 걸릴 수 있어요.');
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('invalid');
      let parsed;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        throw new Error('invalid');
      }
      const restored = readState(parsed, true);
      if (state !== previousState || revision.value !== previousRevision || input.value !== previousInput || hintThought.value !== previousHintThought ||
          fields.some((field, index) => explorationForm.elements[field].value !== previousFields[index])) {
        showRecordStatus('기록이 변경되어 불러오기를 취소했어요. 다시 시도해 주세요.', true);
        return;
      }
      const { reviewed, withheld } = await reviewImported(restored);
      if (!saveState(reviewed)) return;
      status.textContent = '';
      status.classList.remove('error');
      hydrateInputs();
      showRecordStatus(withheld
        ? `탐구 기록을 불러왔어요. 안전 검토를 통과하지 못한 답변이나 힌트 ${withheld}개는 표시하지 않아요. 원본 파일은 바뀌지 않았어요.`
        : '안전 검토를 마치고 탐구 기록과 대화를 불러왔어요.');
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      showRecordStatus(message === 'privacy'
        ? `기록 파일에 개인정보가 있어 불러오지 않았어요. ${privacyMessage}`
        : message === 'invalid'
          ? '올바른 탐구 기록 파일을 불러와 주세요.'
          : 'AI 답변과 힌트의 안전 검토를 완료하지 못해 불러오지 않았어요. 연결을 확인하고 다시 시도해 주세요.', true);
    } finally {
      loading = false;
      render();
    }
  });

  resetButton.addEventListener('click', () => {
    if (loading) return;
    const hasWork = hasSavedContent() || fields.some((field) => explorationForm.elements[field].value);
    if (hasWork && !window.confirm('지금 탐구를 탐구일지에 보관하고 새 탐구를 시작할까요? 필요한 기록은 먼저 파일로 저장해 주세요.')) return;
    const archive = state.exploration
      ? [...state.archive, { exploration: state.exploration, rounds: state.rounds }].slice(-MAX_ARCHIVE)
      : state.archive;
    if (!saveState({ ...emptyState(), archive })) return;
    selectedRound = -1;
    selectedTopic = -1;
    status.textContent = '';
    status.classList.remove('error');
    showRecordStatus('이전 탐구는 탐구일지에 보관했어요. 새 탐구를 시작해요.');
    hydrateInputs();
    render();
  });

  document.querySelector('#clear-all').addEventListener('click', () => {
    if (loading || !window.confirm('모든 탐구일지와 대화를 완전히 지울까요? 되돌릴 수 없어요. 필요한 기록은 먼저 파일로 저장해 주세요.')) return;
    if (!saveState(emptyState())) return;
    selectedRound = -1;
    selectedTopic = -1;
    status.textContent = '';
    status.classList.remove('error');
    showRecordStatus('모든 기록을 지웠어요.');
    hydrateInputs();
    render();
  });

  async function sendMessage(text) {
    if (!chatReady() || loading || !text) return;
    if (privacy.contains(text) || privacy.containsIn(state) ||
        privacy.containsIn(fields.map((field) => explorationForm.elements[field].value))) {
      status.classList.add('error');
      status.textContent = privacyMessage;
      return;
    }
    if (state.exploration && revision.value.trim() !== state.exploration.currentSolution) {
      showRecordStatus('변경한 해결방안을 먼저 저장해 주세요.', true);
      revision.focus();
      return;
    }
    loading = true;
    render();
    status.classList.remove('error');
    status.textContent = '탐구 코치가 답변을 생각하고 있어요…';
    const pending = addMessage('user', text);
    const nextMessage = { role: 'user', content: text };
    const history = state.history;
    const exploration = explorationContext();
    let recent = history.slice(-20).map(conversationMessage);
    let body = JSON.stringify({ exploration, messages: [...recent, nextMessage] });
    while (new TextEncoder().encode(body).length > 99000 && recent.length) {
      recent = recent.slice(2);
      body = JSON.stringify({ exploration, messages: [...recent, nextMessage] });
    }

    try {
      const data = await requestApi(body);
      if (!isText(data.reply, true, 8000) || (!data.fallback && !isText(data.perspective, true, 100)) ||
          privacy.containsIn({ reply: data.reply, perspective: data.perspective })) throw new Error('안전한 답변을 가져오지 못했어요. 선생님께 알려 주세요.');
      const savedExploration = !state.exploration && state.draft.initialSolution?.trim()
        ? { ...Object.fromEntries(storedFields.map((field) => [field, state.draft[field] || ''])),
          currentSolution: exploration.currentSolution?.trim() || state.draft.initialSolution }
        : state.exploration;
      const updated = { ...state, exploration: savedExploration,
        rounds: !state.exploration && savedExploration ? initialRounds(savedExploration) : state.rounds,
        history: [...history, nextMessage,
          { role: 'assistant', content: data.reply, ...(data.perspective ? { perspective: data.perspective } : {}), hints: [] }],
        work: { ...state.work, chat: '', hint: '', ...(savedExploration ? { revision: null } : {}) } };
      if (!saveState(updated)) state = updated;
      if (savedExploration) revision.value = savedExploration.currentSolution;
      input.value = '';
      hintThought.value = '';
      status.textContent = data.fallback ? '안전하게 확인되지 않아 준비된 질문을 보여 드려요. 선생님께 도움을 요청할 수 있어요.' : '';
    } catch (error) {
      pending.remove();
      input.value = text;
      status.classList.add('error');
      status.textContent = error instanceof Error && error.name !== 'TypeError'
        ? error.message
        : '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
    } finally {
      loading = false;
      render();
      input.focus();
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!form.reportValidity() || !text) return;
    sendMessage(text);
  });

  hintForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const thought = hintThought.value.trim();
    const last = state.history[state.history.length - 1];
    const previousHints = last?.hints || [];
    if (!chatReady() || loading || !last || last.role !== 'assistant' ||
        previousHints.length >= 3 || !thought || !hintForm.reportValidity()) return;
    if (privacy.contains(thought) || privacy.containsIn(state)) {
      status.classList.add('error');
      status.textContent = privacyMessage;
      return;
    }
    if (state.exploration && revision.value.trim() !== state.exploration.currentSolution) {
      showRecordStatus('변경한 해결방안을 먼저 저장해 주세요.', true);
      revision.focus();
      return;
    }
    const level = previousHints.length + 1;
    const hint = { level, ...(last.perspective ? { perspective: last.perspective } : {}),
      previousHints: previousHints.map(({ thought: earlierThought, reply }) => ({ thought: earlierThought, reply })) };
    const exploration = explorationContext();
    let recent = state.history.slice(-20).map(({ role, content }) => ({ role, content }));
    let body = JSON.stringify({ exploration, messages: [...recent, { role: 'user', content: thought }], hint });
    while (new TextEncoder().encode(body).length > 99000 && recent.length > 2) {
      recent = recent.slice(2);
      body = JSON.stringify({ exploration, messages: [...recent, { role: 'user', content: thought }], hint });
    }
    loading = true;
    render();
    status.classList.remove('error');
    status.textContent = '탐구 코치가 힌트를 생각하고 있어요…';
    try {
      const data = await requestApi(body);
      if (!isText(data.reply, true, 8000) || privacy.contains(data.reply)) throw new Error('안전한 힌트를 가져오지 못했어요. 선생님께 알려 주세요.');
      if (data.fallback) {
        status.classList.add('error');
        status.textContent = data.reply;
        return;
      }
      const history = [...state.history];
      history[history.length - 1] = { ...last, hints: [...previousHints, { level, thought, reply: data.reply }] };
      const updated = { ...state, history, work: { ...state.work, hint: '' } };
      if (!saveState(updated)) state = updated;
      hintThought.value = '';
      status.textContent = level === 3 ? '더 어려우면 선생님께 도움을 요청해 보세요.' : '힌트를 확인하고 내 생각을 이어가 보세요.';
    } catch (error) {
      status.classList.add('error');
      status.textContent = error instanceof Error && error.name !== 'TypeError'
        ? error.message
        : '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
    } finally {
      loading = false;
      render();
      if (level < 3) hintThought.focus();
      else input.focus();
    }
  });

  document.querySelector('#copy-report').addEventListener('click', async () => {
    if (privacy.contains(reportText.value)) {
      reportStatus.textContent = privacyMessage;
      return;
    }
    try {
      await navigator.clipboard.writeText(reportText.value);
      reportStatus.textContent = '복사했어요. 선생님께 직접 전달해 주세요.';
    } catch {
      reportStatus.textContent = '자동 복사를 사용할 수 없어요. 내용을 직접 선택해 복사해 주세요.';
    }
  });
})();
