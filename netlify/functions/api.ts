import serverless from 'serverless-http';
import app from '../../app';

const inner = serverless(app);

// Netlify rewrites /api/* to /.netlify/functions/api/*; map it back to /api/* for Express.
export const handler = async (event: any, context: any) => {
  const prefix = '/.netlify/functions/api';
  if (typeof event.path === 'string') {
    if (event.path.startsWith(prefix)) {
      event.path = '/api' + event.path.slice(prefix.length);
    }
  }
  return inner(event, context);
};
