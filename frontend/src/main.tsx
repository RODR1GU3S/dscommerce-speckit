import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createHttpClient } from './api/http';
import { exact } from './domain/exact';
import { App } from './ui/App';
import './ui/styles.css';

// Create the fixed same-origin transport once, without making an HTTP request.
// Asset paths and fragment navigation never depend on the API context.
const api = createHttpClient({
  origin: window.location.origin,
  context: import.meta.env.VITE_API_CONTEXT ?? '',
  fetch: (url, init) => window.fetch(url, init),
  codec: exact,
});

const container = document.getElementById('root');
if (container === null) throw new Error('APP_ROOT_UNAVAILABLE');
createRoot(container).render(<StrictMode><App api={api} /></StrictMode>);
