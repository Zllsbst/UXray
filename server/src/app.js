import Fastify from 'fastify';
import { validateAndResolveUrl, UrlValidationError } from './utils/url.js';
import { jobManager as defaultJobManager } from './jobs.js';
import { closeBrowser } from './browser.js';
import { scoringCriteria } from './scoring.js';

export function buildApp({ jobManager, urlValidator, ...fastifyOpts } = {}) {
  const app = Fastify(fastifyOpts);
  const manager = jobManager || defaultJobManager;
  const validate = urlValidator || validateAndResolveUrl;

  app.addHook('onClose', async () => {
    await closeBrowser();
  });

  app.get('/api/health', async () => {
    return { status: 'ok' };
  });

  app.get('/api/criteria', async () => scoringCriteria());

  app.post('/api/analyze', async (request, reply) => {
    const body = request.body;
    if (!body || typeof body !== 'object') {
      return reply.code(400).send({
        error: 'invalid_url',
        message: 'Geçerli bir http veya https adresi girin.',
      });
    }

    const { url, target } = body;

    let validated;
    try {
      validated = await validate(url);
    } catch (err) {
      if (err instanceof UrlValidationError) {
        return reply.code(400).send({
          error: err.code,
          message: err.message,
        });
      }
      return reply.code(400).send({
        error: 'invalid_url',
        message: 'Geçerli bir http veya https adresi girin.',
      });
    }

    const jobId = manager.createJob({
      url: validated.url,
      target: typeof target === 'string' ? target : undefined,
    });

    return reply.code(202).send({ id: jobId });
  });

  app.get('/api/analyze/:id', async (request, reply) => {
    const { id } = request.params;
    const jobData = manager.getJob(id);

    if (!jobData) {
      return reply.code(404).send({
        error: 'not_found',
        message: 'Analiz kaydı bulunamadı.',
      });
    }

    return reply.code(200).send(jobData);
  });

  return app;
}
