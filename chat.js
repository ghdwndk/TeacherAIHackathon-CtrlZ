(() => {
  const STORAGE_KEY = 'exploration-coach-v1';
  const fields = ['problem', 'sdgs', 'statistics', 'source', 'figures', 'analysis', 'initialSolution'];
  const explorationForm = document.querySelector('#exploration-form');
  const comparison = document.querySelector('#comparison');
  const initialText = document.querySelector('#initial-solution-text');
  const revisionForm = document.querySelector('#revision-form');
  const revision = document.querySelector('#current-solution');
  const recordStatus = document.querySelector('#record-status');
  const exportButton = document.querySelector('#export-record');
  const importInput = document.querySelector('#import-record');
  const resetButton = document.querySelector('#reset-record');
  const form = document.querySelector('#chat-form');
  const input = document.querySelector('#chat-message');
  const messages = document.querySelector('#chat-messages');
  const status = document.querySelector('#chat-status');
  const button = form.querySelector('button');
  const reportDialog = document.querySelector('#report-dialog');
  const reportText = document.querySelector('#report-text');
  const reportStatus = document.querySelector('#report-status');
  const privacy = window.ExplorationPrivacy;
  const privacyMessage = '전화번호, 이메일 또는 주민등록번호로 보이는 내용이 있어요. 지운 뒤 다시 시도해 주세요. 실명과 학교명도 입력하지 마세요.';
  let state = { version: 1, draft: {}, exploration: null, history: [], rounds: [], archive: [] };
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
    for (const field of [...fields, 'currentSolution']) {
      if (!isText(value[field], true)) throw new Error('invalid');
      exploration[field] = value[field];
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
    for (const field of fields) {
      const text = value.draft[field] ?? '';
      if (!isText(text)) throw new Error('invalid');
      draft[field] = text;
    }
    const exploration = value.exploration !== null ? readExploration(value.exploration) : null;
    if ((!exploration && value.history.length) || (requireExploration && !exploration)) throw new Error('invalid');
    const history = value.history.map((item, index) => {
      const role = index % 2 === 0 ? 'user' : 'assistant';
      if (!item || item.role !== role || !isText(item.content, true, role === 'user' ? 2000 : 8000)) throw new Error('invalid');
      return { role, content: item.content };
    });
    const restored = { version: 1, draft, exploration, history, rounds: readRounds(value.rounds, exploration), archive: readArchive(value.archive) };
    if (exploration && restored.rounds[restored.rounds.length - 1].solution !== exploration.currentSolution) throw new Error('invalid');
    if (privacy.containsIn(restored)) throw new Error('privacy');
    return restored;
  }

  function addMessage(role, text, reportable = false) {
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
    content.append(name, bubble);
    if (role === 'assistant' && reportable) {
      const report = document.createElement('button');
      report.type = 'button';
      report.className = 'report-button';
      report.textContent = '답변 신고 · 선생님 도움';
      report.addEventListener('click', () => {
        reportText.value = `선생님, AI 탐구 코치의 아래 답변을 확인해 주세요.\n\n${text}\n\n도움이 필요한 이유: `;
        reportStatus.textContent = '';
        reportDialog.showModal();
      });
      content.append(report);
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
    for (const field of fields) {
      const element = explorationForm.elements[field];
      element.value = started ? state.exploration[field] : (state.draft[field] || '');
      element.readOnly = started;
    }
    explorationForm.querySelector('button').hidden = started;
    comparison.hidden = !started;
    exportButton.disabled = !started || loading;
    resetButton.disabled = loading;
    importInput.disabled = loading;
    revision.disabled = loading;
    revisionForm.querySelector('button').disabled = loading;
    input.disabled = !started || loading;
    button.disabled = !started || loading;
    input.placeholder = started ? '궁금한 점을 이야기해 보세요' : '탐구 기록을 먼저 작성해 주세요';
    if (started) {
      initialText.textContent = state.exploration.initialSolution;
      revision.value = state.exploration.currentSolution;
    }
    messages.replaceChildren();
    renderJournal();
    if (!state.history.length) {
      addMessage('assistant', started
        ? '탐구 기록을 읽을 준비가 되었어요. 해결방안에 대해 이야기해 주세요.'
        : '안녕하세요! 먼저 나의 탐구 기록을 작성하고 토론을 시작해 주세요.');
    } else {
      for (const item of state.history) addMessage(item.role, item.content, item.role === 'assistant');
    }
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

  explorationForm.addEventListener('input', () => {
    if (state.exploration) return;
    const values = fields.map((field) => explorationForm.elements[field].value);
    if (privacy.containsIn(values)) showRecordStatus(privacyMessage, true);
    else if (recordStatus.textContent === privacyMessage) showRecordStatus('');
  });

  revision.addEventListener('input', () => {
    if (privacy.contains(revision.value)) showRecordStatus(privacyMessage, true);
    else if (recordStatus.textContent === privacyMessage) showRecordStatus('');
  });

  input.addEventListener('input', () => {
    if (privacy.contains(input.value)) {
      status.classList.add('error');
      status.textContent = privacyMessage;
    } else if (status.textContent === privacyMessage) {
      status.classList.remove('error');
      status.textContent = '';
    }
  });

  explorationForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (state.exploration || loading || !explorationForm.reportValidity()) return;
    const draft = Object.fromEntries(fields.map((field) => [field, explorationForm.elements[field].value.trim()]));
    if (fields.some((field) => !draft[field])) {
      showRecordStatus('빈칸을 모두 채워 주세요.', true);
      return;
    }
    const exploration = { ...draft, currentSolution: draft.initialSolution };
    if (!saveState({ ...state, draft, exploration, history: [], rounds: [{ solution: draft.initialSolution, savedAt: Date.now() }] })) return;
    selectedRound = -1;
    showRecordStatus('처음 해결방안을 1회차로 저장했어요. 이제 AI와 토론해 보세요.');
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
    if (currentSolution === state.exploration.currentSolution) {
      showRecordStatus('이전 회차와 같은 내용이에요. 달라진 생각을 적어 주세요.', true);
      return;
    }
    const reason = reasonInput.value.trim();
    const learned = learningInput.value.trim();
    if (privacy.containsIn([reason, learned])) {
      showRecordStatus(privacyMessage, true);
      return;
    }
    const changes = [...revisionForm.querySelectorAll('input[name="changes"]:checked')].map((box) => box.value);
    const rounds = [...state.rounds, { solution: currentSolution, savedAt: Date.now(), changes, reason, learned }];
    if (!saveState({ ...state, exploration: { ...state.exploration, currentSolution }, rounds })) return;
    reasonInput.value = '';
    learningInput.value = '';
    revisionForm.querySelectorAll('input[name="changes"]').forEach((box) => { box.checked = false; });
    selectedRound = -1;
    showRecordStatus(`${rounds.length}회차로 저장했어요. 다음 대화부터 반영돼요.`);
    render();
  });

  exportButton.addEventListener('click', () => {
    if (!state.exploration || loading) return;
    if (privacy.containsIn(state)) {
      showRecordStatus(privacyMessage, true);
      return;
    }
    if (revision.value.trim() !== state.exploration.currentSolution) {
      showRecordStatus('변경한 해결방안을 먼저 저장해 주세요.', true);
      revision.focus();
      return;
    }
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = '나의-탐구-기록.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showRecordStatus('기록 파일을 저장했어요. 다른 사람이 볼 수 없도록 관리해 주세요.');
  });

  importInput.addEventListener('change', async () => {
    const file = importInput.files[0];
    importInput.value = '';
    if (!file || loading) return;
    if ((state.exploration || fields.some((field) => explorationForm.elements[field].value)) &&
        !window.confirm('현재 탭의 기록을 불러온 파일로 바꿀까요? 먼저 필요한 기록을 파일로 저장해 주세요.')) return;
    const previousState = state;
    const previousFields = fields.map((field) => explorationForm.elements[field].value);
    const previousRevision = revision.value;
    const previousInput = input.value;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('invalid');
      const restored = readState(JSON.parse(await file.text()), true);
      if (state !== previousState || loading || revision.value !== previousRevision || input.value !== previousInput ||
          fields.some((field, index) => explorationForm.elements[field].value !== previousFields[index])) {
        showRecordStatus('기록이 변경되어 불러오기를 취소했어요. 다시 시도해 주세요.', true);
        return;
      }
      if (!saveState(restored)) return;
      status.textContent = '';
      status.classList.remove('error');
      showRecordStatus('탐구 기록과 대화를 불러왔어요.');
      render();
    } catch (error) {
      showRecordStatus(error instanceof Error && error.message === 'privacy'
        ? `기록 파일에 개인정보가 있어 불러오지 않았어요. ${privacyMessage}`
        : '올바른 탐구 기록 파일을 불러와 주세요.', true);
    }
  });

  resetButton.addEventListener('click', () => {
    if (loading) return;
    const hasWork = state.exploration || fields.some((field) => explorationForm.elements[field].value);
    if (hasWork && !window.confirm('지금 탐구를 탐구일지에 보관하고 새 탐구를 시작할까요?')) return;
    const archive = state.exploration
      ? [...state.archive, { exploration: state.exploration, rounds: state.rounds }].slice(-MAX_ARCHIVE)
      : state.archive;
    if (!saveState({ version: 1, draft: {}, exploration: null, history: [], rounds: [], archive })) return;
    selectedRound = -1;
    selectedTopic = -1;
    status.textContent = '';
    status.classList.remove('error');
    showRecordStatus('이전 탐구는 탐구일지에 보관했어요. 새 탐구를 시작해요.');
    input.value = '';
    render();
  });

  document.querySelector('#clear-all').addEventListener('click', () => {
    if (loading || !window.confirm('모든 탐구일지와 대화를 완전히 지울까요? 되돌릴 수 없어요. 필요한 기록은 먼저 파일로 저장해 주세요.')) return;
    if (!saveState({ version: 1, draft: {}, exploration: null, history: [], rounds: [], archive: [] })) return;
    selectedRound = -1;
    selectedTopic = -1;
    status.textContent = '';
    status.classList.remove('error');
    input.value = '';
    showRecordStatus('모든 기록을 지웠어요.');
    render();
    renderJournal();
  });

  async function sendMessage(text) {
    if (!state.exploration || loading || !text) return;
    if (privacy.contains(text) || privacy.containsIn(state)) {
      status.classList.add('error');
      status.textContent = privacyMessage;
      return;
    }
    if (revision.value.trim() !== state.exploration.currentSolution) {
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
    let recent = state.history.slice(-20);
    let body = JSON.stringify({ exploration: state.exploration, messages: [...recent, nextMessage] });
    while (new TextEncoder().encode(body).length > 99000 && recent.length) {
      recent = recent.slice(2);
      body = JSON.stringify({ exploration: state.exploration, messages: [...recent, nextMessage] });
    }

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error('서버 응답을 읽지 못했어요. 다시 시도해 주세요.');
      }
      if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : '답변을 가져오지 못했어요. 다시 시도해 주세요.');
      if (!isText(data.reply, true, 8000) || privacy.contains(data.reply)) throw new Error('안전한 답변을 가져오지 못했어요. 선생님께 알려 주세요.');
      const updated = { ...state, history: [...state.history, nextMessage, { role: 'assistant', content: data.reply }] };
      if (!saveState(updated)) state = updated;
      input.value = '';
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
