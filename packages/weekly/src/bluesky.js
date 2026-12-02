import { AtpAgent, RichText } from '@atproto/api';

const MAX_ALT = 1000;

/** Login com senha de app (modo de um usuário). O OAuth entra quando o site existir. */
export async function login({ service = 'https://bsky.social', identifier, password }) {
  const agent = new AtpAgent({ service });
  await agent.login({ identifier, password });
  return agent;
}

/**
 * Publica um post com uma imagem. O texto alternativo é cortado em MAX_ALT
 * e o aspectRatio evita o "pulo" de layout no feed.
 */
export async function publishPost(agent, { text, image, mimeType, alt, width, height }) {
  const rt = new RichText({ text });
  await rt.detectFacets(agent);

  const { data } = await agent.uploadBlob(image, { encoding: mimeType });

  return agent.post({
    text: rt.text,
    facets: rt.facets,
    embed: {
      $type: 'app.bsky.embed.images',
      images: [{ image: data.blob, alt: alt.slice(0, MAX_ALT), aspectRatio: { width, height } }],
    },
    createdAt: new Date().toISOString(),
  });
}
