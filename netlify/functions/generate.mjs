export default async (request) => {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { 'content-type': 'application/json' } });
  }
  // Provider secrets must be stored as Netlify environment variables.
  // Add your selected AI video provider request here. Never expose its secret key in src/.
  return new Response(JSON.stringify({
    error: 'AI provider is not configured',
    nextStep: 'Connect a supported video-generation API in netlify/functions/generate.mjs and add the API key in Netlify environment variables.'
  }), { status: 501, headers: { 'content-type': 'application/json' } });
};
