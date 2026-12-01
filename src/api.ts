import { createClient } from '@supabase/supabase-js';
import axios from 'axios';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
// Never let the browser reuse a stored database answer. PostgREST sends some
// errors as HTTP 300, which browsers may cache; after one bad deploy that kept
// chats empty for people even once the database was fixed.
const noStoreFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: 'no-store' });
export const supabase = createClient(supabaseUrl, supabaseKey, { global: { fetch: noStoreFetch } });

const backendApi = axios.create({
  baseURL: 'http://app.sodmun.com/api'
});

// Helper for Soddy
export const askSoddy = async (messages: {role: string, content: string}[]) => {
  const response = await backendApi.post('/soddy', { messages });
  return response.data;
};