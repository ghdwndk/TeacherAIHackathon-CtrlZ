const MAX_MESSAGES = 21;
const MAX_USER_LENGTH = 2000;
const MAX_ASSISTANT_LENGTH = 8000;
const MAX_BODY_BYTES = 100000;
const SYSTEM_PROMPT = '당신은 중학생의 사회문제 탐구를 돕는 친절한 AI 코치입니다. 학생이 스스로 생각할 수 있도록 대화하고, 이해하기 쉬운 한국어로 답하세요.';

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

function validMessages(messages) {
  return Array.isArray(messages) && messages.length > 0 && messages.length <= MAX_MESSAGES &&
    messages.length % 2 === 1 && messages.every((message, index) => {
      const role = index % 2 === 0 ? 'user' : 'assistant';
      const limit = role === 'user' ? MAX_USER_LENGTH : MAX_ASSISTANT_LENGTH;
      return message && message.role === role && typeof message.content === 'string' &&
        message.content.trim().length > 0 && message.content.length <= limit;
    });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: '지원하지 않는 요청이에요.' });
  }

  const messages = req.body && req.body.messages;
  if (!validMessages(messages) || Buffer.byteLength(JSON.stringify(messages), 'utf8') > MAX_BODY_BYTES) {
    return send(res, 400, { error: '대화 내용을 확인해 주세요. 메시지는 2,000자까지 입력할 수 있어요.' });
  }

  const apiKey = process.env.GEMINI;
  const model = process.env.GEMINI_MODEL;
  if (!apiKey || !model || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(model)) {
    return send(res, 503, { error: 'AI 채팅 설정이 준비되지 않았어요. 선생님께 알려 주세요.' });
  }

  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: messages.map(({ role, content }) => ({
          role: role === 'assistant' ? 'model' : 'user',
          parts: [{ text: content }],
        })),
        generationConfig: { maxOutputTokens: 4096 },
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) {
      return send(res, 502, { error: response.status === 429
        ? '요청이 많거나 사용 한도에 도달했어요. 잠시 후 다시 시도해 주세요.'
        : 'AI 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.' });
    }
    const data = await response.json();
    const parts = data.candidates?.[0]?.content?.parts;
    const reply = Array.isArray(parts)
      ? parts.filter((part) => part && !part.thought && typeof part.text === 'string').map((part) => part.text).join('').trim()
      : '';
    if (!reply || reply.length > MAX_ASSISTANT_LENGTH) {
      return send(res, 502, { error: data.promptFeedback?.blockReason || data.candidates?.[0]?.finishReason === 'SAFETY'
        ? '안전 설정으로 답변할 수 없어요. 질문을 바꾸어 다시 시도해 주세요.'
        : 'AI 답변을 읽지 못했어요. 다시 시도해 주세요.' });
    }
    return send(res, 200, { reply });
  } catch {
    return send(res, 502, { error: 'AI 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.' });
  }
};
