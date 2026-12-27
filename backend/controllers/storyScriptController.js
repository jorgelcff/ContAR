const OpenAI = require('openai');
const { SCHEMA, scriptEnabled, scriptModel, systemPrompt, userPrompt, readRequest, readScript } = require('../utils/storyScript');

const ask = async (request) => {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 40_000, maxRetries: 1 });
  const completion = await client.chat.completions.create({
    model: scriptModel(),
    messages: [
      { role: 'system', content: systemPrompt(request.language) },
      { role: 'user', content: userPrompt(request) },
    ],
    max_completion_tokens: 4000,
    response_format: { type: 'json_schema', json_schema: { name: 'story', strict: true, schema: SCHEMA } },
    store: false,
  });
  return completion.choices[0]?.message;
};

/**
 * POST /api/story-script { situation, goal?, language?, script?, change? } → { script }.
 * With a change, the draft comes along and the whole story comes back.
 * Nothing is kept: neither what was asked nor what came back, and the log has
 * only the kind of failure, for an author may type more than they should.
 */
const makeStoryScript = (askModel = ask) => async (req, res) => {
  if (!scriptEnabled()) return res.status(503).json({ code: 'SCRIPT_OFF', error: 'Story scripts are off on this server' });
  const request = readRequest(req.body);
  if (!request) return res.status(400).json({ code: 'SITUATION_SHORT', error: 'Describe the situation' });
  try {
    const message = await askModel(request);
    if (message?.refusal) return res.status(422).json({ code: 'SCRIPT_REFUSED', error: 'The model declined this request' });
    const script = readScript(JSON.parse(message?.content || 'null'));
    if (!script) return res.status(502).json({ code: 'SCRIPT_INCOMPLETE', error: 'The model did not return a whole story' });
    return res.json({ script });
  } catch (err) {
    console.error('storyScript failed:', err?.status || err?.name || 'error', err?.code || '');
    return res.status(502).json({ code: 'SCRIPT_FAILED', error: 'Could not write the script' });
  }
};

module.exports = { makeStoryScript };
