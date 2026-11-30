const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { parseEnv } = require('node:util');
const { spawn, spawnSync } = require('node:child_process');

const settings = {
  extension: {
    required: ['WXT_API_BASE_URL', 'WXT_CONSOLE_URL'],
    defaults: {
      WXT_ACCOMMODATION_ID: '',
      WXT_ACCOMMODATION_NAME: 'DiRoom',
      WXT_DEV_SERVER_HOST: '',
      WXT_DEV_SERVER_PORT: '',
      WXT_DEV_SERVER_ORIGIN: '',
    },
  },
  mobile: {
    required: ['EXPO_PUBLIC_API_BASE_URL', 'EXPO_PUBLIC_CONSOLE_URL'],
    defaults: {
      EXPO_PUBLIC_ACCOMMODATION_ID: '',
      EXPO_PUBLIC_ACCOMMODATION_NAME: 'Khách sạn',
      REACT_NATIVE_PACKAGER_HOSTNAME: '',
      RCT_METRO_PORT: '',
      GOOGLE_SERVICES_JSON: '',
      GOOGLE_SERVICES_PLIST: '',
      GOOGLE_SERVICES_PLIST_BASE64: '',
    },
  },
  pwa: { required: ['PWA_API_BASE_URL'], defaults: { NEXT_PUBLIC_BASE_PATH: '' } },
  console: {
    required: ['CONSOLE_API_BASE_URL'],
    defaults: { NEXT_PUBLIC_BASE_PATH: '', CONSOLE_DEV_ORIGINS: '', RECAPTCHA_SITE_KEY: '' },
  },
};

function loadDevelopmentEnvironment(app) {
  const config = settings[app];
  if (!config) throw new Error('Unknown development app.');
  const mode = process.env.DIROOM_DEV_ENV || 'local';
  if (!['local', 'provided'].includes(mode)) throw new Error('DIROOM_DEV_ENV must be local or provided.');
  if (process.env.DIROOM_DEVELOPMENT_ENV_LOADED === app) return;
  if (mode === 'local') {
    const file = resolve(process.env.DIROOM_DEVELOPMENT_ENV_DIR || '/etc/diroom', `${app}.development.env`);
    let values;
    try {
      values = parseEnv(readFileSync(file, 'utf8'));
    } catch {
      throw new Error(`Cannot read development env: ${file}. Check the file and its permissions.`);
    }
    for (const name of config.required) {
      if (!values[name]?.trim()) throw new Error(`Development env for ${app} is missing ${name}.`);
    }
    for (const name of [...config.required, ...Object.keys(config.defaults)]) {
      process.env[name] = values[name] ?? config.defaults[name];
    }
    console.info(`Development env loaded: ${file}`);
  } else {
    for (const name of config.required) {
      if (!process.env[name]?.trim()) throw new Error(`Provided development env is missing ${name}.`);
    }
    for (const [name, value] of Object.entries(config.defaults)) process.env[name] ??= value;
  }
  // Resolve through the lifecycle owner, rather than duplicating its UID/path rules.
  let instance = {};
  if (mode === 'local' && !process.env.DIROOM_DEV_API_URL) {
    const lifecycle = resolve(__dirname, '../../../infrastructure/deployment/development/lifecycle.py');
    const args = process.env.DIROOM_DEV_INSTANCE ? ['--instance', process.env.DIROOM_DEV_INSTANCE] : [];
    const result = spawnSync('python3', [lifecycle, ...args, 'frontend-env', app], { encoding: 'utf8' });
    if (result.error || result.status !== 0) {
      throw new Error(
        `Cannot resolve development instance: ${result.stderr?.trim() || result.error?.message || 'unknown error'}`,
      );
    }
    instance = JSON.parse(result.stdout);
  }
  const apiOverride = process.env.DIROOM_DEV_API_URL || instance.api;
  if (apiOverride) {
    const url = new URL(apiOverride);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      throw new Error('DIROOM_DEV_API_URL must be an HTTP(S) origin.');
    const variable = {
      mobile: 'EXPO_PUBLIC_API_BASE_URL',
      extension: 'WXT_API_BASE_URL',
      pwa: 'PWA_API_BASE_URL',
      console: 'CONSOLE_API_BASE_URL',
    }[app];
    process.env[variable] = url.origin;
  }
  const consoleOverride = process.env.DIROOM_DEV_CONSOLE_URL || instance.console;
  if (consoleOverride && ['extension', 'mobile'].includes(app)) {
    const variable = app === 'extension' ? 'WXT_CONSOLE_URL' : 'EXPO_PUBLIC_CONSOLE_URL';
    process.env[variable] = consoleOverride;
  }
  if (process.env.DIROOM_DEV_FRONTEND_PORT) {
    const port = Number(process.env.DIROOM_DEV_FRONTEND_PORT);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid instance dev port.');
    if (app === 'extension') {
      process.env.WXT_DEV_SERVER_PORT = String(port);
      process.env.WXT_DEV_SERVER_ORIGIN = `http://localhost:${port}`;
    }
    if (app === 'mobile') process.env.RCT_METRO_PORT = String(port);
  }
  process.env.NODE_ENV = 'development';
  if (app === 'mobile') process.env.EXPO_NO_DOTENV = '1';
  process.env.DIROOM_DEVELOPMENT_ENV_LOADED = app;
}

module.exports = { loadDevelopmentEnvironment };

if (require.main === module) {
  try {
    const [app, command, ...args] = process.argv.slice(2);
    if (!command) throw new Error('Usage: with-development-env.cjs APP COMMAND [ARGS]');
    loadDevelopmentEnvironment(app);
    const child = spawn(command, args, { stdio: 'inherit', env: process.env });
    process.once('SIGINT', () => child.kill('SIGINT'));
    process.once('SIGTERM', () => child.kill('SIGTERM'));
    child.once('error', () => {
      console.error('Could not start the development command.');
      process.exitCode = 1;
    });
    child.once('close', (code) => {
      process.exitCode = code ?? 1;
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
