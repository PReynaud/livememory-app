import { defineNuxtConfig } from 'nuxt/config';

export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/ui',
    '@nuxt/test-utils',
    '@nuxtjs/supabase',
    '@pinia/nuxt'
  ],

  imports: {
    autoImport: false
  },

  // Playwright sets NUXT_DEVTOOLS=0; a hard-coded true ignores that and leaves the
  // DevTools overlay intercepting modal/sheet clicks in e2e.
  devtools: {
    enabled: process.env.NUXT_DEVTOOLS !== '0'
  },

  css: ['~/assets/css/main.css'],

  colorMode: {
    preference: 'dark',
    fallback: 'dark'
  },

  runtimeConfig: {
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    agentCredentialEncryptionKey: process.env.AGENT_CREDENTIAL_ENCRYPTION_KEY || '',
    agentCapabilitySecret: process.env.AGENT_CAPABILITY_SECRET || '',
    agentAllowedOrigin: process.env.AGENT_ALLOWED_ORIGIN || '',
    public: {
      appName: 'LiveMemory App'
    }
  },

  routeRules: {
    '/': { prerender: true }
  },

  compatibilityDate: '2026-06-30',

  vite: {
    optimizeDeps: {
      include: ['maplibre-gl', 'chart.js']
    }
  },

  eslint: {
    config: {
      stylistic: {
        semi: true,
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  },

  supabase: {
    redirectOptions: {
      login: '/login',
      callback: '/confirm',
      // Keep MCP and OAuth metadata off the auth redirect so discovery stays JSON, not /login.
      exclude: ['/', '/login', '/confirm', '/u/**', '/api/**', '/.well-known/**']
    }
  }
});
