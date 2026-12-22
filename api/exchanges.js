import { endpoint } from '../lib/http.js';
import { exchangeList } from './exchange.js';

export default endpoint({
  method: 'GET',
  name: 'exchanges',
  limit: { max: 30, windowMs: 600000 },
  async handler() {
    const list = await exchangeList();
    return {
      exchanges: list
        .map((e) => ({ id: e.connectionId, name: e.name, fields: (e.connectionFields || []).map((f) => ({ key: f.key, name: f.name })) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en')),
    };
  },
});
