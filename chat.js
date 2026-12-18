(() => {
  const form = document.querySelector('#chat-form');
  const input = document.querySelector('#chat-message');
  const messages = document.querySelector('#chat-messages');
  const status = document.querySelector('#chat-status');
  const button = form.querySelector('button');
  const history = [];
  let loading = false;

  function addMessage(role, text) {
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
    row.append(content);
    messages.append(row);
    messages.scrollTop = messages.scrollHeight;
    return row;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (loading || !text) return;

    loading = true;
    button.disabled = true;
    input.disabled = true;
    status.classList.remove('error');
    status.textContent = '탐구 코치가 답변을 생각하고 있어요…';
    const pending = addMessage('user', text);
    const nextMessage = { role: 'user', content: text };

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [...history.slice(-20), nextMessage] }),
      });
      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error('서버 응답을 읽지 못했어요. 다시 시도해 주세요.');
      }
      if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : '답변을 가져오지 못했어요. 다시 시도해 주세요.');
      if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('답변을 가져오지 못했어요. 다시 시도해 주세요.');
      history.push(nextMessage, { role: 'assistant', content: data.reply });
      if (history.length > 20) history.splice(0, history.length - 20);
      addMessage('assistant', data.reply);
      input.value = '';
      status.textContent = '';
    } catch (error) {
      pending.remove();
      status.classList.add('error');
      status.textContent = error instanceof Error && error.name !== 'TypeError'
        ? error.message
        : '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
    } finally {
      loading = false;
      input.disabled = false;
      button.disabled = false;
      input.focus();
    }
  });
})();
