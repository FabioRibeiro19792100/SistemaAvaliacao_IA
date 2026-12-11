(() => {
  const options = Object.freeze([
    'ChatGPT', 'Gemini', 'Claude', 'Microsoft Copilot', 'Midjourney',
    'Adobe Firefly', 'Runway', 'Google Veo / Flow', 'Sora', 'Kling AI',
    'Pika', 'CapCut', 'Canva', 'ElevenLabs', 'Adobe Premiere Pro',
  ]);
  if (typeof module === 'object' && module.exports) module.exports = options;
  else window.WORKSHOP_AI_TOOLS = options;
})();
