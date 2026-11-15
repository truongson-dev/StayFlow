// Load the selected build environment before Gradle or Expo starts.
const { Buffer } = require('node:buffer');
const { readFileSync, writeFileSync, existsSync, statSync, mkdtempSync, rmSync } = require('node:fs');
const { resolve, join, dirname } = require('node:path');
const { tmpdir } = require('node:os');
const { spawn } = require('node:child_process');

const mobileDir = resolve(__dirname, '..');
if (process.env.NODE_ENV === 'production') {
  require('../../../tooling/build/with-production-env.cjs').loadProductionEnvironment('mobile');
} else {
  require('../../../tooling/build/with-development-env.cjs').loadDevelopmentEnvironment('mobile');
}

let temporaryDir;
function cleanup() {
  if (temporaryDir) rmSync(temporaryDir, { recursive: true, force: true });
}
process.once('exit', cleanup);

function decode(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for inline signing configuration.`);
  const bytes = Buffer.from(value, 'base64');
  if (!bytes.length || bytes.toString('base64') !== value) {
    throw new Error(`${name} must contain canonical Base64.`);
  }
  return bytes;
}

function temporaryFile(name, contents) {
  temporaryDir ??= mkdtempSync(join(tmpdir(), 'stayflow-mobile-build-'));
  const file = join(temporaryDir, name);
  writeFileSync(file, contents, { mode: 0o600 });
  return file;
}

function configuredFile(name) {
  const value = process.env[name];
  if (!value) return null;
  const file = resolve(mobileDir, value);
  if (!existsSync(file) || !statSync(file).isFile()) {
    throw new Error(`${name} must point to an existing file (relative paths start at the Mobile directory).`);
  }
  process.env[name] = file;
  return file;
}

try {
  if (
    process.env.NODE_ENV === 'production' &&
    (process.env.STAYFLOW_RELEASE_KEYSTORE_BASE64 || process.env.STAYFLOW_RELEASE_PROPERTIES_BASE64)
  ) {
    const keystore = decode('STAYFLOW_RELEASE_KEYSTORE_BASE64');
    const properties = decode('STAYFLOW_RELEASE_PROPERTIES_BASE64');
    const keystoreFile = temporaryFile('release.keystore', keystore);
    // Java Properties uses the last occurrence of a key. Override any original
    // storeFile so a backed-up env remains usable on a different machine.
    const escapedFile = keystoreFile.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
    process.env.STAYFLOW_RELEASE_SIGNING = temporaryFile(
      'release.properties',
      Buffer.concat([properties, Buffer.from(`\nstoreFile=${escapedFile}\n`)]),
    );
  }
  if (process.env.GOOGLE_SERVICES_JSON_BASE64) {
    process.env.GOOGLE_SERVICES_JSON = temporaryFile('google-services.json', decode('GOOGLE_SERVICES_JSON_BASE64'));
  }
  if (process.env.GOOGLE_SERVICES_PLIST_BASE64) {
    process.env.GOOGLE_SERVICES_PLIST = temporaryFile(
      'GoogleService-Info.plist',
      decode('GOOGLE_SERVICES_PLIST_BASE64'),
    );
  }
  configuredFile('GOOGLE_SERVICES_PLIST');
  if (process.env.NODE_ENV === 'production') configuredFile('STAYFLOW_RELEASE_SIGNING');
  const googleServicesFile = configuredFile('GOOGLE_SERVICES_JSON');
  if (googleServicesFile) {
    const contents = readFileSync(googleServicesFile);
    // Validate before replacing the native copy; never print Firebase contents.
    try {
      JSON.parse(contents.toString('utf8'));
    } catch {
      throw new Error('GOOGLE_SERVICES_JSON must contain valid JSON.');
    }
    const nativeFile = join(mobileDir, 'android', 'app', 'google-services.json');
    if (existsSync(dirname(nativeFile)) && (!existsSync(nativeFile) || !readFileSync(nativeFile).equals(contents))) {
      writeFileSync(nativeFile, contents, { mode: 0o600 });
    }
  }
  const [command, ...args] = process.argv.slice(2);
  if (!command) throw new Error('A native build command is required.');
  const child = spawn(command, args, { env: process.env, stdio: 'inherit' });
  process.once('SIGINT', () => child.kill('SIGINT'));
  process.once('SIGTERM', () => child.kill('SIGTERM'));
  child.once('error', () => {
    console.error('Could not start the native build command.');
    process.exitCode = 1;
  });
  child.once('close', (code) => {
    cleanup();
    process.exitCode = code ?? 1;
  });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
