const { execFileSync, spawn } = require('node:child_process');
const { parseEnv } = require('node:util');

const settings = {
  extension: {
    required: ['WXT_API_BASE_URL', 'WXT_CONSOLE_URL'],
    defaults: { WXT_ACCOMMODATION_ID: '', WXT_ACCOMMODATION_NAME: 'DiRoom' },
  },
  mobile: {
    required: ['EXPO_PUBLIC_API_BASE_URL', 'EXPO_PUBLIC_CONSOLE_URL'],
    defaults: {
      EXPO_PUBLIC_ACCOMMODATION_ID: '',
      EXPO_PUBLIC_ACCOMMODATION_NAME: 'Khách sạn',
      GOOGLE_SERVICES_JSON: '',
      GOOGLE_SERVICES_PLIST: '',
      GOOGLE_SERVICES_PLIST_BASE64: '',
      DIROOM_RELEASE_SIGNING: '',
    },
  },
  pwa: { required: ['PWA_API_BASE_URL'], defaults: { NEXT_PUBLIC_BASE_PATH: '' } },
  console: { required: ['CONSOLE_API_BASE_URL'], defaults: { NEXT_PUBLIC_BASE_PATH: '' } },
};
const mobileCredentials = [
  'DIROOM_RELEASE_KEYSTORE_BASE64',
  'DIROOM_RELEASE_PROPERTIES_BASE64',
  'GOOGLE_SERVICES_JSON_BASE64',
];

function loadProductionEnvironment(app) {
  const config = settings[app];
  if (!config) throw new Error('Unknown production app.');
  const mode = process.env.DIROOM_BUILD_ENV || 'remote';
  if (!['remote', 'provided'].includes(mode)) throw new Error('DIROOM_BUILD_ENV must be remote or provided.');
  if (process.env.DIROOM_PRODUCTION_ENV_LOADED === app) return;

  if (mode === 'remote') {
    const host = process.env.DIROOM_PRODUCTION_ENV_HOST || 'prod-diid';
    const directory = process.env.DIROOM_PRODUCTION_ENV_DIR || '/etc/diroom';
    if (!/^[a-zA-Z0-9_][a-zA-Z0-9_.@-]*$/.test(host) || !/^\/[a-zA-Z0-9_/.-]+$/.test(directory)) {
      throw new Error('Invalid production SSH host or env directory.');
    }
    const file = `${directory}/${app}.production.env`;
    let values;
    try {
      // Env contents stay in memory. Never execute dotenv content as shell code,
      // forward SSH stdout to the terminal, or silently fall back to dev env.
      const content = execFileSync(
        'ssh',
        ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'StrictHostKeyChecking=yes', host, `cat -- '${file}'`],
        { stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, maxBuffer: 4 * 1024 * 1024 },
      );
      values = parseEnv(content.toString('utf8'));
    } catch {
      throw new Error(`Cannot read production env from ${host}:${file}. Check SSH access and file permissions.`);
    }
    for (const name of [...config.required, ...(app === 'mobile' ? mobileCredentials : [])]) {
      if (!values[name]?.trim()) throw new Error(`Production env for ${app} is missing ${name}.`);
    }
    // Keep only this app's declared build inputs. Unrelated server credentials
    // and control variables must never be passed from a remote dotenv file.
    const names = [...config.required, ...Object.keys(config.defaults), ...(app === 'mobile' ? mobileCredentials : [])];
    for (const name of names) process.env[name] = values[name] ?? config.defaults[name] ?? '';
    console.info(`Production env loaded: ${host}:${file}`);
  } else {
    // CI and Docker explicitly provide their fixture/build args, with no SSH.
    for (const name of config.required) {
      if (!process.env[name]?.trim()) throw new Error(`Provided build env is missing ${name}.`);
    }
    for (const [name, value] of Object.entries(config.defaults)) process.env[name] ??= value;
  }
  process.env.NODE_ENV = 'production';
  if (app === 'mobile') process.env.EXPO_NO_DOTENV = '1';
  process.env.DIROOM_PRODUCTION_ENV_LOADED = app;
}

module.exports = { loadProductionEnvironment };

if (require.main === module) {
  try {
    const [app, command, ...args] = process.argv.slice(2);
    if (!command) throw new Error('Usage: with-production-env.cjs APP COMMAND [ARGS]');
    loadProductionEnvironment(app);
    const child = spawn(command, args, { stdio: 'inherit', env: process.env });
    process.once('SIGINT', () => child.kill('SIGINT'));
    process.once('SIGTERM', () => child.kill('SIGTERM'));
    child.once('error', () => {
      console.error('Could not start the production build command.');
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
