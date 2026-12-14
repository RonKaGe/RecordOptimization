import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { calendarApi } from './server/calendar-api.js';

export default defineConfig({ plugins: [react(), calendarApi()] });
