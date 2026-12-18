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
  const privacyMessage = '전화번호, 이메일 또는 주민등록번호로 보이는 내용이 있어요. 지운 뒤 다시 시도해 주세요. 실명과 학교명도 입력하지 마세요.';
  let state = { version: 1, draft: {}, exploration: null, history: [] };
  let loading = false;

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
    let content = item.content;
    if (item.role === 'assistant') {
      const context = [
        ...(item.perspective ? [`가상의 관점: ${item.perspective}`] : []),
        ...(item.hints || []).map((hint) => `학생의 생각: ${hint.thought}\n힌트: ${hint.reply}`),
      ].join('\n');
      if (context && content.length < 7999) content += `\n${context.slice(0, 7999 - content.length)}`;
    }
    return { role: item.role, content };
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
    let exploration = null;
    if (value.exploration !== null) {
      if (!value.exploration || typeof value.exploration !== 'object') throw new Error('invalid');
      exploration = {};
      for (const field of [...fields, 'currentSolution']) {
        if (!isText(value.exploration[field], true)) throw new Error('invalid');
        exploration[field] = value.exploration[field];
      }
    }
    if ((!exploration && value.history.length) || (requireExploration && !exploration)) throw new Error('invalid');
    const history = value.history.map((item, index) => {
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
    const restored = { version: 1, draft, exploration, history };
    if (privacy.containsIn(restored)) throw new Error('privacy');
    return restored;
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
    if (role === 'assistant' && reportable) {
      const label = document.createElement('p');
      label.className = 'perspective-label';
      label.textContent = perspective ? `가상의 관점: ${perspective}` : '관점이 기록되지 않은 답변';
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
    const last = state.history[state.history.length - 1];
    const hintCount = last && last.role === 'assistant' ? (last.hints || []).length : 0;
    hintPanel.hidden = !started || !last || last.role !== 'assistant';
    hintForm.hidden = hintCount >= 3;
    hintHelp.hidden = hintCount < 3;
    hintThought.disabled = loading;
    hintButton.disabled = loading;
    hintButton.textContent = `${hintCount + 1}단계 힌트 요청`;
    hintDescription.textContent = hintCount < 3
      ? `힌트는 선택 사항이에요. 먼저 내 생각을 적어 주세요. ${['내 생각을 돌아봐요.', '살펴볼 관점이나 조건을 좁혀 봐요.', '확인할 자료나 비교 기준을 생각해 봐요.'][hintCount]}`
      : '새 질문으로 넘어가면 힌트가 다시 시작돼요.';
    input.placeholder = started ? '궁금한 점을 이야기해 보세요' : '탐구 기록을 먼저 작성해 주세요';
    if (started) {
      initialText.textContent = state.exploration.initialSolution;
      revision.value = state.exploration.currentSolution;
    }
    messages.replaceChildren();
    if (!state.history.length) {
      addMessage('assistant', started
        ? '탐구 기록을 읽을 준비가 되었어요. 해결방안에 대해 이야기해 주세요.'
        : '안녕하세요! 먼저 나의 탐구 기록을 작성하고 토론을 시작해 주세요.');
    } else {
      for (const item of state.history) addMessage(item.role, item.content, item.role === 'assistant', item.perspective, item.hints);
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

  hintThought.addEventListener('input', () => {
    if (privacy.contains(hintThought.value)) {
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
    if (!saveState({ ...state, draft, exploration, history: [] })) return;
    showRecordStatus('처음 해결방안을 저장했어요. 이제 AI와 토론해 보세요.');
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
    if (!saveState({ ...state, exploration: { ...state.exploration, currentSolution } })) return;
    showRecordStatus('지금의 해결방안을 저장했어요. 다음 대화부터 반영돼요.');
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
    const previousHintThought = hintThought.value;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('invalid');
      const restored = readState(JSON.parse(await file.text()), true);
      if (state !== previousState || loading || revision.value !== previousRevision || input.value !== previousInput || hintThought.value !== previousHintThought ||
          fields.some((field, index) => explorationForm.elements[field].value !== previousFields[index])) {
        showRecordStatus('기록이 변경되어 불러오기를 취소했어요. 다시 시도해 주세요.', true);
        return;
      }
      if (!saveState(restored)) return;
      status.textContent = '';
      status.classList.remove('error');
      hintThought.value = '';
      showRecordStatus('탐구 기록과 대화를 불러왔어요.');
      render();
    } catch (error) {
      showRecordStatus(error instanceof Error && error.message === 'privacy'
        ? `기록 파일에 개인정보가 있어 불러오지 않았어요. ${privacyMessage}`
        : '올바른 탐구 기록 파일을 불러와 주세요.', true);
    }
  });

  resetButton.addEventListener('click', () => {
    if (loading || !window.confirm('이 탭의 탐구 기록과 대화를 지우고 새로 시작할까요? 필요한 기록은 먼저 파일로 저장해 주세요.')) return;
    if (!saveState({ version: 1, draft: {}, exploration: null, history: [] })) return;
    status.textContent = '';
    status.classList.remove('error');
    showRecordStatus('새 탐구를 시작해요.');
    input.value = '';
    hintThought.value = '';
    render();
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
    let recent = state.history.slice(-20).map(conversationMessage);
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
      if (!isText(data.reply, true, 8000) || (!data.fallback && !isText(data.perspective, true, 100)) ||
          privacy.containsIn({ reply: data.reply, perspective: data.perspective })) throw new Error('안전한 답변을 가져오지 못했어요. 선생님께 알려 주세요.');
      const updated = { ...state, history: [...state.history, nextMessage,
        { role: 'assistant', content: data.reply, ...(data.perspective ? { perspective: data.perspective } : {}), hints: [] }] };
      if (!saveState(updated)) state = updated;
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
    if (!state.exploration || loading || !last || last.role !== 'assistant' ||
        previousHints.length >= 3 || !thought || !hintForm.reportValidity()) return;
    if (privacy.contains(thought) || privacy.containsIn(state)) {
      status.classList.add('error');
      status.textContent = privacyMessage;
      return;
    }
    if (revision.value.trim() !== state.exploration.currentSolution) {
      showRecordStatus('변경한 해결방안을 먼저 저장해 주세요.', true);
      revision.focus();
      return;
    }
    const level = previousHints.length + 1;
    const hint = { level, ...(last.perspective ? { perspective: last.perspective } : {}),
      previousHints: previousHints.map(({ thought: earlierThought, reply }) => ({ thought: earlierThought, reply })) };
    let recent = state.history.slice(-20).map(({ role, content }) => ({ role, content }));
    let body = JSON.stringify({ exploration: state.exploration, messages: [...recent, { role: 'user', content: thought }], hint });
    while (new TextEncoder().encode(body).length > 99000 && recent.length > 2) {
      recent = recent.slice(2);
      body = JSON.stringify({ exploration: state.exploration, messages: [...recent, { role: 'user', content: thought }], hint });
    }
    loading = true;
    render();
    status.classList.remove('error');
    status.textContent = '탐구 코치가 힌트를 생각하고 있어요…';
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
      if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : '힌트를 가져오지 못했어요. 다시 시도해 주세요.');
      if (!isText(data.reply, true, 8000) || privacy.contains(data.reply)) throw new Error('안전한 힌트를 가져오지 못했어요. 선생님께 알려 주세요.');
      if (data.fallback) {
        status.classList.add('error');
        status.textContent = data.reply;
        return;
      }
      const history = [...state.history];
      history[history.length - 1] = { ...last, hints: [...previousHints, { level, thought, reply: data.reply }] };
      const updated = { ...state, history };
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
